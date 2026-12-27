// 存钱罐：目标储蓄 + 四种存钱模式（随手存 / 定期存 / 随机切分 / 递减阶梯）
import { celebrateGoal } from '../components/pet/behavior';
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
  ProgressBar,
  Segmented,
  Sheet,
} from '../components/ui';
import {
  addContribution,
  createGoal,
  decreasingAmounts,
  deleteContribution,
  deleteGoal,
  fiftyTwoWeekPlan,
  listContributions,
  listGoalViews,
  parsePlanParams,
  randomSplit,
} from '../repo/goals';
import { CATEGORY_COLORS } from '../db/seed';
import { cnDate, formatMoney, todayStr, yuanToCents } from '../utils/format';
import type { RootStackParamList } from '../navigation/types';
import type { GoalMode, GoalView } from '../db/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MODE_INFO: { value: GoalMode; label: string; desc: string }[] = [
  { value: 'flexible', label: '随手存', desc: '没有期限，想存就存' },
  { value: 'arbitrary', label: '定期存', desc: '有截止日期，金额自定' },
  { value: 'random', label: '随机切分', desc: '把目标随机切成 N 份，每次存一份' },
  { value: 'decreasing', label: '递减阶梯', desc: '每期递减，如经典 52 周计划' },
];

const GOAL_ICONS = ['flag', 'home', 'car-sport', 'airplane', 'school', 'heart', 'diamond', 'gift'];

export default function GoalsScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { refresh } = useApp();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [mode, setMode] = useState<GoalMode>('flexible');
  const [planCount, setPlanCount] = useState('12');
  const [startAmount, setStartAmount] = useState('');
  const [step, setStep] = useState('');
  const [icon, setIcon] = useState('flag');
  const [color, setColor] = useState('#2F6BFF');

  const [detail, setDetail] = useState<GoalView | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositNote, setDepositNote] = useState('');

  const goalsQ = useQuery(() => listGoalViews(), []);
  const goals = goalsQ.data ?? [];
  const contribQ = useQuery(
    () => (detail ? listContributions(detail.id, 100) : Promise.resolve([])),
    [detail?.id],
  );

  const openCreate = () => {
    setName('');
    setTarget('');
    setDeadline('');
    setMode('flexible');
    setPlanCount('12');
    setStartAmount('');
    setStep('');
    setIcon('flag');
    setColor('#2F6BFF');
    setCreateOpen(true);
  };

  const save = async () => {
    const cents = yuanToCents(target);
    if (!name.trim()) return Alert.alert('请输入目标名称');
    if (cents <= 0) return Alert.alert('请输入目标金额');
    const plan: Record<string, number> = {};
    if (mode === 'random') plan.count = Math.max(1, Number(planCount) || 12);
    if (mode === 'decreasing') {
      plan.count = Math.max(1, Number(planCount) || 52);
      plan.startAmount = yuanToCents(startAmount || '0');
      plan.step = yuanToCents(step || '0');
    }
    await createGoal({
      name,
      target_amount: cents,
      deadline: deadline || null,
      icon,
      color,
      mode,
      plan_params: plan,
    });
    setCreateOpen(false);
    refresh();
  };

  const deposit = async (amountCents?: number) => {
    if (!detail) return;
    const cents = amountCents ?? yuanToCents(depositAmount);
    if (cents <= 0) return Alert.alert('请输入存入金额');
    await addContribution(detail.id, cents, todayStr(), depositNote.trim());
    setDepositAmount('');
    setDepositNote('');
    refresh();
    // 刷新详情
    const updated = (await listGoalViews()).find((g) => g.id === detail.id) ?? null;
    if (detail.status === 'active' && updated?.status === 'done') celebrateGoal();
    setDetail(updated);
  };

  /** 按计划给出「本期建议金额」 */
  const suggestAmount = (g: GoalView): number | null => {
    const params = parsePlanParams(g);
    if (g.mode === 'decreasing' && params.startAmount != null && params.step != null) {
      const amounts = decreasingAmounts(params.startAmount, params.step, params.count ?? 52);
      return amounts[g.count] ?? null;
    }
    if (g.mode === 'random') {
      const remaining = Math.max(0, g.target_amount - g.saved);
      const left = Math.max(1, (params.count ?? 12) - g.count);
      return randomSplit(remaining, left)[0] ?? null;
    }
    return null;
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
        <Text style={{ ...typography.heading, color: p.text }}>存钱罐</Text>
        <Pressable onPress={openCreate} hitSlop={10} style={{ padding: 6 }}>
          <Icon name="add" size={24} color={p.primary} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}>
        {goals.length === 0 ? (
          <EmptyState
            icon="flag-outline"
            title="还没有存钱目标"
            desc="设一个目标，比如「攒 5000 块去旅行」"
            action="新建目标"
            onAction={openCreate}
          />
        ) : (
          goals.map((g) => {
            const ratio = g.target_amount > 0 ? g.saved / g.target_amount : 0;
            const modeLabel = MODE_INFO.find((m) => m.value === g.mode)?.label ?? '';
            return (
              <Card key={g.id} onPress={() => setDetail(g)}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <IconCircle name={g.icon} color={g.color} size={44} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ ...typography.bodyStrong, color: p.text }}>{g.name}</Text>
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 4,
                          backgroundColor: p.cardAlt,
                        }}
                      >
                        <Text style={{ ...typography.micro, color: p.textTertiary }}>
                          {modeLabel}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }}>
                      已存 {formatMoney(g.saved)} / {formatMoney(g.target_amount)}
                      {g.deadline ? ` · 截止 ${cnDate(g.deadline)}` : ''}
                    </Text>
                  </View>
                  <Text style={{ ...typography.bodyStrong, color: g.color }}>
                    {(ratio * 100).toFixed(0)}%
                  </Text>
                </View>
                <View style={{ marginTop: spacing.md }}>
                  <ProgressBar value={ratio} color={g.color} />
                </View>
                <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 8 }}>
                  已存 {g.count} 次{g.last_date ? ` · 最近 ${cnDate(g.last_date)}` : ''}
                  {g.status === 'done' ? ' · 已达成' : ''}
                </Text>
              </Card>
            );
          })
        )}

        {goals.length > 0 ? (
          <Card>
            <Text style={{ ...typography.heading, color: p.text }}>经典 52 周计划</Text>
            <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 6, lineHeight: 20 }}>
              第 1 周存 52 元，之后每周少 1 元，第 52 周存 1 元。一年合计{' '}
              {formatMoney(fiftyTwoWeekPlan().total)} 元。适合用「递减阶梯」模式来做。
            </Text>
            <Button
              title="一键创建 52 周计划"
              variant="soft"
              style={{ marginTop: spacing.md }}
              onPress={async () => {
                const plan = fiftyTwoWeekPlan();
                await createGoal({
                  name: '52 周存钱挑战',
                  target_amount: plan.total,
                  icon: 'school',
                  color: '#12B76A',
                  mode: 'decreasing',
                  plan_params: { startAmount: 5200, step: 100, count: 52 },
                });
                refresh();
              }}
            />
          </Card>
        ) : null}
      </ScrollView>

      {/* 新建目标 */}
      <Sheet visible={createOpen} onClose={() => setCreateOpen(false)} title="新建存钱目标">
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>目标名称</Text>
            <Input value={name} onChangeText={setName} placeholder="例如：旅行基金" autoFocus />
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>目标金额（元）</Text>
            <Input value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="0" />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>存钱模式</Text>
            <View style={{ gap: 8 }}>
              {MODE_INFO.map((m) => (
                <Pressable
                  key={m.value}
                  onPress={() => setMode(m.value)}
                  style={{
                    padding: 12,
                    borderRadius: radius.md,
                    backgroundColor: mode === m.value ? p.primarySoft : p.cardAlt,
                  }}
                >
                  <Text style={{ ...typography.bodyStrong, color: p.text }}>{m.label}</Text>
                  <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 2 }}>
                    {m.desc}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {mode === 'random' ? (
            <View style={{ gap: 8 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>切成几份</Text>
              <Input value={planCount} onChangeText={setPlanCount} keyboardType="numeric" />
            </View>
          ) : null}

          {mode === 'decreasing' ? (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>首期金额</Text>
                <Input value={startAmount} onChangeText={setStartAmount} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>每期递减</Text>
                <Input value={step} onChangeText={setStep} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>期数</Text>
                <Input value={planCount} onChangeText={setPlanCount} keyboardType="numeric" />
              </View>
            </View>
          ) : null}

          {mode === 'arbitrary' ? (
            <View style={{ gap: 8 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>截止日期</Text>
              <Input value={deadline} onChangeText={setDeadline} placeholder="YYYY-MM-DD" />
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>颜色</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {CATEGORY_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: c,
                    borderWidth: color === c ? 3 : 0,
                    borderColor: p.text,
                  }}
                />
              ))}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>图标</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {GOAL_ICONS.map((ic) => (
                <Pressable
                  key={ic}
                  onPress={() => setIcon(ic)}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: radius.md,
                    backgroundColor: icon === ic ? color : p.cardAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name={ic} size={20} color={icon === ic ? '#fff' : p.textSecondary} />
                </Pressable>
              ))}
            </View>
          </View>

          <Button title="创建" onPress={save} />
        </View>
      </Sheet>

      {/* 目标详情 */}
      <Sheet
        visible={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.name ?? ''}
      >
        {detail ? (
          <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Money cents={detail.saved} type="plain" size={30} style={{ fontWeight: '700' }} symbol />
              <Text style={{ ...typography.caption, color: p.textTertiary }}>
                目标 {formatMoney(detail.target_amount)} · 还差{' '}
                {formatMoney(Math.max(0, detail.target_amount - detail.saved))}
              </Text>
              <View style={{ width: '100%', marginTop: 6 }}>
                <ProgressBar
                  value={detail.target_amount > 0 ? detail.saved / detail.target_amount : 0}
                  color={detail.color}
                />
              </View>
            </View>

            {(() => {
              const s = suggestAmount(detail);
              if (s == null || s <= 0) return null;
              return (
                <Button
                  title={`按计划存入本期 ${formatMoney(s)} 元`}
                  variant="soft"
                  icon="sparkles-outline"
                  onPress={() => deposit(s)}
                />
              );
            })()}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Input
                  value={depositAmount}
                  onChangeText={setDepositAmount}
                  placeholder="存入金额"
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input value={depositNote} onChangeText={setDepositNote} placeholder="备注（可选）" />
              </View>
            </View>
            <Button title="存入" onPress={() => deposit()} />

            <View style={{ gap: 4 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>存入记录</Text>
              {(contribQ.data ?? []).length === 0 ? (
                <Text style={{ ...typography.caption, color: p.textTertiary, paddingVertical: 12 }}>
                  还没有存入记录
                </Text>
              ) : (
                (contribQ.data ?? []).map((c) => (
                  <View
                    key={c.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingVertical: 10,
                      gap: 10,
                    }}
                  >
                    <Text style={{ ...typography.caption, color: p.textTertiary, width: 70 }}>
                      {cnDate(c.date)}
                    </Text>
                    <Text style={{ ...typography.body, color: p.text, flex: 1 }} numberOfLines={1}>
                      {c.note || '存入'}
                    </Text>
                    <Money cents={c.amount} type="income" showSign size={15} />
                    <Pressable
                      onPress={async () => {
                        await deleteContribution(c.id);
                        refresh();
                        const updated = (await listGoalViews()).find((g) => g.id === detail.id) ?? null;
                        setDetail(updated);
                      }}
                      hitSlop={8}
                    >
                      <Icon name="close-circle-outline" size={18} color={p.textTertiary} />
                    </Pressable>
                  </View>
                ))
              )}
            </View>

            <Button
              title="删除目标"
              variant="soft"
              danger
              onPress={() =>
                Alert.alert('删除目标', '存入记录会一并删除。', [
                  { text: '取消', style: 'cancel' },
                  {
                    text: '删除',
                    style: 'destructive',
                    onPress: async () => {
                      await deleteGoal(detail.id);
                      setDetail(null);
                      refresh();
                    },
                  },
                ])
              }
            />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

export { Segmented };
