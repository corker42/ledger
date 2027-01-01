import {currencyLabel,currencySign} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
import { monthAbbr } from '../utils/monthAbbr';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, Chip, Field, Icon, Input, Money, ProgressBar, Sheet } from '../components/ui';
import { MonthHeader } from '../components/Calendar';
import { useQuery } from '../hooks/useQuery';
import { useApp, usePalette } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';
import { formatMoney, shiftMonth, yuanToCents } from '../utils/format';
import { annualOverview, saveAnnualLimit, copyMonthBudgets } from '../repo/annual';

function PickMonth({ label, month, set }: { label: string; month: string; set: (m: string) => void }) {
  const p = usePalette();
  return <View style={{ gap: 7 }}>
    <Text style={{ ...typography.caption, color: p.textSecondary }}>{label}</Text>
    <MonthHeader month={month} onPrev={() => set(shiftMonth(month, -1))} onNext={() => set(shiftMonth(month, 1))} />
  </View>;
}

export default function AnnualScreen() {
  const p = usePalette();
  const nav = useNavigation();
  const { month, setMonth, ledgerId, ledgers, refresh, hideAmount } = useApp();
  const [year, setYear] = useState(month.slice(0, 4));
  const [amount, setAmount] = useState('');
  const [panel, setPanel] = useState<'edit' | 'copy' | null>(null);
  const [source, setSource] = useState(month);
  const [target, setTarget] = useState(shiftMonth(month, 1));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const query = useQuery(() => annualOverview(ledgerId!, year), [year, ledgerId], !!ledgerId);
  const data = query.data?.year === year && query.data?.ledgerId === ledgerId ? query.data : undefined;
  const limit = data?.limit;
  const help = { ...typography.caption, lineHeight: 20, color: p.textSecondary };
  const row = { flexDirection: 'row', alignItems: 'center', gap: 7 } as const;
  const ledger = ledgers.find(l => l.id === ledgerId);
  const display = (cents: number) => hideAmount ? '****' : formatMoney(cents);
  const move = (offset: number) => {
    setMessage('');
    setYear(String(Math.max(1900, Math.min(2199, Number(year) + offset))));
  };
  const copy = (from: string) => {
    setSource(from);
    setTarget(shiftMonth(from, 1));
    setPanel('copy');
  };
  const run = async (remove = false) => {
    if (!ledgerId || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (panel === 'copy') {
        if (source === target) return Alert.alert(tr("请选择不同的月份", "Choose two different months"));
        const count = await copyMonthBudgets(source, target);
        setYear(target.slice(0, 4));
        setMessage(count ? tr("已复制 ", "Copied ") + count + tr(" 项到 ", " budgets to ") + target + tr("，原有设置已保留", ". Existing settings kept.") : tr("没有可补充的预算，原有设置未变动", "No missing budgets. Existing settings kept."));
      } else {
        if (!remove && (!/^\d{1,9}(?:\.\d{0,2})?$/.test(amount.trim()) || yuanToCents(amount) <= 0)) {
          return Alert.alert(tr("请输入有效金额，最多九位整数和两位小数", "Enter up to nine digits and two decimal places."));
        }
        await saveAnnualLimit(ledgerId, year, remove ? null : yuanToCents(amount));
        setMessage(remove ? tr("已取消全年上限，月预算已保留", "Annual cap removed. Monthly budgets kept.") : tr("已保存年度预算", "Annual budget saved"));
      }
      setPanel(null);
      refresh();
    } catch {
      Alert.alert(tr("未能保存，请检查输入或稍后重试", "Could not save. Check the amount and try again."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return <View style={{ flex: 1, backgroundColor: p.bg }}>
    <View style={{ ...row, paddingHorizontal: 10, paddingVertical: 5, justifyContent: 'space-between' }}>
      <Pressable accessibilityLabel={tr("返回", "Back")} onPress={() => nav.goBack()} style={{ padding: 10 }}>
        <Icon name="chevron-back" size={22} color={p.text} />
      </Pressable>
      <Text style={{ ...typography.heading, color: p.text }}>{tr("年度预算", "Annual budget")}</Text>
      <Pressable onPress={() => copy(year + month.slice(4))} style={{ padding: 10 }}>
        <Text style={{ ...typography.bodyStrong, color: p.primary }}>{tr("复制月预算", "Copy budget")}</Text>
      </Pressable>
    </View>
    <View style={{ ...row, paddingHorizontal: 12, marginBottom: 8 }}>
      <Pressable accessibilityLabel={tr("上一年", "Previous year")} style={{ padding: 10 }} onPress={() => move(-1)}>
        <Icon name="chevron-back" color={p.textSecondary} size={18} />
      </Pressable>
      <Text style={{ ...typography.title, color: p.text }}>{year} {tr("年", "")}</Text>
      <Pressable accessibilityLabel={tr("下一年", "Next year")} style={{ padding: 10 }} onPress={() => move(1)}>
        <Icon name="chevron-forward" color={p.textSecondary} size={18} />
      </Pressable>
      <Text style={{ ...help, flex: 1, textAlign: 'right', paddingRight: 6 }} numberOfLines={1}>{displayLabel(ledger?.name ?? '')}</Text>
    </View>
    <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.lg, paddingBottom: 60 }}>
      {!!message && <Text accessibilityLiveRegion="polite" style={{ ...help, color: p.primary }}>{message}</Text>}
      {query.error ? <Button title={tr("读取失败，点击重试", "Could not load. Tap to retry.")} onPress={query.reload} variant="soft" /> :
        !data ? <Text style={help}>{tr("正在汇总全年收支…", "Loading annual totals…")}</Text> : <>
          <Card style={{ gap: 12 }}>
            <View style={row}>
              <View style={{ flex: 1 }}>
                <Text style={help}>{tr("全年实际支出", "Annual expenses")}</Text>
                <Money cents={data.expense} size={28} type="plain" symbol />
              </View>
              <Chip label={limit ? tr("调整上限", "Edit cap") : tr("设置上限", "Set cap")} active style={{ minHeight: 42 }} onPress={() => {
                setAmount(limit && !hideAmount ? formatMoney(limit).replace(/,/g, '') : '');
                setPanel('edit');
              }} />
            </View>
            {limit ? <>
              <ProgressBar color={data.expense > limit ? p.warning : p.primary} value={data.expense / limit} />
              <Text style={help}>{currencyLabel("年度上限 ¥", "Annual cap ¥")}{display(limit)}   ·   {data.expense > limit ? tr("已超出", "Over by") : tr("还可用", "Remaining")} {currencySign()}{display(Math.abs(limit - data.expense))}</Text>
            </> : <Text style={help}>{tr("全年上限由当前账本单独设置，不改变每月预算。", "The annual cap applies to this ledger only. Monthly budgets stay unchanged.")}</Text>}
            <View style={row}>
              <View style={{ flex: 1 }}>
                <Text style={help}>{tr("全年收入", "Annual income")}</Text>
                <Money cents={data.income} size={16} type="plain" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={help}>{tr("收支结余", "Net")}</Text>
                <Money cents={data.income - data.expense} size={16} type="plain" />
              </View>
            </View>
          </Card>
          <Text style={{ ...typography.heading, color: p.text }}>{tr("月度对照", "Monthly breakdown")}</Text>
          <Card style={{ gap: 8 }}>
            <View style={row}>
              <Text style={{ ...help, width: 35 }}>{tr("月份", "Mo.")}</Text>
              {[tr("收入", "Income"), tr("支出", "Expenses"), tr("可用预算", "Budget")].map(label =>
                <Text key={label} style={{ ...help, flex: 1, textAlign: 'right' }}>{label}</Text>)}
            </View>
            {data.rows.map(m => <Pressable key={m.month}
              onPress={() => { setMonth(m.month); nav.goBack(); }}
              style={{ paddingVertical: 9, gap: 8, minHeight: 48, borderTopWidth: 1, borderColor: p.divider }}>
              <View style={row}>
                <Text style={{ ...typography.caption, width: 35, color: p.primary }}>{tr(Number(m.month.slice(-2))+' 月',monthAbbr(Number(m.month.slice(-2))))}</Text>
                {[m.earned, m.spent, m.available].map((n, i) =>
                  <Text key={i} style={{ ...typography.caption, color: p.text, flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }}
                    numberOfLines={1} adjustsFontSizeToFit>{n == null ? '—' : display(n)}</Text>)}
              </View>
              {m.available != null && !hideAmount && <ProgressBar height={4} value={m.spent / Math.max(1, m.available)}
                color={m.spent > m.available ? p.warning : p.primary} />}
            </Pressable>)}
          </Card>
          <Text style={help}>{tr("点击月份查看月预算。「—」表示未设置总预算。月预算设置由账本共用，可用预算包含按当前账本计算的上月结转。收支不含待确认和转账。", "Tap a month for details. A dash means no overall budget. Monthly budgets are shared, with rollover calculated per ledger. Pending entries and transfers are excluded.")}</Text>
        </>}
    </ScrollView>
    {panel && <Sheet visible title={panel === 'edit' ? year + tr(" 年支出上限", " spending cap") : tr("复制月预算", "Copy budget")} onClose={() => { if (!busy) setPanel(null); }}>
      <View style={{ padding: spacing.lg, gap: 14 }}>
        {panel === 'copy' ? <>
          <PickMonth label={tr("从这个月复制", "Copy from")} month={source} set={setSource} />
          <PickMonth label={tr("补充到", "Copy to")} month={target} set={setTarget} />
          <Text style={help}>{tr("复制总预算、分类预算和结转设置。只补缺项，已有金额不变。所有账本共用月预算。", "Fill in missing budgets and rollover settings across all ledgers. Existing amounts stay unchanged.")}</Text>
          <Button title={tr("复制到指定月份", "Copy to month")} disabled={source === target} loading={busy} onPress={() => run()} />
        </> : <>
          <Field label={currencyLabel("全年可花金额（元）", "Annual spending limit (CNY)")}>
            <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
          </Field>
          <Button title={tr("保存上限", "Save cap")} loading={busy} onPress={() => run()} />
          {!!limit && <Button title={tr("取消年度上限", "Remove annual cap")} variant="ghost" danger disabled={busy}
            onPress={() => Alert.alert(tr("取消年度上限？", "Remove the annual cap?"), tr("不影响月预算与历史流水。", "Monthly budgets and past entries stay unchanged."), [
              { text: tr("返回", "Back") }, { text: tr("确认取消", "Remove cap"), style: 'destructive', onPress: () => run(true) },
            ])} />}
        </>}
      </View>
    </Sheet>}
  </View>;
}

