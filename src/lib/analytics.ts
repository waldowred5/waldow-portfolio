import type { CaptureResult, PostHog } from 'posthog-js';

import { useCanvasLoaded } from '@/store/useCanvasLoaded.ts';
import { useCodingSceneReady } from '@/store/useCodingSceneReady.ts';
import { usePerformanceTier } from '@/store/usePerformanceTier.ts';
import { SCENE, useScene } from '@/store/useScene.ts';
import { THEME } from '@/store/useTheme.ts';

const POSTHOG_HOST = 'https://eu.i.posthog.com';
const PROJECT = 'portfolio';
// The laptop in Meet the Dev loads this route in an iframe
const PORTAL_PATH = '/portal';

const SECTION_NAMES: Record<string, string> = {
  [SCENE.HERO]: 'hero',
  [SCENE.CODING]: 'meet_the_dev',
};

const THEME_NAMES: Record<THEME, string> = {
  [THEME.ELECTRIC_BLUE]: 'electric_blue',
  [THEME.FIRE]: 'fire',
  [THEME.MONOCHROME]: 'monochrome',
  [THEME.CUTE]: 'cute',
  [THEME.GREEN]: 'green',
};

interface AnalyticsEvents {
  section_viewed: {
    section: string;
    previous_section: string | null;
    trigger: string;
  };
  scene_ready: { section: string; wait_ms: number };
  theme_changed: { theme: string; trigger: 'action_bar' };
  outbound_clicked: {
    destination: 'linkedin' | 'github';
    location: 'action_bar' | 'about_panel';
  };
}

let isEnabled = false;
let client: PostHog | null = null;
let pendingEvents: ((posthog: PostHog) => void)[] = [];

// Events tracked while PostHog is still downloading are sent once it starts
const track = <E extends keyof AnalyticsEvents>(
  event: E,
  properties: AnalyticsEvents[E],
) => {
  if (!isEnabled) {
    return;
  }
  const send = (posthog: PostHog) => {
    posthog.capture(event, properties);
  };
  if (client) {
    send(client);
  } else {
    pendingEvents.push(send);
  }
};

export const trackThemeChanged = (
  theme: THEME,
  trigger: AnalyticsEvents['theme_changed']['trigger'],
) => track('theme_changed', { theme: THEME_NAMES[theme], trigger });

export const trackOutboundClicked = (
  destination: AnalyticsEvents['outbound_clicked']['destination'],
  location: AnalyticsEvents['outbound_clicked']['location'],
) => track('outbound_clicked', { destination, location });

// Runs on every event, including automatic ones like page views
const addSharedProperties = (event: CaptureResult | null) =>
  event && {
    ...event,
    properties: {
      ...event.properties,
      project: PROJECT,
      is_low_perf: usePerformanceTier.getState().isLowPerf,
    },
  };

const loadPostHog = async (key: string) => {
  try {
    const { default: posthog } = await import('posthog-js');
    posthog.init(key, {
      api_host: POSTHOG_HOST,
      defaults: '2026-01-30',
      cookieless_mode: 'always',
      person_profiles: 'never',
      disable_session_recording: true,
      // The PostHog project is shared, so another site's surveys could otherwise appear here
      disable_surveys: true,
      before_send: addSharedProperties,
    });
    client = posthog;
    pendingEvents.map((send) => send(posthog));
  } catch {
    // An ad blocker can stop the download; the site carries on without analytics
    isEnabled = false;
  }
  pendingEvents = [];
};

const trackSections = () => {
  const { currentScene } = useScene.getState();
  track('section_viewed', {
    section: SECTION_NAMES[currentScene],
    previous_section: null,
    trigger: 'page_load',
  });
  useScene.subscribe((state, previous) => {
    if (state.currentScene === previous.currentScene) {
      return;
    }
    track('section_viewed', {
      section: SECTION_NAMES[state.currentScene],
      previous_section: SECTION_NAMES[previous.currentScene],
      trigger: state.trigger ?? 'unknown',
    });
  });
};

// Measures from the hero appearing, when the visitor first sees Meet the Dev loading
const trackCodingSceneWait = () => {
  const startedAt = performance.now();
  const unsubscribe = useCodingSceneReady.subscribe(({ isReady }) => {
    if (!isReady) {
      return;
    }
    unsubscribe();
    track('scene_ready', {
      section: SECTION_NAMES[SCENE.CODING],
      wait_ms: Math.round(performance.now() - startedAt),
    });
  });
};

// Waits for the hero so PostHog doesn't compete with the 3D assets
export const initAnalytics = () => {
  const key = import.meta.env.VITE_POSTHOG_KEY;
  if (!key || window.location.pathname.startsWith(PORTAL_PATH)) {
    return;
  }
  const unsubscribe = useCanvasLoaded.subscribe(({ isGlowFading }) => {
    if (!isGlowFading) {
      return;
    }
    unsubscribe();
    isEnabled = true;
    void loadPostHog(key);
    trackSections();
    trackCodingSceneWait();
  });
};
