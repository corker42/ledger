import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { useApp } from '../store/AppContext';

export function useMotion() {
  const { motion } = useApp();
  const [reduced, setReduced] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => setReduced(true));
    const pref = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const state = AppState.addEventListener('change', v => setActive(v === 'active'));
    return () => { pref.remove(); state.remove(); };
  }, []);
  return motion && active && !reduced;
}
