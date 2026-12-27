import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { spacing, typography } from '../theme/tokens';
import { Button, Card, Chip, Field, Icon, Input, Money, ProgressBar, Segmented, Sheet } from '../components/ui';
import { CategoryPathPicker } from '../components/CategoryPathPicker';
import { CalendarGrid, MonthHeader } from '../components/Calendar';
import { listAccounts } from '../repo/accounts';
import { listCategories } from '../repo/categories';
import { formatMoney, shiftMonth, todayStr } from '../utils/format';
import {
  archivePlan, deleteEmptyPlan, listPlans, loanAccountIds, parsePlanMoney, planPeriod, planStatus, postPlan,
  savePlan, validatePlan, type Plan, type PlanInput, type PlanKind,
} from '../repo/plans';

const labels = { installment: '分期', subscription: '订阅', loan: '借还款' };
const tabs: { value: PlanKind; label: string }[] = [
  { value: 'installment', label: '分期' }, { value: 'loan', label: '借还款' }, { value: 'subscription', label: '订阅' },
];
const tips = {
  installment: '先用后付可填 1 期，到期确认才计入支出。分期按实付记录，请勿重复记全款。',
  loan: '借入和借出本金走账户转账。归还时只把利息计入收支。',
  subscription: '按实际扣费逐次确认。已在「周期记账」启用自动入账的服务，请勿重复创建。',
};
const cycleLabel = { 1: '每月', 3: '每季度', 12: '每年' };
const decimal = (amount: number) => formatMoney(amount).replace(/,/g, '');
type SheetMode = { kind: 'edit'; plan?: Plan } | { kind: 'pay'; plan: Plan };
type Save = (action: () => Promise<void>, message: string) => void;

function DateField({ value, label, onChange }: { value: string; label: string; onChange: (date: string) => void }) {
  const [show, setShow] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  return <View style={{ gap: 6 }}>
    <View style={{ flexDirection: 'row' }}>
      <Chip icon="calendar-outline" label={label + '  ' + value + '  ›'} onPress={() => setShow(!show)} style={{ minHeight: 42 }} />
    </View>
    {show && <>
      <MonthHeader month={month} onPrev={() => setMonth(shiftMonth(month, -1))}
        onNext={() => setMonth(shiftMonth(month, 1))} onToday={() => setMonth(todayStr().slice(0, 7))} />
      <CalendarGrid month={month} selected={value} showAmounts={false}
        onSelect={v => { onChange(v); setShow(false); }} />
    </>}
  </View>;
}

function Editor({ kind, ledgerId, plan, submit, busy }: {
  kind: PlanKind; ledgerId: number; plan?: Plan; submit: Save; busy: boolean;
}) {
  const p = usePalette();
  const { hideAmount } = useApp();
  const accQ = useQuery(async () => {
    const [accounts, linked] = await Promise.all([listAccounts(), loanAccountIds()]);
    return accounts.filter(a => !linked.has(a.id));
  }, []);
  const catQ = useQuery(() => listCategories('expense'), [], kind !== 'loan');
  const [title, setTitle] = useState(plan?.title ?? '');
  const [price, setPrice] = useState(plan ? decimal(plan.amount) : '');
  const [fee, setFee] = useState(plan?.fee ? decimal(plan.fee) : '');
  const [periods, setPeriods] = useState(String(plan?.periods ?? 3));
  const [lend, setLend] = useState(plan?.lend ?? 0);
  const [cycle, setCycle] = useState<1 | 3 | 12>(plan?.cycle ?? 1);
  const [account, setAccount] = useState<number | null>(plan?.account_id ?? null);
  const [category, setCategory] = useState<number | null>(plan?.category_id ?? null);
  const [date, setDate] = useState(plan?.start_date ?? todayStr());
  const [preview, setPreview] = useState(false);
  const loan = kind === 'loan', split = kind === 'installment';
  const locked = !!plan && (loan || !!plan.entries.length);
  const options = accQ.data ?? [];
  const accountId = account ?? options[0]?.id ?? null;
  const input = (): PlanInput => ({
    title, ledger_id: ledgerId, kind, amount: parsePlanMoney(price), periods: split ? Number(periods) : 1,
    fee: split && fee.trim() ? parsePlanMoney(fee) : 0, start_date: date, lend, cycle: split ? 1 : cycle,
    account_id: accountId, category_id: category,
  });
  const draft = (() => {
    try { const result = input(); validatePlan({ ...result, title: '预览', account_id: 1 }); return result; }
    catch { return null; }
  })();
  const help = { ...typography.caption, lineHeight: 20, color: p.textSecondary };
  return <View style={{ gap: spacing.md, padding: spacing.lg }}>
    {loan && !plan && <Segmented options={[{ label: '我借入', value: 'in' }, { label: '我借出', value: 'out' }]}
      value={lend ? 'out' : 'in'} onChange={v => setLend(v === 'out' ? 1 : 0)} />}
    <Field label={loan ? '对方姓名或用途' : '名称'}>
      <Input value={title} onChangeText={setTitle} placeholder={loan ? '如 小林' : split ? '如 笔记本电脑' : '如 音乐会员'} />
    </Field>
    {(!locked || kind === 'subscription') && <Field label={loan ? '本金（元）' : split ? '分期本金总额（元）' : '每次扣费（元）'}>
      <Input value={price} onChangeText={setPrice} placeholder="0.00" keyboardType="decimal-pad" />
    </Field>}
    {split && !locked && <View style={{ flexDirection: 'row', gap: 12 }}>
      <Field label="期数（1 期为后付）" style={{ flex: 1 }}>
        <Input value={periods} onChangeText={setPeriods} keyboardType="numeric" />
      </Field>
      <Field label="手续费总额（元）" style={{ flex: 1.5 }}>
        <Input value={fee} onChangeText={setFee} keyboardType="decimal-pad" placeholder="0.00" />
      </Field>
    </View>}
    {!locked && kind === 'subscription' && <Segmented options={[{ label: '月付', value: '1' }, { label: '季付', value: '3' }, { label: '年付', value: '12' }]}
      value={String(cycle)} onChange={v => setCycle(Number(v) as 1 | 3 | 12)} />}
    {!locked && <DateField label={loan ? '借款日' : '首次扣款'} value={date} onChange={setDate} />}
    {locked && <Text style={help}>历史流水保留原记录。{kind === 'subscription' ? '修改后的价格从下次扣费生效。' : '本金与原始日期已锁定。'}</Text>}
    {split && draft && <Pressable onPress={() => setPreview(!preview)} style={{ gap: 7, padding: 12, backgroundColor: p.primarySoft, borderRadius: 14 }}>
      <Text style={{ ...typography.bodyStrong, color: p.primary }}>首期 {hideAmount ? '****' : formatMoney(planPeriod(draft, 1).amount, { symbol: true })}
        {'    '}{preview ? '收起' : '预览'} {draft.periods} 期 {preview ? '⌃' : '›'}</Text>
      {preview && Array.from({ length: draft.periods }, (_, i) => {
        const part = planPeriod(draft, i + 1);
        return <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={help}>{part.seq}  ·  {part.date}</Text>
          <Money cents={part.amount} symbol size={14} />
        </View>;
      })}
    </Pressable>}
    <Field label={loan ? '实际收付账户' : '扣款账户'}>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 7 }}>
        {options.map(a => <Chip key={a.id} label={a.name} active={a.id === accountId}
          onPress={() => setAccount(a.id)} style={{ minHeight: 40 }} />)}
      </ScrollView>
      {!options.length && <Text style={help}>{accQ.loading ? '读取中…' : '请先在资产管理里添加可用账户'}</Text>}
    </Field>
    {!loan && <Field label="支出分类">
      <CategoryPathPicker categories={catQ.data ?? []} value={category} onChange={setCategory} resetLabel="未分类" />
    </Field>}
    <Text style={help}>{loan && !plan ? '将新增一个' + (lend ? '应收' : '应还') + '账户，并同步记录本金转账。' : tips[kind]}</Text>
    <Button title={plan ? '保存修改' : loan ? (lend ? '确认借出并入账' : '确认借入并入账') : '创建计划'}
      loading={busy} disabled={!options.length} onPress={() => submit(() => savePlan(input(), plan),
        plan ? '计划已更新' : loan ? '已记录本金转账' : '计划已创建，确认付款后再计入支出')} />
  </View>;
}

function Pay({ plan, submit, busy }: { plan: Plan; submit: Save; busy: boolean }) {
  const p = usePalette();
  const { next, openingMissing } = planStatus(plan);
  const repay = plan.kind === 'loan' && !openingMissing;
  const [date, setDate] = useState(next.date <= todayStr() ? next.date : todayStr());
  const [amount, setAmount] = useState(decimal(next.amount));
  const [interest, setInterest] = useState('');
  const action = openingMissing ? '补记本金' : repay ? (plan.lend ? '确认收回' : '确认还款') : '确认支出';
  return <View style={{ gap: 14, padding: spacing.lg }}>
    <Text style={{ ...typography.bodyStrong, color: p.text }}>{plan.title} · {plan.account_name}</Text>
    {repay ? <>
      <Field label={plan.lend ? '收回本金（元）' : '归还本金（元）'}>
        <Input value={amount} keyboardType="decimal-pad" onChangeText={setAmount} />
      </Field>
      <Field label="本次利息（元，选填）">
        <Input value={interest} keyboardType="decimal-pad" onChangeText={setInterest} placeholder="0.00" />
      </Field>
      <Text style={{ ...typography.caption, color: p.textSecondary }}>支持部分归还。利息另记为独立{plan.lend ? '收入' : '支出'}，可在账单中单独维护。</Text>
    </> : <>
      <Text style={{ ...typography.caption, color: p.textSecondary }}>{openingMissing ? '原始本金流水已删除，将重新记录转账。' :
        '第 ' + next.seq + ' 期  ·  计划日 ' + next.date + (next.date > todayStr() ? '  ·  提前支付' : '')}</Text>
      <Text style={{ color: p.text, fontSize: 30, fontWeight: '700' }}>{formatMoney(next.amount, { symbol: true })}</Text>
    </>}
    {!openingMissing && <DateField value={date} label="实际日期" onChange={setDate} />}
    <Button title={action} loading={busy} onPress={() => submit(
      () => postPlan(plan, date, parsePlanMoney(amount), interest.trim() ? parsePlanMoney(interest) : 0),
      action + '成功 · 已更新账本和账户')} />
  </View>;
}

export default function PlansScreen() {
  const p = usePalette();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<{ Plans: { initial?: PlanKind } | undefined }, 'Plans'>>();
  const { ledgerId, ledgers, refresh, hideAmount } = useApp();
  const [kind, setKind] = useState<PlanKind>(route.params?.initial ?? 'installment');
  const [sheet, setSheet] = useState<SheetMode | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [past, setPast] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const query = useQuery(() => listPlans(ledgerId), [ledgerId]);
  const plans = (query.data ?? []).filter(item => item.ledger_id === ledgerId && item.kind === kind);
  const rows = plans.map(plan => ({ plan, ...planStatus(plan) }));
  const active = rows.filter(row => !row.complete && !row.plan.archived);
  const archived = rows.filter(row => row.complete || row.plan.archived);
  const ledger = ledgers.find(l => l.id === ledgerId);
  const sum = active.reduce((n, row) => n + (kind === 'subscription' ? row.plan.amount * (12 / row.plan.cycle) : row.remaining), 0);
  const create = () => setSheet({ kind: 'edit' });
  const openExisting = (mode: 'pay' | 'edit', plan: Plan) => {
    const open = () => setSheet({ kind: mode, plan });
    const hasPrefill = mode === 'pay' || plan.kind === 'subscription' ||
      (plan.kind === 'installment' && !plan.entries.length);
    if (!hideAmount || !hasPrefill) return open();
    Alert.alert('打开后将显示预填金额', '只在这次编辑或记账中显示。', [
      { text: '取消', style: 'cancel' }, { text: '继续', onPress: open },
    ]);
  };
  const close = () => { if (!lock.current) setSheet(null); };
  const submit: Save = async (action, feedback) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      setSheet(null);
      setMessage(feedback);
      refresh();
    } catch (err) {
      const reason = err instanceof Error && !/sqlite|constraint|database|error|statement/i.test(err.message)
        ? err.message : '未能写入，请检查账户与当前计划是否有效后重试';
      Alert.alert('请核对计划', reason);
      query.reload();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const help = { ...typography.caption, lineHeight: 20, color: p.textSecondary };
  const rowStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 } as const;

  return <View style={{ flex: 1, backgroundColor: p.bg }}>
    <View style={{ ...rowStyle, justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 4 }}>
      <Pressable onPress={() => nav.goBack()} accessibilityLabel="返回" style={{ padding: 10 }}>
        <Icon name="chevron-back" size={24} color={p.text} />
      </Pressable>
      <Text style={{ ...typography.heading, color: p.text }}>分期与借还款</Text>
      <Pressable accessibilityLabel={'新增' + labels[kind]} disabled={!ledgerId} onPress={create} style={{ padding: 10 }}>
        <Icon name="add" size={25} color={p.primary} />
      </Pressable>
    </View>
    <View style={{ paddingHorizontal: spacing.lg, paddingBottom: 10 }}>
      <Segmented options={tabs} value={kind} onChange={v => {
        setKind(v); setExpanded(null); setPast(false); setMessage('');
      }} />
    </View>
    <ScrollView key={kind} contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: 60, gap: 14 }}>
      <View style={{ paddingTop: 12, gap: 7 }}>
        <Text style={help}>{ledger?.name}  ·  {kind === 'subscription' ? '按现价估算年费' :
          kind === 'loan' ? '待收与待还本金合计' : '剩余应付（含手续费）'}</Text>
        {query.data && !query.error ? <Money cents={sum} symbol type="plain" size={32} /> : null}
        <Text style={help}>{tips[kind]}</Text>
      </View>
      <Button title={'新增' + labels[kind]} icon="add" onPress={create} disabled={!ledgerId} />
      {!!message && <Text accessibilityLiveRegion="polite" style={{ ...help, color: p.primary }}>{message}</Text>}
      {query.error ? <Button title="读取失败，点击重试" variant="soft" onPress={query.reload} />
        : query.loading ? <Text style={help}>正在读取计划…</Text>
        : !active.length ? <Text style={{ ...help, textAlign: 'center', paddingVertical: 20 }}>
          {kind === 'subscription' ? '还没有追踪中的订阅' : kind === 'loan' ? '暂时没有待收或待还的款项' : '目前没有待付分期'}
        </Text> : null}
      {[...active, ...(past ? archived : [])].map(({ plan, count, remaining, next, paid, complete, openingMissing }) => {
        const loan = kind === 'loan';
        const sub = kind === 'subscription';
        const action = openingMissing ? '补记本金' : loan ? (plan.lend ? '收到还款' : '登记还款')
          : next.date > todayStr() ? '登记提前支付' : sub ? '确认扣费' : '记本期';
        const expandedNow = expanded === plan.id;
        return <Card key={plan.id} style={{ gap: 10 }}>
          <Pressable onPress={() => setExpanded(expandedNow ? null : plan.id)} style={{ ...rowStyle, minHeight: 44 }}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ ...typography.heading, color: p.text }}>{plan.title}</Text>
              <Text style={help} numberOfLines={1}>
                {plan.archived ? '已归档' : complete ? '已结清' : loan ? (plan.lend ? '待收回' : '待归还') :
                  sub ? cycleLabel[plan.cycle] : '已付 ' + count + ' / ' + plan.periods + ' 期'}
                {' · '}{plan.account_name ?? '请选择账户'}
              </Text>
            </View>
            <Money cents={sub ? plan.amount : remaining} type={loan && plan.lend ? 'income' : 'plain'} symbol size={17} />
            <Icon name={expandedNow ? 'chevron-up' : 'chevron-down'} color={p.textTertiary} size={16} />
          </Pressable>
          {!sub && <ProgressBar color={p.primary} value={paid / (plan.amount + plan.fee)} />}
          {!plan.archived && !complete && <View style={rowStyle}>
            <View style={{ flex: 1 }}>
              <Text style={help}>{loan ? openingMissing ? '本金流水已删除' : '已归还本金' : '下次 ' + next.date}</Text>
              <Money cents={loan ? paid : next.amount} type="plain" size={15} symbol />
            </View>
            <Button title={plan.account_id ? action : '选择账户'} variant="soft" disabled={busy}
              onPress={() => openExisting(plan.account_id ? 'pay' : 'edit', plan)} style={{ paddingHorizontal: 14 }} />
          </View>}
          {expandedNow && <>
            <View style={{ ...rowStyle, justifyContent: 'space-between' }}>
              <Text style={help}>{sub ? '累计支出' : loan ? '原始本金' : '分期总额'}</Text>
              <Money cents={sub ? paid : plan.amount + plan.fee} symbol size={15} />
            </View>
            {!!plan.fee && <View style={{ ...rowStyle, justifyContent: 'space-between' }}>
              <Text style={help}>其中手续费</Text><Money cents={plan.fee} symbol size={14} />
            </View>}
            {plan.entries.map(e => <Pressable key={e.tx_id} onPress={() => nav.navigate('TxDetail', { txId: e.tx_id })}
              style={{ ...rowStyle, minHeight: 40, borderTopWidth: 1, borderColor: p.divider }}>
              <Text style={{ ...help, flex: 1 }}>{e.date} · {loan ? (e.seq ? '还款' : '本金') : '第' + e.seq + '期'}</Text>
              <Money cents={e.amount} symbol size={14} /><Icon name="chevron-forward" size={14} color={p.textTertiary} />
            </Pressable>)}
            <View style={rowStyle}>
              {!complete && <Button title="编辑" variant="ghost" onPress={() => openExisting('edit', plan)} style={{ flex: 1 }} />}
              {!complete && <Button title={plan.archived ? '恢复' : '归档'} variant="soft" style={{ flex: 1 }}
                onPress={() => plan.archived ? submit(() => archivePlan(plan), '已恢复计划') :
                  Alert.alert('归档这项计划？', '保留原流水和账户余额。归档后不再计入待办合计，可随时恢复。', [
                    { text: '取消' }, { text: '归档', onPress: () => { setPast(true); void submit(() => archivePlan(plan), '已归档'); } },
                  ])} />}
              {!loan && !plan.entries.length && <Button title="删除" variant="ghost" danger style={{ flex: 1 }}
                onPress={() => Alert.alert('删除空计划？', '这项计划尚未产生账单。', [
                  { text: '取消' }, { text: '删除', style: 'destructive', onPress: () => submit(() => deleteEmptyPlan(plan), '已删除计划') },
                ])} />}
            </View>
          </>}
        </Card>;
      })}
      {!!archived.length && <Button title={past ? '收起已结束的计划' : '查看已结束的计划 · ' + archived.length}
        variant="ghost" onPress={() => setPast(!past)} />}
    </ScrollView>
    {!!sheet && !!ledgerId && <Sheet visible onClose={close} title={sheet.kind === 'pay' ? '核对入账' :
      (sheet.plan ? '编辑' : '新增') + labels[kind]}>
      {sheet.kind === 'pay' ? <Pay plan={sheet.plan} submit={submit} busy={busy} /> :
        <Editor kind={kind} ledgerId={ledgerId} plan={sheet.plan} submit={submit} busy={busy} />}
    </Sheet>}
  </View>;
}

