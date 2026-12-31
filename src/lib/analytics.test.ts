import type { CaptureResult } from 'posthog-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const posthog = vi.hoisted(() => ({ init: vi.fn(), capture: vi.fn() }));

vi.mock('posthog-js', () => ({ default: posthog }));

// Each test gets fresh stores and a fresh analytics module
const setup = async () => {
  const analytics = await import('./analytics');
  const { useCanvasLoaded } = await import('@/store/useCanvasLoaded.ts');
  const { useCodingSceneReady } = await import(
    '@/store/useCodingSceneReady.ts'
  );
  const { usePerformanceTier } = await import('@/store/usePerformanceTier.ts');
  const { SCENE, useScene } = await import('@/store/useScene.ts');
  const { THEME } = await import('@/store/useTheme.ts');

  return {
    ...analytics,
    useCanvasLoaded,
    useCodingSceneReady,
    usePerformanceTier,
    SCENE,
    useScene,
    THEME,
  };
};

const start = async () => {
  const modules = await setup();
  modules.initAnalytics();
  modules.useCanvasLoaded.getState().setGlowFading();
  await vi.waitFor(() => expect(posthog.capture).toHaveBeenCalled());

  return modules;
};

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  posthog.init.mockReset();
  vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test');
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

describe('analytics', () => {
  it.each([
    ['without a key', '', '/'],
    ['on the portal route', 'phc_test', '/portal'],
  ])('sends nothing %s', async (_, key, path) => {
    vi.stubEnv('VITE_POSTHOG_KEY', key);
    window.history.replaceState(null, '', path);
    const { initAnalytics, useCanvasLoaded, trackOutboundClicked } =
      await setup();
    initAnalytics();
    useCanvasLoaded.getState().setGlowFading();
    trackOutboundClicked('github', 'action_bar');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('starts only once the hero has loaded', async () => {
    const { initAnalytics, useCanvasLoaded } = await setup();
    initAnalytics();
    useCanvasLoaded.getState().setCanvasReady();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posthog.init).not.toHaveBeenCalled();

    useCanvasLoaded.getState().setGlowFading();
    await vi.waitFor(() => expect(posthog.init).toHaveBeenCalledOnce());
    expect(posthog.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({
        api_host: 'https://eu.i.posthog.com',
        cookieless_mode: 'always',
        disable_session_recording: true,
      }),
    );
  });

  it('tags every event with the project and performance tier', async () => {
    const { usePerformanceTier } = await start();
    usePerformanceTier.getState().setIsLowPerf(true);
    const { before_send: beforeSend } = posthog.init.mock.calls[0][1];
    const pageview = {
      event: '$pageview',
      properties: { title: 'Home' },
    } as unknown as CaptureResult;
    expect(beforeSend(pageview).properties).toEqual({
      title: 'Home',
      project: 'portfolio',
      is_low_perf: true,
    });
    expect(beforeSend(null)).toBeNull();
  });

  it('tracks the first section and how the visitor moved on', async () => {
    const { useScene, SCENE } = await start();
    expect(posthog.capture).toHaveBeenCalledWith('section_viewed', {
      section: 'hero',
      previous_section: null,
      trigger: 'page_load',
    });
    useScene.getState().requestScene(SCENE.CODING, 'hero_cta');
    expect(posthog.capture).toHaveBeenLastCalledWith('section_viewed', {
      section: 'meet_the_dev',
      previous_section: 'hero',
      trigger: 'hero_cta',
    });
  });

  it('tracks how long Meet the Dev took to unlock, once', async () => {
    const { useCodingSceneReady } = await start();
    posthog.capture.mockClear();
    const { setAssetsReady, setPortalReady, setPrewarmed } =
      useCodingSceneReady.getState();
    setAssetsReady();
    setPortalReady();
    expect(posthog.capture).not.toHaveBeenCalled();
    setPrewarmed();
    setPrewarmed();
    expect(posthog.capture).toHaveBeenCalledOnce();
    expect(posthog.capture).toHaveBeenCalledWith('scene_ready', {
      section: 'meet_the_dev',
      wait_ms: expect.any(Number),
    });
  });

  it('tracks theme changes and outbound clicks', async () => {
    const { trackThemeChanged, trackOutboundClicked, THEME } = await start();
    trackThemeChanged(THEME.FIRE, 'action_bar');
    expect(posthog.capture).toHaveBeenLastCalledWith('theme_changed', {
      theme: 'fire',
      trigger: 'action_bar',
    });
    trackOutboundClicked('linkedin', 'about_panel');
    expect(posthog.capture).toHaveBeenLastCalledWith('outbound_clicked', {
      destination: 'linkedin',
      location: 'about_panel',
    });
  });

  it('goes quiet when PostHog fails to start', async () => {
    posthog.init.mockImplementation(() => {
      throw new Error('blocked');
    });
    const { initAnalytics, useCanvasLoaded, trackOutboundClicked } =
      await setup();
    initAnalytics();
    useCanvasLoaded.getState().setGlowFading();
    await vi.waitFor(() => expect(posthog.init).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    trackOutboundClicked('github', 'action_bar');
    expect(posthog.capture).not.toHaveBeenCalled();
  });
});
