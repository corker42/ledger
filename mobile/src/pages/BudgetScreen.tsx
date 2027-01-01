import { BudgetLights, BudgetSummary } from '../components/BudgetLights';
import { useMotion } from '../hooks/useMotion';
import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
import { CategoryPathPicker } from '../components/CategoryPathPicker';
// 预算：总预算 + 分类预算，支持结余结转、复制上月
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { spacing, typography } from '../theme/tokens';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Icon,
  IconCircle,
  Input,
  ProgressBar,
  SectionHeader,
  Sheet,
} from '../components/ui';
import { MonthHeader } from '../components/Calendar';
import { listCategories } from '../repo/categories';
import {
  copyFromPrevMonth,
  deleteBudget,
  listBudgetViews,
  budgetSummary,
  setBudget,
} from '../repo/budgets';
import { cnMonth, currentMonthStr, shiftMonth, yuanToCents } from '../utils/format';
import type { BudgetView } from '../db/types';

export default function BudgetScreen() {
  const p = usePalette();
  const { month, setMonth, ledgerId, refresh, hideAmount } = useApp();

  const [editOpen, setEditOpen] = useState(false);
  const [newCategory, setNewCategory] = useState(false);
  const [editing, setEditing] = useState<{ categoryId: number | null; amount: string; rollover: boolean }>({
    categoryId: null,
    amount: '',
    rollover: false,
  });

  const motion = useMotion();
  const [listMode, setListMode] = useState(false);
  const viewsQ = useQuery(async () => ({ month, ledgerId, rows: await listBudgetViews(month, ledgerId) }), [month, ledgerId]);
  const catQ = useQuery(() => listCategories('expense'), []);

  const pending = viewsQ.data?.month !== month || viewsQ.data.ledgerId !== ledgerId;
  const views = viewsQ.data?.rows ?? [];
  const total = views.find((v) => v.category_id == null);
  const catBudgets = views.filter((v) => v.category_id != null);
  const remain = budgetSummary(month, total);

  const budgetTitle = (id: number | null) => {
    if (id == null) return tr("总预算", "Overall budget");
    const names: string[] = [];
    let node = catQ.data?.find(c => c.id === id);
    while (node && names.length < 3) {
      names.unshift(displayLabel(node.name));
      const parent = node.parent_id;
      node = catQ.data?.find(c => c.id === parent);
    }
    return names.join(' › ') || tr("分类预算", "Category budgets");
  };

  const openEdit = (v?: BudgetView, adding = false) => {
    if (hideAmount && v) {
      Alert.alert(tr('金额已隐藏', 'Amounts hidden'),
        tr('请先在首页显示金额，再修改已有预算。', 'Show amounts on Home before editing an existing budget.'));
      return;
    }
    setNewCategory(adding);
    setEditing({
      categoryId: v?.category_id ?? null,
      amount: v ? (v.amount / 100).toString() : '',
      rollover: v ? v.rollover === 1 : false,
    });
    setEditOpen(true);
  };

  const save = async () => {
    const cents = yuanToCents(editing.amount);
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      Alert.alert(tr("请输入有效的预算金额", "Enter a valid budget amount"));
      return;
    }
    if (newCategory) {
      if (editing.categoryId == null) return Alert.alert(tr("请选择预算分类", "Select a category"));
      if (catBudgets.some(v => v.category_id === editing.categoryId)) {
        return Alert.alert(tr("这个分类已有预算", "Budget already exists"), tr("请直接点击原预算修改，或换一个分类。", "Tap the existing budget to edit it, or pick another category."));
      }
    }
    await setBudget(month, editing.categoryId, cents, editing.rollover);
    setEditOpen(false);
    refresh();
  };

  const remove = (v: BudgetView) => {
    Alert.alert(tr("删除预算", "Delete budget"), tr(`确定删除「${budgetTitle(v.category_id)}」的预算？`, `Delete the budget for ${budgetTitle(v.category_id)}?`), [
      { text: tr("取消", "Cancel"), style: 'cancel' },
      {
        text: tr("删除", "Delete"),
        style: 'destructive',
        onPress: async () => {
          await deleteBudget(v.id);
          refresh();
        },
      },
    ]);
  };

  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const copyPrev = async () => {
    const n = await copyFromPrevMonth(month);
    refresh();
    Alert.alert(n > 0 ? tr(`已复制 ${n} 项预算`, `Budgets copied: ${n}`) : tr("上月没有可复制的预算，或本月已全部设置", "No new budgets to copy from last month."));
  };

  const ratio = (v: BudgetView) => (!hideAmount && v.available > 0 ? v.spent / v.available : 0);
  const findCategory = (id: number) => catBudgets.find(v => v.category_id === id);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:spacing.lg}}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("返回上一页", "Back")} onPress={()=>nav.goBack()}
          style={{minHeight:48,flexDirection:'row',alignItems:'center',gap:3}}>
          <Icon name="chevron-back" size={21} color={p.text}/>
          <Text style={{...typography.bodyStrong,color:p.text}}>{tr("预算", "Budget")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('Annual')}
          style={{marginLeft:'auto',minHeight:48,paddingHorizontal:16,justifyContent:'center'}}>
          <Text style={{...typography.bodyStrong,color:p.primary}}>{tr("年度预算", "Annual")}</Text>
        </Pressable>
        <Pressable onPress={copyPrev} style={{minHeight:48,justifyContent:'center'}}>
          <Text style={{...typography.bodyStrong,color:p.primary}}>{tr("复制上月", "Copy last month")}</Text>
        </Pressable>
      </View>
      <MonthHeader
        month={month}
        onPrev={() => setMonth(shiftMonth(month, -1))}
        onNext={() => setMonth(shiftMonth(month, 1))}
        onToday={() => setMonth(currentMonthStr())}
      />

      {pending && !viewsQ.error && <ActivityIndicator color={p.primary} accessibilityLabel={tr('正在读取预算', 'Loading budget')}/>}
      {viewsQ.error ? (
        <Button title={tr("预算读取失败，点此重试", "Couldn't load budgets. Retry")} onPress={viewsQ.reload}/>
      ) : null}
      {/* Keep category keys mounted between months without exposing stale amounts. */}
      <ScrollView
        pointerEvents={pending || viewsQ.error ? 'none' : 'auto'}
        accessibilityElementsHidden={pending || !!viewsQ.error}
        importantForAccessibility={pending || viewsQ.error ? 'no-hide-descendants' : 'auto'}
        style={{ opacity: pending || viewsQ.error ? 0 : 1 }}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        {/* 总预算 */}
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ ...typography.caption, color: p.textTertiary }}>
              {cnMonth(month)} {tr("· 总预算", "· Overall budget")}
            </Text>
            <Pressable onPress={() => openEdit(total)} hitSlop={8}>
              <Text style={{ ...typography.caption, color: p.primary }}>
                {total ? tr("修改", "Edit") : tr("设置", "Set")}
              </Text>
            </Pressable>
          </View>
          {total && remain ? (
            <>
              <View style={{ marginTop: spacing.md }}>
                <BudgetSummary {...remain} hidden={hideAmount} motion={motion}/>
              </View>
              {total.rollover ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  <Icon name="arrow-forward-circle-outline" size={14} color={p.textTertiary} />
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>
                    {tr("已开启结余结转，上月剩余会自动加到本月", "Unused funds from last month carry over automatically.")}
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <EmptyState
              icon="pie-chart-outline"
              title={tr("还没有总预算", "No overall budget")}
              desc={tr("设定总预算后，概览页会显示剩余可花和日均额度", "Set a budget to see your remaining and daily amounts on Home.")}
              action={tr("设置总预算", "Set overall budget")}
              onAction={() => openEdit()}
            />
          )}
        </Card>

        {/* 分类预算 */}
        <View>
          <SectionHeader
            title={tr("分类预算", "Category budgets")}
            action={tr("添加", "Add")}
            onAction={() => openEdit(undefined, true)}
          />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            {catBudgets.length === 0 ? (
              <EmptyState
                icon="list-outline"
                title={tr("还没有分类预算", "No category budgets")}
                desc={tr("给「餐饮」「购物」这类高频分类单独设预算，超支会提前提醒", "Set limits for categories like food or shopping to see when you are nearing your budget.")}
              />
            ) : !listMode ? (
              <View style={{padding: spacing.md}}>
                <BudgetLights items={catBudgets.map(v => ({
                  id: v.category_id!, icon: v.category_icon ?? 'pricetag', title: budgetTitle(v.category_id),
                  color: v.category_color ?? p.primary, spent: v.spent, available: v.available,
                }))} hidden={hideAmount} motion={motion}
                  onEdit={id => { const v = findCategory(id); if (v) openEdit(v); }}
                  onDelete={id => { const v = findCategory(id); if (v) remove(v); }}/>
              </View>
            ) : (
              catBudgets.map((v, i) => (
                <View key={v.id}>
                  {i > 0 ? (
                    <View style={{ height: 1, backgroundColor: p.divider, marginLeft: 60 }} />
                  ) : null}
                  <Pressable
                    onPress={() => openEdit(v)}
                    onLongPress={() => remove(v)}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      padding: spacing.lg,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <IconCircle
                      name={v.category_icon ?? 'pricetag'}
                      color={v.category_color ?? p.textTertiary}
                      size={36}
                    />
                    <View style={{ flex: 1, gap: 6 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ ...typography.body, color: p.text, flex: 1, marginRight: 6 }}>
                          {budgetTitle(v.category_id)}
                        </Text>
                        <Text
                          style={{
                            ...typography.caption,
                            color: ratio(v) > 1 ? p.danger : p.textSecondary,
                          }}
                        >
                          {hideAmount?'••••':(v.spent / 100).toFixed(2)} / {hideAmount?'••••':(v.available / 100).toFixed(2)}
                        </Text>
                      </View>
                      <ProgressBar
                        value={ratio(v)}
                        height={6}
                        color={
                          ratio(v) > 1
                            ? p.danger
                            : ratio(v) >= 0.8
                              ? p.warning
                              : v.category_color ?? p.primary
                        }
                      />
                    </View>
                  </Pressable>
                </View>
              ))
            )}
          </Card>
          {catBudgets.length > 0 ? (
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Text style={{ ...typography.micro, color: p.textSecondary, flex: 1 }}>
                {listMode ? tr("点按修改，长按删除", "Tap to edit. Hold to delete.")
                  : tr("点光柱查看已用额度，长按删除预算", "Tap a light to see spending. Hold to delete a budget.")}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setListMode(!listMode)}
                style={{ minHeight: 44, alignItems: 'center', flexDirection: 'row', gap: 4 }}>
                <Icon name={listMode ? 'bar-chart-outline' : 'list-outline'} color={p.primary} size={17}/>
                <Text style={{ ...typography.caption, color: p.primary }}>
                  {listMode ? tr('光柱', 'Lights') : tr('列表', 'List')}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* 编辑面板 */}
      <Sheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        title={newCategory ? tr("添加分类预算", "Add category budget") : editing.categoryId == null ? tr("总预算", "Overall budget") : tr("修改分类预算", "Edit category budget")}
      >
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
          {newCategory ? (
            <View style={{ gap: 8 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("选择分类 · 包含下级支出", "Choose category · includes subcategories")}</Text>
              <CategoryPathPicker categories={catQ.data ?? []} value={editing.categoryId}
                onChange={categoryId => setEditing({ ...editing, categoryId })} />
            </View>
          ) : editing.categoryId != null ? (
            <Text style={{ ...typography.bodyStrong, color: p.text }}>{budgetTitle(editing.categoryId)}</Text>
          ) : null}

          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{currencyLabel("预算金额（元）", "Budget (CNY)")}</Text>
            <Input
              value={editing.amount}
              onChangeText={(t) => setEditing({ ...editing, amount: t })}
              placeholder="0"
              keyboardType="decimal-pad"
              autoFocus
            />
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ ...typography.body, color: p.text }}>{tr("结余结转到下月", "Roll over unused funds")}</Text>
              <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 2 }}>
                {tr("上月没花完的额度自动加到本月", "Add any unused funds to next month.")}
              </Text>
            </View>
            <Chip
              label={editing.rollover ? tr("已开启", "On") : tr("关闭", "Off")}
              active={editing.rollover}
              onPress={() => setEditing({ ...editing, rollover: !editing.rollover })}
            />
          </View>

          <Button title={tr("保存", "Save")} onPress={save} />
        </View>
      </Sheet>
    </View>
  );
}
