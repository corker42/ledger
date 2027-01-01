import { t as tr } from '../i18n';
// 首次进入等待 AppProvider 读完设置。后续锁定只遮盖编辑器，保留未保存的输入。
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, Pressable, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { usePalette } from '../store/AppContext';
import { radius, spacing, typography } from '../theme/tokens';
import { Icon, IconCircle } from '../components/ui';
import { lockEnabled, subscribeLock } from '../repo/settings';

const PIN_RESUME_WINDOW_MS = 1500;

export function useLockGate(ready:boolean) {
  const enabled = useSyncExternalStore(subscribeLock, lockEnabled);
  const [admitted, setAdmitted] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [error, setError] = useState('');
  const paused = useRef(false);
  const prompting = useRef(false);
  const pendingPin = useRef<number | null>(null);

  const admit = useCallback(() => {
    paused.current = false;
    setInterrupted(false);
    setAdmitted(true);
  }, []);

  useEffect(() => {
    const update = (state:string) => {
      const foreground = state === 'active';
      const pinTime = pendingPin.current;
      pendingPin.current = null;
      if (!foreground && lockEnabled()) {
        // 先置同步标记，阻止同时到达的桌面快捷入口消费事件。
        paused.current = true;
        setInterrupted(true);
      } else if (foreground && pinTime !== null && lockEnabled()) {
        // 后台计时器可能被冻结，回到前台时校验并且只消费一次。
        const elapsed = Date.now() - pinTime;
        if (elapsed >= 0 && elapsed < PIN_RESUME_WINDOW_MS) admit();
        else setError(tr("验证已过期，请重新解锁","Verification expired. Unlock again."));
      }
      setActive(foreground);
    };
    const sub = AppState.addEventListener('change', update);
    update(AppState.currentState ?? 'unknown');
    return () => sub.remove();
  }, [admit]);

  useEffect(() => {
    if (!ready) return;
    if (!enabled) {
      pendingPin.current = null;
      admit();
    } else if (!active) {
      paused.current = true;
      setInterrupted(true);
    }
  }, [ready, enabled, active, admit]);

  const unlock = useCallback(async () => {
    if (prompting.current || AppState.currentState !== 'active' || !lockEnabled()) return;
    prompting.current = true;
    pendingPin.current = null;
    setError('');
    try {
      const result = await LocalAuthentication.authenticateAsync({promptMessage:tr("解锁台账","Unlock AskLedger")});
      if (!lockEnabled()) return;
      const state = AppState.currentState as string | null | undefined;
      if (result.success && Platform.OS === 'android' && state === 'background') {
        // 系统 PIN 回退先触发 onActivityResult，再由 onHostResume 发出 active。
        pendingPin.current = Date.now();
        return;
      }
      if (!result.success || state !== 'active') {
        setError(tr("未通过验证，轻触下方按钮重试","Authentication failed. Tap below to retry."));
        return;
      }
      admit();
    } catch {
      setError(tr("系统验证暂时不可用，请重试","Authentication unavailable. Please retry."));
    } finally {
      prompting.current = false;
    }
  }, [admit]);
  const locked = enabled && (!admitted || interrupted || !active);
  const canConsumeQuick = useCallback(() =>
    admitted && !locked && !paused.current && AppState.currentState === 'active', [admitted,locked]);
  return { admitted, locked, active, unlock, error, canConsumeQuick };
}

export default function LockScreen({ onUnlock, active, error }: {
  onUnlock: () => void;
  active:boolean;
  error:string;
}) {
  const p = usePalette();
  const tried = useRef(false);
  useEffect(() => {
    if (!active || tried.current) return;
    // 在全屏遮罩呈现后再打开系统验证，取消后须用户主动重试。
    const frame = requestAnimationFrame(() => {
      if (AppState.currentState !== 'active') return;
      tried.current = true;
      onUnlock();
    });
    return () => cancelAnimationFrame(frame);
  }, [active,onUnlock]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: p.bg,
        alignItems: 'center',
        justifyContent: 'center',
        padding: spacing.xl,
      }}
    >
      <IconCircle name="finger-print" color={p.primary} size={88} iconSize={42} />
      <Text style={{ ...typography.title, color: p.text, marginTop: spacing.xl }}>{tr("台账已锁定","AskLedger is locked")}</Text>
      <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 8 }}>
        {error || tr("使用系统身份验证解锁","Use device authentication to unlock")}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onUnlock}
        style={({ pressed }) => ({
          marginTop: spacing.xxl,
          paddingHorizontal: 32,
          height: 46,
          borderRadius: radius.md,
          backgroundColor: p.primary,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Icon name="lock-open-outline" size={18} color={p.onPrimary} />
        <Text style={{ ...typography.bodyStrong, color: p.onPrimary }}>{tr("解锁","Unlock")}</Text>
      </Pressable>
    </View>
  );
}
