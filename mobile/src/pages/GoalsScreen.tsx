// 存钱罐：目标储蓄 + 四种存钱模式（随手存 / 定期存 / 随机切分 / 递减阶梯）
import { currencyLabel, t } from '../i18n';
import { celebrateGoal } from '../components/pet/behavior';
import { LightTube } from '../components/LightTube';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { themeMotion } from '../theme/motion';
import { useApp, usePalette } from '../store/AppContext';
import { useMotion } from '../hooks/useMotion';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography } from '../theme/tokens';
import {
  Button,
  Card,
  EmptyState,
  Icon,
  Input,
  Money,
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
import { lightPercent } from '../utils/lightLevel';
import type { RootStackParamList } from '../navigation/types';
import type { GoalMode, GoalView } from '../db/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const challengeName = '52 周存钱挑战';
function displayGoalName(goal: GoalView) {
  if (goal.name !== challengeName || goal.mode !== 'decreasing' || goal.icon !== 'school' ||
      goal.target_amount !== fiftyTwoWeekPlan().total) return goal.name;
  const plan = parsePlanParams(goal);
  return plan.count === 52 && plan.startAmount === 5200 && plan.step === 100
    ? t(challengeName, '52-week challenge') : goal.name;
}

const goalModes = (): { value: GoalMode; label: string; desc: string }[] => [
  { value: 'flexible', label: t('随手存','Flexible'), desc: t('没有期限，想存就存','Deposit whenever you like') },
  { value: 'arbitrary', label: t('定期存','By deadline'), desc: t('有截止日期，金额自定','Pick a deadline and deposit any amount') },
  { value: 'random', label: t('随机切分','Random split'), desc: t('把目标随机切成 N 份，每次存一份','Divide your goal into random amounts and deposit one at a time') },
  { value: 'decreasing', label: t('递减阶梯','Step-down'), desc: t('每期递减，如经典 52 周计划','Save a little less each period, as in the 52-week plan') },
];

const GOAL_ICONS = ['flag', 'home', 'car-sport', 'airplane', 'school', 'heart', 'diamond', 'gift'];

// 删除存入记录后，历史状态可能仍为 done。光柱、达成提示与剩余金额都以当前合计为准。
function reached(goal: GoalView) {
  return goal.target_amount > 0 && goal.saved >= goal.target_amount;
}

function GoalProgress({ goal, motion, delay = 0, expanded = false }: {
  goal: GoalView;
  motion: boolean;
  delay?: number;
  expanded?: boolean;
}) {
  const p = usePalette();
  const { hideAmount } = useApp();
  const ratio = goal.target_amount > 0 ? goal.saved / goal.target_amount : 0;
  const savedLabel = t('已存', 'Saved');
  const mode = goalModes().find(m => m.value === goal.mode)?.label;
  const history = [
    mode,
    hideAmount ? null : t(`已存 ${goal.count} 次`, goal.count === 1 ? '1 deposit' : `${goal.count} deposits`),
    goal.last_date && t('最近 ', 'Last ') + cnDate(goal.last_date),
    goal.deadline && t('截止 ', 'Due ') + cnDate(goal.deadline),
  ].filter(Boolean).join(' · ');

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
      <LightTube
        ratio={hideAmount ? null : ratio}
        color={goal.color}
        icon={goal.icon}
        width={expanded ? 76 : 62}
        height={expanded ? 136 : 110}
        motion={motion}
        delay={delay}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm }}>
          <Text style={{ ...(expanded ? typography.bodyStrong : typography.heading), flexGrow: 1, flexShrink: 1, color: p.text }}>
            {expanded ? savedLabel : displayGoalName(goal)}
          </Text>
          {!hideAmount && (
            <Text style={{ ...typography.caption, color: p.textSecondary, fontVariant: ['tabular-nums'] }}>
              {lightPercent(goal.saved, goal.target_amount)}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: expanded ? 'column' : 'row', flexWrap: 'wrap', alignItems: expanded ? 'flex-start' : 'baseline', columnGap: 5, rowGap: 2 }}>
          {!expanded && <Text style={{ ...typography.caption, color: p.textSecondary }}>{savedLabel}</Text>}
          <Money cents={goal.saved} type="plain" size={expanded ? 25 : 17} style={{ flexShrink: 1 }} symbol />
          <Text style={{ ...typography.caption, flexShrink: 1, color: p.textSecondary, fontVariant: ['tabular-nums'] }}>
            {expanded ? t('目标 ', 'Goal ') : '/ '}{hideAmount ? '****' : formatMoney(goal.target_amount, { symbol: true })}
          </Text>
        </View>
        {!hideAmount && (reached(goal) ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <Icon name="checkmark-circle" size={16} color={p.success} />
            <Text style={{ ...typography.caption, color: p.text }}>{t('已达成', 'Goal reached')}</Text>
          </View>
        ) : (
          <Text style={{ ...typography.caption, color: p.textSecondary, fontVariant: ['tabular-nums'] }}>
            {t('还差 ', 'Left ')}{formatMoney(goal.target_amount - goal.saved, { symbol: true })}
          </Text>
        ))}
        <Text style={{ ...typography.micro, color: p.textSecondary }}>{history}</Text>
      </View>
    </View>
  );
}

export default function GoalsScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { refresh, hideAmount, themeId } = useApp();
  const { stagger } = themeMotion[themeId];
  const motion = useMotion();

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
    if (!name.trim()) return Alert.alert(t('请输入目标名称','Enter a goal name'));
    if (cents <= 0) return Alert.alert(t('请输入目标金额','Enter a target amount'));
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
    if (cents <= 0) return Alert.alert(t('请输入存入金额','Enter a deposit amount'));
    await addContribution(detail.id, cents, todayStr(), depositNote.trim());
    setDepositAmount('');
    setDepositNote('');
    refresh();
    // 刷新详情
    const updated = (await listGoalViews()).find((g) => g.id === detail.id) ?? null;
    if (!hideAmount && detail.status !== 'archived' && !reached(detail) && updated && reached(updated)) celebrateGoal();
    setDetail(updated);
  };

  // 输入备注或切换动效时，随机切分的本期金额保持不变。
  const suggested = useMemo(() => {
    const g = detail;
    if (!g || hideAmount || reached(g)) return null;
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
  }, [detail, hideAmount]);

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
        <Text style={{ ...typography.heading, color: p.text }}>{t('存钱罐','Savings goals')}</Text>
        <Pressable onPress={openCreate} hitSlop={10} style={{ padding: 6 }}>
          <Icon name="add" size={24} color={p.primary} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}>
        {goals.length === 0 ? (
          <EmptyState
            icon="flag-outline"
            title={t('还没有存钱目标','No savings goals yet')}
            desc={currencyLabel('设一个目标，比如「攒 5000 块去旅行」','Try saving ¥5,000 for a trip')}
            action={t('新建目标','New goal')}
            onAction={openCreate}
          />
        ) : (
          goals.map((goal, index) => (
            <Card key={goal.id} onPress={() => setDetail(goal)}>
              <GoalProgress goal={goal} motion={motion} delay={Math.min(index, 4) * stagger} />
            </Card>
          ))
        )}

        {goals.length > 0 ? (
          <Card>
            <Text style={{ ...typography.heading, color: p.text }}>{t('经典 52 周计划','Classic 52-week plan')}</Text>
            <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 6, lineHeight: 20 }}>
              {currencyLabel('第 1 周存 52 元，之后每周少 1 元，第 52 周存 1 元。一年合计 ','Start at ¥52 and save ¥1 less each week, ending with ¥1. Yearly total ¥')}
              {formatMoney(fiftyTwoWeekPlan().total)}{t(' 元。适合用「递减阶梯」模式来做。','. Try the step-down plan.')}
            </Text>
            <Button
              title={t('一键创建 52 周计划','Start a 52-week plan')}
              variant="soft"
              style={{ marginTop: spacing.md }}
              onPress={async () => {
                const plan = fiftyTwoWeekPlan();
                await createGoal({
                  name: challengeName,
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
      <Sheet visible={createOpen} onClose={() => setCreateOpen(false)} title={t('新建存钱目标','New savings goal')}>
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('目标名称','Name')}</Text>
            <Input value={name} onChangeText={setName} placeholder={t('例如：旅行基金','Travel fund')} autoFocus />
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{currencyLabel('目标金额（元）','Target (CNY)')}</Text>
            <Input value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="0" />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('存钱模式','Saving plan')}</Text>
            <View style={{ gap: 8 }}>
              {goalModes().map((m) => (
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
              <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('切成几份','Number of deposits')}</Text>
              <Input value={planCount} onChangeText={setPlanCount} keyboardType="numeric" />
            </View>
          ) : null}

          {mode === 'decreasing' ? (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('首期金额','First deposit')}</Text>
                <Input value={startAmount} onChangeText={setStartAmount} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('每期递减','Decrease per period')}</Text>
                <Input value={step} onChangeText={setStep} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('期数','Periods')}</Text>
                <Input value={planCount} onChangeText={setPlanCount} keyboardType="numeric" />
              </View>
            </View>
          ) : null}

          {mode === 'arbitrary' ? (
            <View style={{ gap: 8 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('截止日期','Deadline')}</Text>
              <Input value={deadline} onChangeText={setDeadline} placeholder="YYYY-MM-DD" />
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('颜色','Color')}</Text>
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
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('图标','Icon')}</Text>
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

          <Button title={t('创建','Create')} onPress={save} />
        </View>
      </Sheet>

      {/* 目标详情 */}
      <Sheet
        visible={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? displayGoalName(detail) : ''}
      >
        {detail ? (
          <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
            <GoalProgress goal={detail} motion={motion} expanded />

            {suggested != null && suggested > 0 && (
              <Button
                title={currencyLabel('按计划存入本期 '+formatMoney(suggested)+' 元','Deposit ¥'+formatMoney(suggested)+' as planned')}
                variant="soft"
                icon="sparkles-outline"
                onPress={() => deposit(suggested)}
              />
            )}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Input
                  value={depositAmount}
                  onChangeText={setDepositAmount}
                  placeholder={t('存入金额','Deposit amount')}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input value={depositNote} onChangeText={setDepositNote} placeholder={t('备注（可选）','Note (optional)')} />
              </View>
            </View>
            <Button title={t('存入','Deposit')} onPress={() => deposit()} />

            <View style={{ gap: 4 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>{t('存入记录','Deposits')}</Text>
              {(contribQ.data ?? []).length === 0 ? (
                <Text style={{ ...typography.caption, color: p.textTertiary, paddingVertical: 12 }}>
                  {t('还没有存入记录','No deposits yet')}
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
                      {c.note || t('存入','Deposit')}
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
              title={t('删除目标','Delete goal')}
              variant="soft"
              danger
              onPress={() =>
                Alert.alert(t('删除目标','Delete goal'), t('存入记录会一并删除。','This also deletes all deposits.'), [
                  { text: t('取消','Cancel'), style: 'cancel' },
                  {
                    text: t('删除','Delete'),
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
