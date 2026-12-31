import { createWithEqualityFn } from 'zustand/traditional';

import { SCENE_FADE_DURATION_MS } from '@/lib/constants.ts';

export const SCENE = {
  HERO: 'HERO',
  CODING: 'CODING',
};

// What the visitor used to change scene
export type SceneTrigger = 'action_bar' | 'hero_cta';

interface SceneState {
  currentScene: string;
  pendingScene: string | null;
  isFadedOut: boolean;
  trigger: SceneTrigger | null;

  updateScene: (scene: string) => void;
  requestScene: (scene: string, trigger?: SceneTrigger) => void;
  commitScene: () => void;
}

export const useScene = createWithEqualityFn<SceneState>((set, get) => {
  return {
    currentScene: SCENE.HERO,
    pendingScene: null,
    isFadedOut: false,
    trigger: null,

    updateScene: (scene) => {
      set(() => ({ currentScene: scene, trigger: null }));
    },
    requestScene: (scene, trigger) => {
      const { currentScene } = get();
      if (scene === currentScene) {
        return;
      }
      // The coding scene zooms back into its portal first, then calls commitScene
      if (currentScene === SCENE.CODING) {
        set({ pendingScene: scene, trigger: trigger ?? null });

        return;
      }
      set({ currentScene: scene, trigger: trigger ?? null });
    },
    // Fades to black, swaps to the pending scene while hidden, then fades back in
    commitScene: () => {
      const { pendingScene, isFadedOut } = get();
      if (!pendingScene || isFadedOut) {
        return;
      }
      set({ isFadedOut: true });
      setTimeout(() => {
        set({
          currentScene: pendingScene,
          pendingScene: null,
          isFadedOut: false,
        });
      }, SCENE_FADE_DURATION_MS);
    },
  };
});
