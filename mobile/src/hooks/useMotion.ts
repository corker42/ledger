import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { useApp } from '../store/AppContext';
import { themeMotion } from '../theme/motion';

// Shared across rows and panels, so the first frame of each new screen already
// knows the preference once the app has loaded.
const listeners = new Set<() => void>();
let allowed = false;
let stop: (() => void) | undefined;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stop) {
    let active = AppState.currentState === 'active';
    let reduced = true;
    let pending = true;
    function publish() {
      const next = active && !reduced;
      if (next === allowed) return;
      allowed = next;
      listeners.forEach(notify => notify());
    }
    const preference = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      pending = false;
      reduced = value;
      publish();
    });
    const state = AppState.addEventListener('change', value => {
      active = value === 'active';
      publish();
    });
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (!pending) return;
      reduced = value;
      publish();
    }, () => { /* Stay still until the system reports its preference. */ });
    stop = () => {
      pending = false;
      preference.remove();
      state.remove();
      allowed = false;
    };
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      stop?.();
      stop = undefined;
    }
  };
}

const snapshot = () => allowed;
export function useMotion(override?: boolean) {
  const { motion } = useApp();
  const enabled = useSyncExternalStore(subscribe, snapshot, () => false);
  return (override ?? motion) && enabled;
}

type Presentation = 'none' | 'fade' | 'slide';

export function useSheetAnimation(visible: boolean, image = false): Presentation {
  const { screen } = themeMotion[useApp().themeId];
  const enabled = useMotion();
  const next = !enabled ? 'none' : image || screen.startsWith('fade') ? 'fade' : 'slide';
  // Android recreates an open Dialog when its animationType changes. Keep it
  // mounted across backgrounding and photo picking, including while editing.
  const [current, setCurrent] = useState<Presentation | null>(null);
  useLayoutEffect(() => {
    setCurrent(previous => visible ? previous ?? next : null);
  }, [visible, next]);
  return current ?? next;
}
