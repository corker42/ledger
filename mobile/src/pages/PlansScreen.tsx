import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel, isEnglish } from '../i18n';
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

const labels = () => ({ installment: tr('分期','installment plan'), subscription: tr('订阅','subscription'), loan: tr('借还款','loan') });
const tabs = (): { value: PlanKind; label: string }[] => [
  { value: 'installment', label: tr("分期", "Installments") }, { value: 'loan', label: tr("借还款", "Loans") }, { value: 'subscription', label: tr("订阅", "Subscriptions") },
];
const tips = () => ({
  installment: tr("先用后付可填 1 期，到期确认才计入支出。分期按实付记录，请勿重复记全款。", "For pay later, choose one payment. Confirm each payment when due to avoid counting the purchase twice."),
  loan: tr("借入和借出本金走账户转账。归还时只把利息计入收支。", "Principal moves between accounts. Only interest counts toward income or spending."),
  subscription: tr("按实际扣费逐次确认。已在「周期记账」启用自动入账的服务，请勿重复创建。", "Confirm each charge as it occurs. Skip subscriptions already recorded automatically."),
});
const cycleLabel = () => ({ 1: tr("每月", "Monthly"), 3: tr("每季度", "Quarterly"), 12: tr("每年", "Yearly") });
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
    {loan && !plan && <Segmented options={[{ label: tr("我借入", "Borrowing"), value: 'in' }, { label: tr("我借出", "Lending"), value: 'out' }]}
      value={lend ? 'out' : 'in'} onChange={v => setLend(v === 'out' ? 1 : 0)} />}
    <Field label={loan ? tr("对方姓名或用途", "Name or purpose") : tr("名称", "Name")}>
      <Input value={title} onChangeText={setTitle} placeholder={loan ? tr("输入对方姓名", "Enter a name") : split ? tr("输入分期项目", "Installment name") : tr("输入订阅名称", "Subscription name")} />
    </Field>
    {(!locked || kind === 'subscription') && <Field label={loan ? currencyLabel("本金（元）", "Principal (CNY)") : split ? currencyLabel("分期本金总额（元）", "Total principal (CNY)") : currencyLabel("每次扣费（元）", "Charge (CNY)")}>
      <Input value={price} onChangeText={setPrice} placeholder="0.00" keyboardType="decimal-pad" />
    </Field>}
    {split && !locked && <View style={{ flexDirection: 'row', gap: 12 }}>
      <Field label={tr("期数（1 期为后付）", "Payments (1 for pay later)")} style={{ flex: 1 }}>
        <Input value={periods} onChangeText={setPeriods} keyboardType="numeric" />
      </Field>
      <Field label={currencyLabel("手续费总额（元）", "Total fees (CNY)")} style={{ flex: 1.5 }}>
        <Input value={fee} onChangeText={setFee} keyboardType="decimal-pad" placeholder="0.00" />
      </Field>
    </View>}
    {!locked && kind === 'subscription' && <Segmented options={[{ label: tr("月付", "Monthly"), value: '1' }, { label: tr("季付", "Quarterly"), value: '3' }, { label: tr("年付", "Yearly"), value: '12' }]}
      value={String(cycle)} onChange={v => setCycle(Number(v) as 1 | 3 | 12)} />}
    {!locked && <DateField label={loan ? tr("借款日", "Loan date") : tr("首次扣款", "First payment")} value={date} onChange={setDate} />}
    {locked && <Text style={help}>{tr("历史流水保留原记录。", "Past entries will stay unchanged. ")}{kind === 'subscription' ? tr("修改后的价格从下次扣费生效。", "The new price starts with the next charge.") : tr("本金与原始日期已锁定。", "Principal and start date are locked.")}</Text>}
    {split && draft && <Pressable onPress={() => setPreview(!preview)} style={{ gap: 7, padding: 12, backgroundColor: p.primarySoft, borderRadius: 14 }}>
      <Text style={{ ...typography.bodyStrong, color: p.primary }}>{tr("首期", "First payment")} {hideAmount ? '****' : formatMoney(planPeriod(draft, 1).amount, { symbol: true })}
        {'    '}{preview ? tr("收起", "Hide") : tr("预览", "Preview")} {draft.periods} {tr("期", "payments")} {preview ? '⌃' : '›'}</Text>
      {preview && Array.from({ length: draft.periods }, (_, i) => {
        const part = planPeriod(draft, i + 1);
        return <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={help}>{part.seq}  ·  {part.date}</Text>
          <Money cents={part.amount} symbol size={14} />
        </View>;
      })}
    </Pressable>}
    <Field label={loan ? tr("实际收付账户", "Payment account") : tr("扣款账户", "Charge account")}>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 7 }}>
        {options.map(a => <Chip key={a.id} label={displayLabel(a.name)} active={a.id === accountId}
          onPress={() => setAccount(a.id)} style={{ minHeight: 40 }} />)}
      </ScrollView>
      {!options.length && <Text style={help}>{accQ.loading ? tr("读取中…", "Loading…") : tr("请先在资产管理里添加可用账户", "Add an account in Assets first.")}</Text>}
    </Field>
    {!loan && <Field label={tr("支出分类", "Expense category")}>
      <CategoryPathPicker categories={catQ.data ?? []} value={category} onChange={setCategory} resetLabel={tr("未分类", "Uncategorized")} />
    </Field>}
    <Text style={help}>{loan && !plan ? tr("将新增一个", "This will add a ") + (lend ? tr("应收", "Receivable") : tr("应还", "Payable")) + tr("账户，并同步记录本金转账。", " account and record a transfer for the principal.") : tips()[kind]}</Text>
    <Button title={plan ? tr("保存修改", "Save changes") : loan ? (lend ? tr("确认借出并入账", "Record loan given") : tr("确认借入并入账", "Record loan received")) : tr("创建计划", "Create plan")}
      loading={busy} disabled={!options.length} onPress={() => submit(() => savePlan(input(), plan),
        plan ? tr("计划已更新", "Plan updated") : loan ? tr("已记录本金转账", "Principal transferred") : tr("计划已创建，确认付款后再计入支出", "Plan created. Payments count toward spending once confirmed."))} />
  </View>;
}

function Pay({ plan, submit, busy }: { plan: Plan; submit: Save; busy: boolean }) {
  const p = usePalette();
  const { next, openingMissing } = planStatus(plan);
  const repay = plan.kind === 'loan' && !openingMissing;
  const [date, setDate] = useState(next.date <= todayStr() ? next.date : todayStr());
  const [amount, setAmount] = useState(decimal(next.amount));
  const [interest, setInterest] = useState('');
  const action = openingMissing ? tr("补记本金", "Restore principal") : repay ? (plan.lend ? tr("确认收回", "Confirm receipt") : tr("确认还款", "Confirm payment")) : tr("确认支出", "Confirm expense");
  return <View style={{ gap: 14, padding: spacing.lg }}>
    <Text style={{ ...typography.bodyStrong, color: p.text }}>{plan.title} · {displayLabel(plan.account_name ?? '')}</Text>
    {repay ? <>
      <Field label={plan.lend ? currencyLabel("收回本金（元）", "Principal received (CNY)") : currencyLabel("归还本金（元）", "Principal repaid (CNY)")}>
        <Input value={amount} keyboardType="decimal-pad" onChangeText={setAmount} />
      </Field>
      <Field label={currencyLabel("本次利息（元，选填）", "Interest (CNY, optional)")}>
        <Input value={interest} keyboardType="decimal-pad" onChangeText={setInterest} placeholder="0.00" />
      </Field>
      <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("支持部分归还。利息另记为独立", "Partial repayments are supported. Interest is recorded separately as ")}{plan.lend ? tr("收入", "Income") : tr("支出", "Expenses")}{tr("，可在账单中单独维护。", " and can be edited from Entries.")}</Text>
    </> : <>
      <Text style={{ ...typography.caption, color: p.textSecondary }}>{openingMissing ? tr("原始本金流水已删除，将重新记录转账。", "The principal transfer was deleted and will be recorded again.") :
        tr("第 ", "Payment ") + next.seq + tr(" 期  ·  计划日 ", " ·  Due ") + next.date + (next.date > todayStr() ? tr("  ·  提前支付", "  ·  Early payment") : '')}</Text>
      <Text style={{ color: p.text, fontSize: 30, fontWeight: '700' }}>{formatMoney(next.amount, { symbol: true })}</Text>
    </>}
    {!openingMissing && <DateField value={date} label={tr("实际日期", "Actual date")} onChange={setDate} />}
    <Button title={action} loading={busy} onPress={() => submit(
      () => postPlan(plan, date, parsePlanMoney(amount), interest.trim() ? parsePlanMoney(interest) : 0),
      tr(action + '成功 · 已更新账本和账户','Saved · Ledger and account updated'))} />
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
    Alert.alert(tr("打开后将显示预填金额", "Reveal the amount?"), tr("只在这次编辑或记账中显示。", "Only visible while you edit this entry."), [
      { text: tr("取消", "Cancel"), style: 'cancel' }, { text: tr("继续", "Continue"), onPress: open },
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
      const reason = !isEnglish() && err instanceof Error && !/sqlite|constraint|database|error|statement/i.test(err.message)
        ? err.message : tr("未能写入，请检查账户与当前计划是否有效后重试", "Check the account and plan, then try again.");
      Alert.alert(tr("请核对计划", "Check the plan"), reason);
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
      <Pressable onPress={() => nav.goBack()} accessibilityLabel={tr("返回", "Back")} style={{ padding: 10 }}>
        <Icon name="chevron-back" size={24} color={p.text} />
      </Pressable>
      <Text style={{ ...typography.heading, color: p.text }}>{tr("分期与借还款", "Payment plans")}</Text>
      <Pressable accessibilityLabel={tr('新增','Add ') + labels()[kind]} disabled={!ledgerId} onPress={create} style={{ padding: 10 }}>
        <Icon name="add" size={25} color={p.primary} />
      </Pressable>
    </View>
    <View style={{ paddingHorizontal: spacing.lg, paddingBottom: 10 }}>
      <Segmented options={tabs()} value={kind} onChange={v => {
        setKind(v); setExpanded(null); setPast(false); setMessage('');
      }} />
    </View>
    <ScrollView key={kind} contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: 60, gap: 14 }}>
      <View style={{ paddingTop: 12, gap: 7 }}>
        <Text style={help}>{displayLabel(ledger?.name ?? '')}  ·  {kind === 'subscription' ? tr("按现价估算年费", "Estimated annual cost") :
          kind === 'loan' ? tr("待收与待还本金合计", "Outstanding principal") : tr("剩余应付（含手续费）", "Remaining balance with fees")}</Text>
        {query.data && !query.error ? <Money cents={sum} symbol type="plain" size={32} /> : null}
        <Text style={help}>{tips()[kind]}</Text>
      </View>
      <Button title={tr('新增','Add ') + labels()[kind]} icon="add" onPress={create} disabled={!ledgerId} />
      {!!message && <Text accessibilityLiveRegion="polite" style={{ ...help, color: p.primary }}>{message}</Text>}
      {query.error ? <Button title={tr("读取失败，点击重试", "Could not load. Tap to retry.")} variant="soft" onPress={query.reload} />
        : query.loading ? <Text style={help}>{tr("正在读取计划…", "Loading plans…")}</Text>
        : !active.length ? <Text style={{ ...help, textAlign: 'center', paddingVertical: 20 }}>
          {kind === 'subscription' ? tr("还没有追踪中的订阅", "No active subscriptions") : kind === 'loan' ? tr("暂时没有待收或待还的款项", "No outstanding loans") : tr("目前没有待付分期", "No installments due")}
        </Text> : null}
      {[...active, ...(past ? archived : [])].map(({ plan, count, remaining, next, paid, complete, openingMissing }) => {
        const loan = kind === 'loan';
        const sub = kind === 'subscription';
        const action = openingMissing ? tr("补记本金", "Restore principal") : loan ? (plan.lend ? tr("收到还款", "Record receipt") : tr("登记还款", "Record payment"))
          : next.date > todayStr() ? tr("登记提前支付", "Pay early") : sub ? tr("确认扣费", "Confirm charge") : tr("记本期", "Record payment");
        const expandedNow = expanded === plan.id;
        return <Card key={plan.id} style={{ gap: 10 }}>
          <Pressable onPress={() => setExpanded(expandedNow ? null : plan.id)} style={{ ...rowStyle, minHeight: 44 }}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ ...typography.heading, color: p.text }}>{plan.title}</Text>
              <Text style={help} numberOfLines={1}>
                {plan.archived ? tr("已归档", "Archived") : complete ? tr("已结清", "Settled") : loan ? (plan.lend ? tr("待收回", "Due in") : tr("待归还", "Due out")) :
                  sub ? cycleLabel()[plan.cycle] : tr("已付 ", "Paid ") + count + ' / ' + plan.periods + tr(" 期", " payments")}
                {' · '}{displayLabel(plan.account_name ?? tr("请选择账户", "Choose account"))}
              </Text>
            </View>
            <Money cents={sub ? plan.amount : remaining} type={loan && plan.lend ? 'income' : 'plain'} symbol size={17} />
            <Icon name={expandedNow ? 'chevron-up' : 'chevron-down'} color={p.textTertiary} size={16} />
          </Pressable>
          {!sub && <ProgressBar color={p.primary} value={paid / (plan.amount + plan.fee)} />}
          {!plan.archived && !complete && <View style={rowStyle}>
            <View style={{ flex: 1 }}>
              <Text style={help}>{loan ? openingMissing ? tr("本金流水已删除", "Principal entry deleted") : tr("已归还本金", "Principal repaid") : tr("下次 ", "Next ") + next.date}</Text>
              <Money cents={loan ? paid : next.amount} type="plain" size={15} symbol />
            </View>
            <Button title={plan.account_id ? action : tr("选择账户", "Choose account")} variant="soft" disabled={busy}
              onPress={() => openExisting(plan.account_id ? 'pay' : 'edit', plan)} style={{ paddingHorizontal: 14 }} />
          </View>}
          {expandedNow && <>
            <View style={{ ...rowStyle, justifyContent: 'space-between' }}>
              <Text style={help}>{sub ? tr("累计支出", "Spent so far") : loan ? tr("原始本金", "Original principal") : tr("分期总额", "Total")}</Text>
              <Money cents={sub ? paid : plan.amount + plan.fee} symbol size={15} />
            </View>
            {!!plan.fee && <View style={{ ...rowStyle, justifyContent: 'space-between' }}>
              <Text style={help}>{tr("其中手续费", "Fees included")}</Text><Money cents={plan.fee} symbol size={14} />
            </View>}
            {plan.entries.map(e => <Pressable key={e.tx_id} onPress={() => nav.navigate('TxDetail', { txId: e.tx_id })}
              style={{ ...rowStyle, minHeight: 40, borderTopWidth: 1, borderColor: p.divider }}>
              <Text style={{ ...help, flex: 1 }}>{e.date} · {loan ? (e.seq ? tr("还款", "Repayment") : tr("本金", "Principal")) : tr('第' + e.seq + '期','Payment ' + e.seq)}</Text>
              <Money cents={e.amount} symbol size={14} /><Icon name="chevron-forward" size={14} color={p.textTertiary} />
            </Pressable>)}
            <View style={rowStyle}>
              {!complete && <Button title={tr("编辑", "Edit")} variant="ghost" onPress={() => openExisting('edit', plan)} style={{ flex: 1 }} />}
              {!complete && <Button title={plan.archived ? tr("恢复", "Restore") : tr("归档", "Archive")} variant="soft" style={{ flex: 1 }}
                onPress={() => plan.archived ? submit(() => archivePlan(plan), tr("已恢复计划", "Plan restored")) :
                  Alert.alert(tr("归档这项计划？", "Archive this plan?"), tr("保留原流水和账户余额。归档后不再计入待办合计，可随时恢复。", "Entries and balances stay unchanged. Archived plans are excluded from upcoming totals. You can restore them anytime."), [
                    { text: tr("取消", "Cancel") }, { text: tr("归档", "Archive"), onPress: () => { setPast(true); void submit(() => archivePlan(plan), tr("已归档", "Archived")); } },
                  ])} />}
              {!loan && !plan.entries.length && <Button title={tr("删除", "Delete")} variant="ghost" danger style={{ flex: 1 }}
                onPress={() => Alert.alert(tr("删除空计划？", "Delete this empty plan?"), tr("这项计划尚未产生账单。", "There are no entries for this plan."), [
                  { text: tr("取消", "Cancel") }, { text: tr("删除", "Delete"), style: 'destructive', onPress: () => submit(() => deleteEmptyPlan(plan), tr("已删除计划", "Plan deleted")) },
                ])} />}
            </View>
          </>}
        </Card>;
      })}
      {!!archived.length && <Button title={past ? tr("收起已结束的计划", "Hide past plans") : tr("查看已结束的计划 · ", "Past plans · ") + archived.length}
        variant="ghost" onPress={() => setPast(!past)} />}
    </ScrollView>
    {!!sheet && !!ledgerId && <Sheet visible onClose={close} title={sheet.kind === 'pay' ? tr("核对入账", "Confirm payment") :
      (sheet.plan ? tr('编辑','Edit ') : tr('新增','Add ')) + labels()[kind]}>
      {sheet.kind === 'pay' ? <Pay plan={sheet.plan} submit={submit} busy={busy} /> :
        <Editor kind={kind} ledgerId={ledgerId} plan={sheet.plan} submit={submit} busy={busy} />}
    </Sheet>}
  </View>;
}

