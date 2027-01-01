import {currencyLabel,currencySign} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
import { sampleText } from '../utils/sampleText';
import { MotionAmount } from './MotionAmount';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Animated, AppState, BackHandler, Platform, Keyboard, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { TxView } from '../db/types';
import { useMotion } from '../hooks/useMotion';
import { formatMoney } from '../utils/format';
import { AmountConflict, changeTxAmount, deleteTransaction } from '../repo/transactions';
import { useApp, usePalette } from '../store/AppContext';
import { radius, spacing, typography } from '../theme/tokens';
import AddTransactionSheet from './AddTransactionSheet';
import { Button, Icon, Money, Sheet } from './ui';
import { copyPreset, enterAmountKey, parseTxAmount } from './txActionsModel';

type Mode = 'more' | 'amount' | 'edit' | 'copy';
type CloseRow = () => void;
interface RowActions {
  animate: () => boolean;
  claim: (close: CloseRow) => void;
  forget: (close: CloseRow) => void;
  dismiss: (except?: CloseRow) => boolean;
  show: (mode: Mode, tx: TxView) => void;
}

const ChangedRow = createContext<number | null>(null);
export const useChangedTxId = () => useContext(ChangedRow);

const Actions = createContext<RowActions | null>(null);
export const useTxActions = () => useContext(Actions);

export function confirmDeleteTx(tx: TxView, onDeleted: () => void) {
  const label = tx.credited!=null?tr('充值','Top up'):tx.type === 'transfer' ? tr("转账", "Transfer") : displayLabel(tx.category_name ?? tr("未分类", "Uncategorized"));
  Alert.alert(tr('删除这笔' + label + '？', 'Delete ' + label + '?'), tr(
    tx.date + ' 的这笔记录和凭证将被删除，无法恢复。相关回款流水会保留并解除关联。',
    'The entry on ' + tx.date + ' and its attachments will be permanently deleted. Linked payments will be kept separately.'), [
    { text: tr("取消", "Cancel"), style: 'cancel' },
    {
      text: tr("确认删除", "Delete"),
      style: 'destructive',
      onPress: async () => {
        try {
          await deleteTransaction(tx.id);
          onDeleted();
        } catch {
          Alert.alert(tr("删除失败", "Could not delete"), tr("请稍后重试。", "Try again later."));
        }
      },
    },
  ]);
}

export function TxActions({ children, compact, onCopy, onBack, onVisibilityChange }: {
  children: React.ReactNode;
  compact?: boolean;
  onCopy?: () => void;
  onBack?: () => boolean;
  onVisibilityChange?: (visible: boolean) => void;
}) {
  const { refresh, month, ledgerId } = useApp();
  const [sheet, setSheet] = useState<{ mode: Mode; tx: TxView; epoch: number } | null>(null);
  const [change, setChange] = useState<AmountChange | null>(null);
  const [changedId, setChangedId] = useState<number | null>(null);
  const epoch = useRef(0);
  const glow = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearFeedback = useCallback(() => {
    clearTimeout(glow.current);
    setChangedId(null);
    setChange(null);
  }, []);
  const highlight = useCallback((id: number) => {
    clearTimeout(glow.current);
    setChangedId(id);
    glow.current = setTimeout(() => setChangedId(null), 1600);
  }, []);
  const active = useRef<CloseRow | null>(null);
  const backAction = useRef(onBack);
  backAction.current = onBack;
  const animate = useRef(false);
  animate.current = useMotion();
  const visible = sheet !== null;
  useEffect(() => { onVisibilityChange?.(visible); }, [visible, onVisibilityChange]);
  const actions = useMemo<RowActions>(() => {
    const dismiss = (except?: CloseRow) => {
      const close = active.current;
      if (!close || close === except) return false;
      active.current = null;
      close();
      return true;
    };
    return {
      animate: () => animate.current,
      claim(close) {
        dismiss(close);
        active.current = close;
      },
      forget(close) {
        if (active.current === close) active.current = null;
      },
      dismiss,
      show(mode, tx) {
        dismiss();
        // 双金额记录必须在完整编辑器里一起核对，防止快改破坏实付与到账或原币关系。
        if (mode === 'amount' && (tx.credited != null || tx.fx_json)) mode = 'edit';
        Keyboard.dismiss();
        clearFeedback();
        setSheet({ mode, tx, epoch: ++epoch.current });
      },
    };
  }, [clearFeedback]);

  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => actions.dismiss() || !!backAction.current?.());
    const app = AppState.addEventListener('change', next => {
      if (next === 'background') clearFeedback();
    });
    return () => {
      app.remove();
      back.remove();
      actions.dismiss();
      ++epoch.current;
      clearFeedback();
      setSheet(null);
    };
  }, [actions, clearFeedback, month, ledgerId]));

  const close = () => setSheet(null);
  return (
    <Actions.Provider value={actions}>
      <View style={compact ? undefined : { flex: 1 }} onTouchStart={() => actions.dismiss()}>
        <ChangedRow.Provider value={changedId}>{children}</ChangedRow.Provider>
        {change && <AmountFeedback change={change} dismiss={clearFeedback} highlight={highlight} motion={animate.current} />}
      </View>
      {sheet?.mode === 'amount' && <AmountSheet tx={sheet.tx} onClose={close} onSaved={value => {
        if (sheet.epoch !== epoch.current) return;
        close();
        if (AppState.currentState === 'active') {
          setChange(value);
          highlight(value.after.id);
        }
      }} />}
      {sheet?.mode === 'more' && (
        <Sheet visible onClose={close} title={tr("账单操作", "Entry actions")}>
          <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: 12 }}>
            <TxIdentity tx={sheet.tx} />
            <Button title={tr("修改金额", "Amount")} icon="calculator-outline" onPress={() => actions.show('amount', sheet.tx)} />
            <Button title={tr("编辑账单", "Edit entry")} icon="create-outline" variant="soft" onPress={() => actions.show('edit', sheet.tx)} />
            <Button title={tr("复制为新账单", "Duplicate entry")} icon="copy-outline" variant="soft" onPress={() => actions.show('copy', sheet.tx)} />
            <CopyHint />
            <Button title={tr("删除", "Delete")} icon="trash-outline" variant="ghost" danger onPress={() => {
              confirmDeleteTx(sheet.tx, () => { close(); refresh(); });
            }} />
          </View>
        </Sheet>
      )}
      {(sheet?.mode === 'edit' || sheet?.mode === 'copy') && (
        <AddTransactionSheet
          visible
          onClose={close}
          edit={sheet.mode === 'edit' ? sheet.tx : undefined}
          preset={sheet.mode === 'copy' ? copyPreset(sheet.tx) : undefined}
          onSaved={sheet.mode === 'copy' ? onCopy : undefined}
        />
      )}
    </Actions.Provider>
  );
}

type AmountChange = {
  before: number;
  after: Awaited<ReturnType<typeof changeTxAmount>>;
  label: string;
};

function AmountFeedback({ change, dismiss, highlight, motion }: {
  change: AmountChange;
  motion: boolean;
  dismiss: () => void;
  highlight: (id: number) => void;
}) {
  const { palette: p, hideAmount, refresh } = useApp();
  const { before, after, label } = change;
  const [state, setState] = useState<'saved' | 'undoing' | 'restored' | 'failed'>('saved');
  const [error, setError] = useState('');
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!motion) entrance.setValue(1);
    else {
      const animation = Animated.timing(entrance, { toValue: 1, duration: 180, useNativeDriver: true, isInteraction: false });
      animation.start();
      return () => animation.stop();
    }
  }, [motion, entrance]);

  const expires = useRef(0);
  useEffect(() => {
    if (state === 'undoing') return;
    const duration = state === 'saved' ? 8500 : state === 'restored' ? 2300 : 4800;
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    const schedule = (ms: number) => {
      expires.current = start + ms;
      clearTimeout(timer);
      timer = setTimeout(dismiss, Math.max(0, expires.current - Date.now()));
    };
    schedule(duration);
    if (Platform.OS === 'android') {
      AccessibilityInfo.getRecommendedTimeoutMillis(duration).then(ms => {
        if (active && ms > duration) schedule(ms);
      }, () => { /* 旧版系统沿用默认时长。 */ });
    }
    return () => { active = false; clearTimeout(timer); };
  }, [state, dismiss]);

  const undo = async () => {
    if (lock.current || state !== 'saved') return;
    if (Date.now() > expires.current) return dismiss();
    lock.current = true;
    setState('undoing');
    try {
      await changeTxAmount(after, before);
      refresh();
      if (!mounted.current) return;
      highlight(after.id);
      setState('restored');
    } catch (err) {
      refresh();
      setError(err instanceof AmountConflict ? err.message : tr("撤销失败，请重新核对金额。", "Undo failed. Check the amount."));
      setState('failed');
    }
  };

  const kind = after.type === 'expense' ? tr("支出", "Expenses") : after.type === 'income' ? tr("收入", "Income") : tr("转账", "Transfer");
  const title = [after.status === 'pending' ? tr("待确认", "Pending") : '', kind, label].filter(Boolean).join(' · ');
  const money = (cents: number) => formatMoney(cents, { symbol: true });
  const message = state === 'failed' ? error
    : state === 'restored' ? (hideAmount ? tr("已撤销修改", "Change undone") : tr("已恢复 ", "Restored ") + money(before))
    : hideAmount ? tr("金额已修改", "Amount updated") : money(before) + '  →  ' + money(after.amount);
  const canUndo = state === 'saved' || state === 'undoing';

  return (
    <Animated.View style={{ marginHorizontal: 12, marginVertical: 6, paddingLeft: 14, paddingRight: 6,
      paddingVertical: 6, borderRadius: radius.lg, backgroundColor: p.text, flexDirection: 'row',
      alignItems: 'center', gap: 10, opacity: entrance,
      transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
      <Icon name={state === 'failed' ? 'alert-circle-outline' : 'checkmark-circle'} color={p.bg} size={21} />
      <View accessible accessibilityLiveRegion="polite" accessibilityLabel={title + '，' + message}
        style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ ...typography.caption, color: p.bg, opacity: 0.82 }}>{title}</Text>
        <Text numberOfLines={2} adjustsFontSizeToFit style={{ ...typography.bodyStrong, color: p.bg,
          fontVariant: ['tabular-nums'] }}>{message}</Text>
      </View>
      {canUndo && <Pressable accessibilityRole="button" accessibilityLabel={tr("撤销本次金额修改", "Undo this change")}
        disabled={state === 'undoing'} onPress={undo}
        style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 15, alignItems: 'center',
          justifyContent: 'center', backgroundColor: p.bg, borderRadius: radius.pill, opacity: pressed ? 0.75 : 1 })}>
        <Text style={{ ...typography.bodyStrong, color: p.text }}>{state === 'undoing' ? tr("恢复中", "Restoring") : tr("撤销", "Undo")}</Text>
      </Pressable>}
    </Animated.View>
  );
}

function CopyHint() {
  const p = usePalette();
  return <Text style={{ ...typography.caption, color: p.textSecondary, textAlign: 'center' }}>
    {tr("沿用原日期，时间取当前。附件和 AA 关联不会复制。", "Uses the original date and current time. Attachments and bill splits are omitted.")}
  </Text>;
}

function TxIdentity({ tx }: { tx: TxView }) {
  const {palette:p,hideAmount} = useApp();
  const label = tx.credited!=null?tr('充值','Top up'):tx.type === 'transfer' ? tr("转账", "Transfer") : displayLabel(tx.category_name ?? tr("未分类", "Uncategorized"));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, gap: 8 }}>
      <Text numberOfLines={1} style={{ ...typography.caption, color: p.textSecondary, flex: 1 }}>
        {tx.date} · {label} {!hideAmount && sampleText(tx, tx.note ?? '')}
      </Text>
      {tx.credited!=null&&<Text style={{color:p.textSecondary}}>{tr('实付','Paid')}</Text>}
      <Money cents={tx.amount} type={tx.type} showSign size={15} />
    </View>
  );
}

const keypad = [['1','2','3'],['4','5','6'],['7','8','9'],['.','0','del']];

function AmountSheet({ tx, onClose, onSaved }: { tx: TxView; onClose: () => void; onSaved: (value: AmountChange) => void }) {
  const { palette: p, refresh } = useApp();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const amount = parseTxAmount(value);
  const save = async () => {
    if (saving.current) return;
    if (amount == null) {
      setError(tr("请输入大于零的金额，最多两位小数。", "Enter a positive amount with up to two decimal places."));
      return;
    }
    if (amount === tx.amount) {
      onClose();
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const after = await changeTxAmount(tx, amount);
      refresh();
      onSaved({ before: tx.amount, after, label: tx.type === 'transfer' ? '' : displayLabel(tx.category_name ?? tr("未分类", "Uncategorized")) });
    } catch (err) {
      if (err instanceof AmountConflict) refresh();
      setError(err instanceof AmountConflict ? err.message : tr("未能修改金额，请稍后重试。", "Could not update the amount. Try again later."));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet visible onClose={() => { if (!saving.current) onClose(); }} title={tr("修改金额", "Amount")}>
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: 12, gap: spacing.md }}>
        <TxIdentity tx={tx} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: p.cardAlt,
          borderRadius: radius.lg, paddingHorizontal: spacing.md }}>
          <Text style={{ fontSize: 21, fontWeight: '600', color: p.textSecondary }}>{currencySign()}</Text>
          <View style={{ flex: 1, minHeight: 62, justifyContent: 'center' }}>
            <MotionAmount value={value || tr("输入新金额", "Enter amount")} accessibilityLabel={value ? tr("新金额 ", "New amount ") + value + currencyLabel(" 元", " CNY") : tr("输入新金额", "Enter amount")}
              style={{ fontSize: value ? 26 : 17, fontWeight: '700', color: value ? p.text : p.textTertiary, fontVariant: ['tabular-nums'] }} />
          </View>
          {value && !busy ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("清空金额", "Clear amount")} onPress={() => { setValue(''); setError(''); }}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close-circle" color={p.textTertiary} />
            </Pressable>
          ) : null}
        </View>
        {error ? <Text accessibilityLiveRegion="polite" style={{ color: p.danger, ...typography.caption }}>{error}</Text> : null}
        <View style={{ gap: 6 }}>
          {keypad.map(row => <View key={row[0]} style={{ flexDirection: 'row', gap: 6 }}>
            {row.map(key => <Pressable key={key} accessibilityRole="button" disabled={busy}
              accessibilityLabel={key === 'del' ? tr("退格", "Backspace") : key === '.' ? tr("小数点", "Decimal point") : key}
              onPress={() => {
                setError('');
                setValue(v => enterAmountKey(v, key));
              }}
              style={({ pressed }) => ({
                flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center',
                backgroundColor: pressed ? p.primarySoft : p.cardAlt, borderRadius: radius.md,
              })}>
              {key === 'del' ? <Icon name="backspace-outline" size={23} color={p.text} />
                : <Text style={{ color: p.text, fontSize: 22, fontWeight: '600' }}>{key}</Text>}
            </Pressable>)}
          </View>)}
        </View>
        <Button title={tr("保存金额", "Save amount")} loading={busy} onPress={save} />
      </View>
    </Sheet>
  );
}
