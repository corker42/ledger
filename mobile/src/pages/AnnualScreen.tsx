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
        if (source === target) return Alert.alert('请选择不同的月份');
        const count = await copyMonthBudgets(source, target);
        setYear(target.slice(0, 4));
        setMessage(count ? '已复制 ' + count + ' 项到 ' + target + '，原有设置已保留' : '没有可补充的预算，原有设置未变动');
      } else {
        if (!remove && (!/^\d{1,9}(?:\.\d{0,2})?$/.test(amount.trim()) || yuanToCents(amount) <= 0)) {
          return Alert.alert('请输入有效金额，最多九位整数和两位小数');
        }
        await saveAnnualLimit(ledgerId, year, remove ? null : yuanToCents(amount));
        setMessage(remove ? '已取消全年上限，月预算已保留' : '已保存年度预算');
      }
      setPanel(null);
      refresh();
    } catch {
      Alert.alert('未能保存，请检查输入或稍后重试');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return <View style={{ flex: 1, backgroundColor: p.bg }}>
    <View style={{ ...row, paddingHorizontal: 10, paddingVertical: 5, justifyContent: 'space-between' }}>
      <Pressable accessibilityLabel="返回" onPress={() => nav.goBack()} style={{ padding: 10 }}>
        <Icon name="chevron-back" size={22} color={p.text} />
      </Pressable>
      <Text style={{ ...typography.heading, color: p.text }}>年度预算</Text>
      <Pressable onPress={() => copy(year + month.slice(4))} style={{ padding: 10 }}>
        <Text style={{ ...typography.bodyStrong, color: p.primary }}>复制月预算</Text>
      </Pressable>
    </View>
    <View style={{ ...row, paddingHorizontal: 12, marginBottom: 8 }}>
      <Pressable accessibilityLabel="上一年" style={{ padding: 10 }} onPress={() => move(-1)}>
        <Icon name="chevron-back" color={p.textSecondary} size={18} />
      </Pressable>
      <Text style={{ ...typography.title, color: p.text }}>{year} 年</Text>
      <Pressable accessibilityLabel="下一年" style={{ padding: 10 }} onPress={() => move(1)}>
        <Icon name="chevron-forward" color={p.textSecondary} size={18} />
      </Pressable>
      <Text style={{ ...help, flex: 1, textAlign: 'right', paddingRight: 6 }} numberOfLines={1}>{ledger?.name}</Text>
    </View>
    <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.lg, paddingBottom: 60 }}>
      {!!message && <Text accessibilityLiveRegion="polite" style={{ ...help, color: p.primary }}>{message}</Text>}
      {query.error ? <Button title="读取失败，点击重试" onPress={query.reload} variant="soft" /> :
        !data ? <Text style={help}>正在汇总全年收支…</Text> : <>
          <Card style={{ gap: 12 }}>
            <View style={row}>
              <View style={{ flex: 1 }}>
                <Text style={help}>全年实际支出</Text>
                <Money cents={data.expense} size={28} type="plain" symbol />
              </View>
              <Chip label={limit ? '调整上限' : '设置上限'} active style={{ minHeight: 42 }} onPress={() => {
                setAmount(limit && !hideAmount ? formatMoney(limit).replace(/,/g, '') : '');
                setPanel('edit');
              }} />
            </View>
            {limit ? <>
              <ProgressBar color={data.expense > limit ? p.warning : p.primary} value={data.expense / limit} />
              <Text style={help}>年度上限 ¥{display(limit)}   ·   {data.expense > limit ? '已超出' : '还可用'} ¥{display(Math.abs(limit - data.expense))}</Text>
            </> : <Text style={help}>全年上限由当前账本单独设置，不改变每月预算。</Text>}
            <View style={row}>
              <View style={{ flex: 1 }}>
                <Text style={help}>全年收入</Text>
                <Money cents={data.income} size={16} type="plain" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={help}>收支结余</Text>
                <Money cents={data.income - data.expense} size={16} type="plain" />
              </View>
            </View>
          </Card>
          <Text style={{ ...typography.heading, color: p.text }}>月度对照</Text>
          <Card style={{ gap: 8 }}>
            <View style={row}>
              <Text style={{ ...help, width: 35 }}>月份</Text>
              {['收入', '支出', '可用预算'].map(label =>
                <Text key={label} style={{ ...help, flex: 1, textAlign: 'right' }}>{label}</Text>)}
            </View>
            {data.rows.map(m => <Pressable key={m.month}
              onPress={() => { setMonth(m.month); nav.goBack(); }}
              style={{ paddingVertical: 9, gap: 8, minHeight: 48, borderTopWidth: 1, borderColor: p.divider }}>
              <View style={row}>
                <Text style={{ ...typography.caption, width: 35, color: p.primary }}>{Number(m.month.slice(-2))} 月</Text>
                {[m.earned, m.spent, m.available].map((n, i) =>
                  <Text key={i} style={{ ...typography.caption, color: p.text, flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }}
                    numberOfLines={1} adjustsFontSizeToFit>{n == null ? '—' : display(n)}</Text>)}
              </View>
              {m.available != null && !hideAmount && <ProgressBar height={4} value={m.spent / Math.max(1, m.available)}
                color={m.spent > m.available ? p.warning : p.primary} />}
            </Pressable>)}
          </Card>
          <Text style={help}>点击月份查看月预算。「—」表示未设置总预算。月预算设置由账本共用，可用预算包含按当前账本计算的上月结转。收支不含待确认和转账。</Text>
        </>}
    </ScrollView>
    {panel && <Sheet visible title={panel === 'edit' ? year + ' 年支出上限' : '复制月预算'} onClose={() => { if (!busy) setPanel(null); }}>
      <View style={{ padding: spacing.lg, gap: 14 }}>
        {panel === 'copy' ? <>
          <PickMonth label="从这个月复制" month={source} set={setSource} />
          <PickMonth label="补充到" month={target} set={setTarget} />
          <Text style={help}>复制总预算、分类预算和结转设置。只补缺项，已有金额不变。所有账本共用月预算。</Text>
          <Button title="复制到指定月份" disabled={source === target} loading={busy} onPress={() => run()} />
        </> : <>
          <Field label="全年可花金额（元）">
            <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
          </Field>
          <Button title="保存上限" loading={busy} onPress={() => run()} />
          {!!limit && <Button title="取消年度上限" variant="ghost" danger disabled={busy}
            onPress={() => Alert.alert('取消年度上限？', '不影响月预算与历史流水。', [
              { text: '返回' }, { text: '确认取消', style: 'destructive', onPress: () => run(true) },
            ])} />}
        </>}
      </View>
    </Sheet>}
  </View>;
}

