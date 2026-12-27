import { CategoryPathPicker } from '../components/CategoryPathPicker';
// 周期记账：规则列表、创建、预览下次日期、立即补记
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography } from '../theme/tokens';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Icon,
  IconCircle,
  Input,
  Money,
  Segmented,
  Sheet,
} from '../components/ui';
import { listCategories } from '../repo/categories';
import { listAccounts } from '../repo/accounts';
import {
  createRule,
  deleteRule,
  listRuleViews,
  previewOccurrences,
  runDueRecurring,
  toggleRule,
  type RecurringInput,
} from '../repo/recurring';
import { cnDate, todayStr, yuanToCents } from '../utils/format';
import type { RootStackParamList } from '../navigation/types';
import type { RecurringRuleView, TxType } from '../db/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Freq = 'daily' | 'weekly' | 'monthly' | 'yearly';

const FREQ_LABEL: Record<Freq, string> = {
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
  yearly: '每年',
};
const WEEK_OPTS = [
  { v: 1, l: '一' },
  { v: 2, l: '二' },
  { v: 3, l: '三' },
  { v: 4, l: '四' },
  { v: 5, l: '五' },
  { v: 6, l: '六' },
  { v: 0, l: '日' },
];

export default function RecurringScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { ledgerId, refresh } = useApp();

  const [editOpen, setEditOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<TxType>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [freq, setFreq] = useState<Freq>('monthly');
  const [interval, setInterval] = useState('1');
  const [byday, setByday] = useState<number[]>([]);
  const [bymonthday, setBymonthday] = useState('');
  const [startDate, setStartDate] = useState(todayStr());
  const [endDate, setEndDate] = useState('');

  const rulesQ = useQuery(() => listRuleViews(), []);
  const catQ = useQuery(() => listCategories(), []);
  const accQ = useQuery(() => listAccounts(false), []);

  const rules = rulesQ.data ?? [];

  const openCreate = () => {
    setTitle('');
    setType('expense');
    setAmount('');
    setCategoryId(null);
    setAccountId(null);
    setFreq('monthly');
    setInterval('1');
    setByday([]);
    setBymonthday('');
    setStartDate(todayStr());
    setEndDate('');
    setEditOpen(true);
  };

  const save = async () => {
    const cents = yuanToCents(amount);
    if (cents <= 0) {
      Alert.alert('请输入金额');
      return;
    }
    if (!ledgerId) {
      Alert.alert('请先选择账本');
      return;
    }
    const input: RecurringInput = {
      title: title.trim() || '周期账单',
      type,
      amount: cents,
      category_id: type === 'transfer' ? null : categoryId,
      account_id: accountId,
      ledger_id: ledgerId,
      freq,
      interval: Math.max(1, Number(interval) || 1),
      byday: freq === 'weekly' && byday.length ? byday.join(',') : null,
      bymonthday: freq === 'monthly' && bymonthday ? Number(bymonthday) : null,
      start_date: startDate,
      end_date: endDate || null,
    };
    await createRule(input);
    setEditOpen(false);
    refresh();
  };

  const runNow = async () => {
    const res = await runDueRecurring();
    refresh();
    Alert.alert(
      res.generated > 0 ? `已生成 ${res.generated} 笔` : '没有到期的周期账单',
      res.rules.map((r) => `${r.title} × ${r.count}`).join('\n'),
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
        }}
      >
        <Pressable onPress={() => nav.goBack()} hitSlop={10} style={{ padding: 6 }}>
          <Icon name="chevron-back" size={24} color={p.text} />
        </Pressable>
        <Text style={{ ...typography.heading, color: p.text }}>周期记账</Text>
        <Pressable onPress={openCreate} hitSlop={10} style={{ padding: 6 }}>
          <Icon name="add" size={24} color={p.primary} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}>
        <Text style={{ ...typography.caption, color: p.textTertiary }}>
          房租、订阅、工资这类固定收支设一次，之后每天打开应用会自动补齐到今天。月末规则会自动落到当月最后一天。
        </Text>

        {rules.length === 0 ? (
          <EmptyState
            icon="repeat"
            title="还没有周期账单"
            desc="比如「每月 1 号房租 3000」"
            action="新建"
            onAction={openCreate}
          />
        ) : (
          rules.map((r: RecurringRuleView) => {
            const preview = previewOccurrences(r, 3);
            return (
              <Card key={r.id}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <IconCircle
                    name={r.type === 'transfer' ? 'swap-horizontal' : r.category_icon ?? 'repeat'}
                    color={r.type === 'transfer' ? p.transfer : r.category_color ?? p.textTertiary}
                    size={40}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ ...typography.bodyStrong, color: p.text }}>{r.title}</Text>
                    <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }}>
                      {FREQ_LABEL[r.freq as Freq]}
                      {r.interval > 1 ? ` · 每 ${r.interval} 期` : ''}
                      {r.freq === 'monthly' && r.bymonthday ? ` · ${r.bymonthday} 号` : ''}
                      {r.freq === 'weekly' && r.byday ? ` · 周${r.byday.split(',').map((d) => WEEK_OPTS.find((w) => w.v === Number(d))?.l).join('')}` : ''}
                    </Text>
                  </View>
                  <Money cents={r.amount} type={r.type} showSign size={17} />
                </View>

                <View style={{ marginTop: spacing.md, gap: 4 }}>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>
                    {r.enabled ? '下次' : '已停用'}：{preview[0] ? cnDate(preview[0]) : '-'}
                    {preview.length > 1 ? ` · 之后 ${preview.slice(1).map(cnDate).join('、')}` : ''}
                  </Text>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>
                    已生成 {r.generated_count} 笔
                    {r.count_limit ? ` / 上限 ${r.count_limit}` : ''}
                    {r.end_date ? ` · 截止 ${r.end_date}` : ''}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: spacing.md }}>
                  <Chip
                    label={r.enabled ? '停用' : '启用'}
                    icon={r.enabled ? 'pause-outline' : 'play-outline'}
                    onPress={async () => {
                      await toggleRule(r.id, !r.enabled);
                      refresh();
                    }}
                  />
                  <Chip
                    label="删除"
                    icon="trash-outline"
                    onPress={() =>
                      Alert.alert('删除规则', '已经生成的流水会保留。', [
                        { text: '取消', style: 'cancel' },
                        {
                          text: '删除',
                          style: 'destructive',
                          onPress: async () => {
                            await deleteRule(r.id);
                            refresh();
                          },
                        },
                      ])
                    }
                  />
                </View>
              </Card>
            );
          })
        )}

        {rules.length > 0 ? (
          <Button title="立即补齐到期账单" variant="soft" icon="flash-outline" onPress={runNow} />
        ) : null}
      </ScrollView>

      <Sheet visible={editOpen} onClose={() => setEditOpen(false)} title="新建周期账单">
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
          <Segmented<TxType>
            value={type}
            onChange={next => { setType(next); setCategoryId(null); }}
            options={[
              { value: 'expense', label: '支出' },
              { value: 'income', label: '收入' },
            ]}
          />

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>名称</Text>
            <Input value={title} onChangeText={setTitle} placeholder="例如：房租" autoFocus />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>金额（元）</Text>
            <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>分类</Text>
            <CategoryPathPicker categories={(catQ.data ?? []).filter(c => c.type === type)} value={categoryId}
              resetLabel="未分类" onChange={setCategoryId} />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>账户</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(accQ.data ?? []).map((a) => (
                  <Chip
                    key={a.id}
                    label={a.name}
                    icon={a.icon}
                    active={accountId === a.id}
                    onPress={() => setAccountId(a.id)}
                  />
                ))}
              </View>
            </ScrollView>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>频率</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['daily', 'weekly', 'monthly', 'yearly'] as Freq[]).map((f) => (
                <Chip key={f} label={FREQ_LABEL[f]} active={freq === f} onPress={() => setFreq(f)} />
              ))}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>间隔（每 N 期）</Text>
              <Input value={interval} onChangeText={setInterval} keyboardType="numeric" />
            </View>
            {freq === 'monthly' ? (
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>
                  每月几号（留空=按起始日）
                </Text>
                <Input
                  value={bymonthday}
                  onChangeText={setBymonthday}
                  keyboardType="numeric"
                  placeholder="1-31"
                />
              </View>
            ) : null}
          </View>

          {freq === 'weekly' ? (
            <View style={{ gap: 8 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>星期几</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {WEEK_OPTS.map((w) => (
                  <Pressable
                    key={w.v}
                    onPress={() =>
                      setByday((cur) =>
                        cur.includes(w.v) ? cur.filter((x) => x !== w.v) : [...cur, w.v],
                      )
                    }
                    style={{
                      flex: 1,
                      height: 38,
                      borderRadius: radius.md,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: byday.includes(w.v) ? p.primary : p.cardAlt,
                    }}
                  >
                    <Text
                      style={{
                        ...typography.caption,
                        color: byday.includes(w.v) ? p.onPrimary : p.textSecondary,
                      }}
                    >
                      {w.l}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>起始日期</Text>
              <Input value={startDate} onChangeText={setStartDate} placeholder="YYYY-MM-DD" />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>截止（可空）</Text>
              <Input value={endDate} onChangeText={setEndDate} placeholder="YYYY-MM-DD" />
            </View>
          </View>

          <Button title="保存" onPress={save} />
        </View>
      </Sheet>
    </View>
  );
}
