import { useEffect, useState, useRef } from "react";
import { helper } from "./helper";
import { BlinkoStore } from "@/store/blinkoStore";
import { RootStore } from "@/store";
import { isAndroid, isInTauri } from '@/lib/tauriHelper';
import { ShowEditBlinkoModel } from '@/components/BlinkoRightClickMenu';
import { eventBus } from '@/lib/event';

import { readFile } from "@tauri-apps/plugin-fs";
import { FocusEditorFixMobile } from "@/components/Common/Editor/editorUtils";
import { ToastPlugin } from "@/store/module/Toast/Toast";
import { UserStore } from "@/store/user";
import { getBlinkoEndpoint } from "@/lib/blinkoEndpoint";
import { api } from "@/lib/trpc";

export const useConfigSetting = (configKey: keyof BlinkoStore['config']['value']) => {
  const blinko = RootStore.Get(BlinkoStore);

  const store = RootStore.Local(() => ({
    value: '',
    isVisible: false,
    setValue(newValue: string) {
      this.value = newValue;
    },
    toggleVisibility() {
      this.isVisible = !this.isVisible;
    }
  }));

  useEffect(() => {
    if (blinko.config.value && blinko.config.value[configKey]) {
      store.setValue(blinko.config.value[configKey] as string);
    }
  }, [blinko.config.value, configKey]);

  return {
    value: store.value,
    isVisible: store.isVisible,
    setValue: store.setValue,
    toggleVisibility: store.toggleVisibility
  };
};


export const useSwiper = (threshold = 50) => {
  const [isVisible, setIsVisible] = useState(true);
  const touchStartY = useRef(0);
  const lastDirection = useRef<'up' | 'down'>();

  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      touchStartY.current = e.touches[0]?.clientY || 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      const touchY = e.touches[0]?.clientY || 0;
      const deltaY = touchY - touchStartY.current;

      if (Math.abs(deltaY) > threshold) {
        if (deltaY > 0) {
          lastDirection.current = 'down';
          setIsVisible(true);
        } else {
          lastDirection.current = 'up';
          setIsVisible(false);
        }
        touchStartY.current = touchY;
      }
    };

    window.addEventListener('touchstart', handleTouchStart);
    window.addEventListener('touchmove', handleTouchMove);

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
    };
  }, [threshold]);

  return isVisible;
};


export const handlePaste = (event) => {
  //@ts-ignore
  const clipboardData = event.clipboardData || window.clipboardData;
  const items = clipboardData.items;
  let files = [];

  for (let i = 0; i < items.length; i++) {
    if (items[i].kind === "file") {
      const file = items[i].getAsFile();
      //@ts-ignore
      files.push(file);
    }
  }

  if (files.length > 0) {
    return files
  }
};


export const usePasteFile = (targetRef) => {
  const [pastedFiles, setPastedFiles] = useState([]);

  useEffect(() => {


    const targetElement = targetRef.current;

    if (targetElement) {
      targetElement.addEventListener("paste", handlePaste);
    }

    return () => {
      if (targetElement) {
        targetElement.removeEventListener("paste", handlePaste);
      }
    };
  }, [targetRef]);

  return pastedFiles;
};


interface HistoryBackProps<T extends string> {
  state: boolean;
  onStateChange: () => void;
  historyState: T;
}

export const useHistoryBack = <T extends string>({
  state,
  onStateChange,
  historyState
}: HistoryBackProps<T>) => {
  useEffect(() => {
    if (state) {
      try {
        const currentPath = window.location.pathname + window.location.search;
        history.pushState({
          [historyState]: true,
          timestamp: Date.now(),
          path: currentPath
        }, '', currentPath);
      } catch (error) {
        console.warn('History pushState failed:', error);
      }
    }

    const handlePopState = (event: PopStateEvent) => {
      if (state && event?.state) {
        onStateChange();
      }
    };

    try {
      window.addEventListener('popstate', handlePopState);
    } catch (error) {
      console.warn('Failed to add popstate listener:', error);
    }

    return () => {
      try {
        window.removeEventListener('popstate', handlePopState);
      } catch (error) {
        console.warn('Failed to remove popstate listener:', error);
      }
    };
  }, [state, onStateChange, historyState]);
};

export const useIsIOS = () => {
  const [isIOS, setIsIOS] = useState(false);
  useEffect(() => {
    setIsIOS(helper.env.isIOS());
  }, []);
  return isIOS;
};

// Global state for Android shortcuts & home-screen widgets
let androidShortcutsIntervalId: NodeJS.Timeout | null = null;
let androidWidgetSyncIntervalId: NodeJS.Timeout | null = null;
let isProcessingSharedData = false;
let isInitialized = false;

const navigateSpa = (path: string) => {
  if (window.location.pathname !== path) {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
};

export const syncAndroidWidgets = async () => {
  if (!isAndroid() || !isInTauri()) return;
  const bridge = (window as any).XishiWidgetBridge;
  if (!bridge?.syncData) return;

  const userStore = RootStore.Get(UserStore);
  const token = userStore.token;
  const endpoint = getBlinkoEndpoint('').replace(/\/+$/, '');
  if (!token || !endpoint || endpoint.includes('tauri.localhost')) return;

  try {
    const [todosRes, notesRes] = await Promise.allSettled([
      api.todos.list.mutate({ status: ['todo', 'doing'], limit: 15 }),
      api.notes.list.mutate({ page: 1, size: 6, type: -1, isArchived: false, isRecycle: false }),
    ]);

    const payload: Record<string, any> = { endpoint, token };
    if (todosRes.status === 'fulfilled' && Array.isArray(todosRes.value)) {
      payload.todos = todosRes.value.map((t: any) => ({
        id: t.id,
        title: t.title,
        priority: t.priority ?? 0,
        dueAt: t.dueAt ?? null,
      }));
    }
    if (notesRes.status === 'fulfilled' && Array.isArray(notesRes.value)) {
      payload.notes = notesRes.value.map((n: any) => ({
        id: n.id,
        title: n.title ?? '',
        content: n.content ?? '',
        type: n.type ?? 0,
        updatedAt: n.updatedAt ?? n.createdAt ?? '',
      }));
    }
    bridge.syncData(JSON.stringify(payload));
  } catch (e) {
    console.warn('syncAndroidWidgets failed:', e);
  }
};

// Singleton function to initialize Android shortcuts listener
const initializeAndroidShortcuts = () => {
  if (isInitialized || !isAndroid() || !isInTauri()) {
    return;
  }

  isInitialized = true;

  const checkAndroidData = () => {
      // Handle shortcuts
      const action = window.localStorage.getItem('android_shortcut_action');
      if (action) {
        window.localStorage.removeItem('android_shortcut_action');
        switch (action) {
          case 'quick_note':
            ShowEditBlinkoModel('2xl', 'create');
            FocusEditorFixMobile();
            break;

          case 'voice_recording':
            ShowEditBlinkoModel('2xl', 'create');
            // Use eventBus to trigger audio recording after editor is ready
            setTimeout(() => {
              eventBus.emit('editor:startAudioRecording');
            }, 300);
            break;

          case 'quick_todo':
          case 'open_todos':
            navigateSpa('/tasks');
            break;

          case 'open_sparks':
            navigateSpa('/sparks');
            break;

          case 'search':
            setTimeout(() => {
              eventBus.emit('open-global-search');
            }, 150);
            break;
        }
      }

      // Handle shared data
      const shareDataStr = window.localStorage.getItem('android_share_data');
      if (shareDataStr && !isProcessingSharedData) {
        isProcessingSharedData = true;
        // alert(shareDataStr)
        window.localStorage.removeItem('android_share_data');
        try {
          const shareData = JSON.parse(shareDataStr);
          if (shareData.text) {
            // Remove surrounding quotes (single, double, backticks) and trim whitespace
            let cleanText = shareData.text.trim();
            if ((cleanText.startsWith('"') && cleanText.endsWith('"')) ||
                (cleanText.startsWith("'") && cleanText.endsWith("'")) ||
                (cleanText.startsWith('`') && cleanText.endsWith('`'))) {
              cleanText = cleanText.slice(1, -1);
            }
            ShowEditBlinkoModel('2xl', 'create', { text: cleanText });
            isProcessingSharedData = false;
          }
          else if (shareData.stream && shareData.content_type) {
            readFile(shareData.stream).then(contents => {
              const file = new File([contents], shareData.name || 'shared_file', {
                type: shareData.content_type
              });
              console.log('xxx!!!')
              ShowEditBlinkoModel('2xl', 'create', { file });
              isProcessingSharedData = false;
            }).catch((error: Error) => {
              console.warn('fetching shared content failed:', error);
              RootStore.Get(ToastPlugin).error(error?.message)
              isProcessingSharedData = false;
            });
          }
          else {
            ShowEditBlinkoModel('2xl', 'create');
            isProcessingSharedData = false;
          }
        } catch (e) {
          console.error('Failed to parse share data:', e);
          // Fallback: just open create modal
          RootStore.Get(ToastPlugin).error(e?.message)
          setTimeout(() => { isProcessingSharedData = false; }, 100);
        }
      }
    };

  // Start checking immediately
  checkAndroidData();

  // Instant listener for warm-start widget clicks
  const onShortcutEvent = () => checkAndroidData();
  window.addEventListener('xishi:shortcut', onShortcutEvent);

  // Sync home screen widgets after bridge & auth are ready
  const onVisibilityChange = () => {
    syncAndroidWidgets();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  eventBus.on('user:token', () => setTimeout(syncAndroidWidgets, 1000));
  setTimeout(syncAndroidWidgets, 2000);
  androidWidgetSyncIntervalId = setInterval(syncAndroidWidgets, 60_000);

  // Register global interval (slower polling since Android injects with 1.5s delay)
  androidShortcutsIntervalId = setInterval(checkAndroidData, 800);
};

// Cleanup function
const cleanupAndroidShortcuts = () => {
  if (androidShortcutsIntervalId) {
    clearInterval(androidShortcutsIntervalId);
    androidShortcutsIntervalId = null;
  }
  if (androidWidgetSyncIntervalId) {
    clearInterval(androidWidgetSyncIntervalId);
    androidWidgetSyncIntervalId = null;
  }
  isProcessingSharedData = false;
  isInitialized = false;
};

export const useAndroidShortcuts = () => {
  useEffect(() => {
    // Initialize only once globally
    initializeAndroidShortcuts();

    // Return cleanup function (cleanup when app unmounts)
    return () => {
      cleanupAndroidShortcuts();
    };
  }, []);
};



