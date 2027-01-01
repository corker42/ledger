import {currencySign} from '../i18n';
import { t as tr, label as displayLabel, isEnglish } from '../i18n';
// 概览：本月收支、预算进度、待确认提醒、分类排行、最近流水
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography } from '../theme/tokens';
import {
  Card,
  Chip,
  EmptyState,
  Icon,
  IconCircle,
  Money,
  ProgressBar,
  SectionHeader,
  Sheet,
} from '../components/ui';
import { WorldHeader } from '../components/WorldHeader';
import HomeOrder from '../components/HomeOrder';
import { TxRow } from '../components/TxRow';
import { TxActions } from '../components/TxActions';
import { DonutChart, RankBar } from '../components/charts';
import AddTransactionSheet, { type AddTxPreset } from '../components/AddTransactionSheet';
import { colorize } from '../utils/categoryColors';
import { listCategories } from '../repo/categories';
import { quickExpenses } from '../utils/holiday';
import {
  categoryStats,
  dailyStats,
  listPending,
  listTransactions,
} from '../repo/transactions';
import { remainingToSpend } from '../repo/budgets';
import { netWorth } from '../repo/accounts';
import { MotionAmount } from '../components/MotionAmount';
import { TopUpTour } from '../components/TopUp';
import { formatMoney, relativeDay, currentMonthStr, monthEnd, monthStart } from '../utils/format';
import type { RootStackParamList } from '../navigation/types';
import type { TxView } from '../db/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function HomeScreen() {
  const { month, ledgerId } = useApp();
  return <LedgerOverview key={`${ledgerId}:${month}`}/>;
}

function LedgerOverview() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const {
    month,
    ledgerId,
    ledgers,
    setLedgerId,
    hideAmount,
    autoRecurringCount,
  } = useApp();
  const [addVisible, setAddVisible] = useState(false);
  const [practice,setPractice] = useState(false);
  const [preset, setPreset] = useState<AddTxPreset>();
  const shortcuts = useQuery(async () => quickExpenses(await listCategories('expense')), []);
  const openAdd = (category?: { id: number; parent_id: number | null }) => {
    setPreset({
      category_id: category?.id,
      parent_id: category?.parent_id,
      date: month === currentMonthStr() ? undefined : monthStart(month),
    });
    setAddVisible(true);
  };
  const [saved, setSaved] = useState(0);
  const [showLedgerPicker, setShowLedgerPicker] = useState(false);
  const [headerOffscreen, setHeaderOffscreen] = useState(false);
  const [rowPanel, setRowPanel] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const belowHeader = useRef(false);

  const range = useMemo(
    () => ({ start: monthStart(month), end: monthEnd(month), ledgerId }),
    [month, ledgerId],
  );

  const budgetQ = useQuery(() => remainingToSpend(month, ledgerId), [month, ledgerId]);
  const catQ = useQuery(() => categoryStats({ ...range, type: 'expense', depth: 1 }), [range]);
  const recentQ = useQuery(async () => {
    // 明细只预览六笔，日合计仍取当前账本该日全部已确认支出。
    const [rows, days] = await Promise.all([
      listTransactions({ ledgerId, startDate: range.start, endDate: range.end, limit: 6 }),
      dailyStats(range),
    ]);
    // 同一批按日统计同时驱动月合计和日合计，避免快改或撤销时两个数字分两帧刷新。
    let income = 0, expense = 0;
    const totals = new Map<string, number>();
    for (const day of days) {
      income += day.income;
      expense += day.expense;
      totals.set(day.date, day.expense);
    }
    return { range, rows, totals, summary: { income, expense, net: income - expense } };
  }, [range]);
  const pendingQ = useQuery(() => listPending(ledgerId), [ledgerId]);
  const worthQ = useQuery(() => netWorth(), []);

  const overview = recentQ.data?.range === range ? recentQ.data : undefined;
  const summary = overview?.summary;
  const budget = budgetQ.data;
  const cats = useMemo(() => colorize(catQ.data ?? []), [catQ.data]);
  const openCategory = (key: string) => {
    const item = cats.find(c => String(c.category_id ?? 'none') === key);
    if (!item) return;
    nav.navigate('Tabs', { screen: 'Stats', params: {
      focus: { id: item.category_id, name: item.name, branch: !!item.has_children, nonce: Date.now(), month, ledgerId },
    } });
  };
  const pending = pendingQ.data ?? [];
  const recent = overview?.rows;
  const onOpenTx = useCallback(
    (tx: TxView) => nav.navigate('TxDetail', { txId: tx.id }),
    [nav],
  );

  const budgetRatio = budget ? (budget.available > 0 ? budget.spent / budget.available : 0) : 0;
  const overBudget = budget ? budget.remaining < 0 : false;

  // 冷启动或切换账本期间不能把尚未读到的数据当成零元。
  if (!summary || !recent) {
    const failed = recentQ.error;
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: p.bg }}>
      {failed ? <Pressable accessibilityRole="button" onPress={recentQ.reload}
        style={{ padding: 16 }}>
        <Text style={{ color: p.primary }}>{tr("账本读取失败，点此重试", "Could not open ledger. Tap to retry.")}</Text>
      </Pressable> : <>
        <ActivityIndicator color={p.primary}/>
        <Text style={{ color: p.textSecondary }}>{tr("正在读取账本…", "Loading ledger…")}</Text>
      </>}
    </View>;
  }

  return (
    <TxActions onCopy={() => setSaved(v => v + 1)} onVisibilityChange={setRowPanel}>
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:30}}
        scrollEventThrottle={64}
        onScroll={({nativeEvent}) => {
          const offscreen = nativeEvent.contentOffset.y > 280;
          if (belowHeader.current === offscreen) return;
          belowHeader.current = offscreen;
          setHeaderOffscreen(offscreen);
        }}>
        <WorldHeader expense={summary.expense} income={summary.income} net={summary.net}
          suspended={addVisible || practice || showLedgerPicker || headerOffscreen || rowPanel || ordering}
          budgetMet={month < currentMonthStr() && !!budget && budget.spent > 0 && !overBudget}
          onLedger={()=>setShowLedgerPicker(true)} onAdd={()=>openAdd()} saved={saved}/>
        <View style={{marginHorizontal:18,marginBottom:14,backgroundColor:p.primarySoft,borderRadius:18,flexDirection:'row',alignItems:'center',paddingHorizontal:12,gap:8}}>
          <Pressable accessibilityRole="button" onPress={()=>nav.navigate('Tabs',{screen:'Explore',params:{target:recent.length?'change':'demo',nonce:Date.now()}})}
            style={{flex:1,minHeight:60,flexDirection:'row',gap:9,alignItems:'center'}}>
            <Icon name="sparkles" color={p.primary} size={19}/>
            <View style={{flex:1,paddingVertical:10}}>
              <Text style={{color:p.primary,fontSize:15,fontWeight:'700'}}>{recent.length?tr('本月哪里花多了？','What changed?'):tr('试试智能问账','Try AskLedger')}</Text>
              <Text style={{color:p.textSecondary,fontSize:12,marginTop:3}}>{recent.length?tr('对比上月，查看原账单','Compare and check entries'):tr('看看午餐为什么多花了','Explore a sample ledger')}</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={()=>setPractice(true)}
            style={{minHeight:40,justifyContent:'center',backgroundColor:p.card,paddingHorizontal:12,borderRadius:18}}>
            <Text style={{color:p.primary,fontWeight:'600'}}>{tr('充值练习','Try a top-up')}</Text>
          </Pressable>
        </View>
        <HomeOrder onOpenChange={setOrdering} cards={{
        shortcuts: shortcuts.data?.length ? <View style={{flexDirection:'row',paddingHorizontal:12,paddingBottom:16}}>
          {shortcuts.data.map(c=>
            <Pressable key={c.id} onPress={()=>openAdd(c)} accessibilityRole="button" accessibilityLabel={tr("记一笔", "Add entry")+tr('', ' ')+displayLabel(c.name)}
              style={({pressed})=>({flex:1,alignItems:'center',gap:5,paddingVertical:4,transform:[{scale:pressed?0.94:1}]})}>
              <IconCircle name={c.icon} size={39} color={c.color}/>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:13,color:p.textSecondary}}>{displayLabel(c.name)}</Text>
            </Pressable>)}
        </View>:null,
        recent: <>
        <View style={{paddingHorizontal:21,marginTop:5,flexDirection:'row',alignItems:'center',gap:12,flexWrap:'wrap'}}>
          <SectionHeader style={{flex:1,minWidth:95}} title={tr("最近账单", "Recent entries")}/>
          <Pressable accessibilityRole="button" onPress={()=>nav.navigate('DayDesk',{sample:!recent.length})}
            style={({pressed})=>({minHeight:44,flexDirection:'row',gap:5,alignItems:'center',opacity:pressed?0.6:1})}>
            <Icon name="ticket-outline" color={p.primary} size={17}/>
            <Text style={{fontSize:14,fontWeight:'700',color:p.primary}}>{tr('另一天','Another day')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={()=>nav.navigate('Tabs',{screen:'Transactions'})}
            style={{minHeight:44,justifyContent:'center',paddingLeft:12}}>
            <Text style={{color:p.primary,fontSize:14}}>{tr('全部  ›','All  ›')}</Text>
          </Pressable>
        </View>
        {recent.length===0 ? (
          <View style={{paddingHorizontal:20,paddingVertical:20}}>
            <Pressable onPress={()=>openAdd()} style={{backgroundColor:p.card,padding:18,borderRadius:18,borderColor:p.border,borderWidth:1,flexDirection:'row',alignItems:'center',gap:14}}>
              <IconCircle name="receipt" size={44} color={p.primary} />
              <View style={{flex:1}}>
                <Text style={{fontSize:16,fontWeight:'600',color:p.text}}>{tr("这个月还没有账单", "No entries this month")}</Text>
                <Text style={{fontSize:13,marginTop:5,color:p.textSecondary}}>{tr("从一顿午饭或一杯咖啡开始", "Start with lunch or a coffee")}</Text>
              </View>
              <Icon name="chevron-forward" size={17} color={p.primary}/>
            </Pressable>
          </View>
        ) : recent.flatMap((tx,j)=>{
          const day=relativeDay(tx.date);
          const heading=!isEnglish() && day.length===2 ? day+'    '+Number(tx.date.slice(5,7))+' 月 '+Number(tx.date.slice(8))+' 日' : day;
          return [
            !j||tx.date!==recent[j-1].date ? (
              <View key={tx.date} style={{flexDirection:'row',alignItems:'baseline',justifyContent:'space-between',gap:8,paddingHorizontal:21,paddingTop:16,paddingBottom:4}}>
                <Text style={{fontWeight:'500',fontSize:13,color:p.textSecondary}}>{heading}</Text>
                <View style={{flexDirection:'row',alignItems:'center',flexShrink:1}}>
                  <Text style={{fontSize:12,color:p.textTertiary}}>{tr("当日支出", "Spent")}  </Text>
                  <View style={{flexShrink:1}}>
                    <MotionAmount style={{fontSize:14,fontWeight:'600',fontVariant:['tabular-nums'],color:p.textSecondary}}
                      value={hideAmount ? '****' : formatMoney(overview?.totals.get(tx.date) ?? 0, {symbol:true})}/>
                  </View>
                </View>
              </View>
            ):<View key={'line'+tx.id} style={{height:StyleSheet.hairlineWidth,backgroundColor:p.divider,marginLeft:73,marginRight:19}}/>,
            <View key={tx.id} style={{paddingHorizontal:4}}>
              <TxRow tx={tx} onPress={onOpenTx} background={p.bg}/>
            </View>,
          ];
        })}
        </>,
        assets: <View style={{paddingHorizontal:spacing.lg,marginTop:16}}>
          <Card onPress={()=>nav.navigate('Assets')}>
            <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
              <IconCircle name="wallet-outline" color={p.primary} size={34}/>
              <Text style={{color:p.text,flex:1,fontSize:15}}>{tr("净资产", "Net worth")}</Text>
              {worthQ.data ? <Money cents={worthQ.data.total} type="plain" symbol size={16}/>
                : <Text style={{color:p.textSecondary}}>—</Text>}
              <Icon name="chevron-forward" size={16} color={p.textTertiary}/>
            </View>
          </Card>
        </View>,
        budget: <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.md }}>
          <Card onPress={() => nav.navigate('Budget')} style={{ padding: spacing.lg }}>
            {budget ? (
              <>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text style={{ ...typography.caption, color: p.textSecondary }}>
                    {overBudget ? tr("本月预算已超支", "Over budget") : tr("本月剩余可花", "Left this month")}
                  </Text>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>
                    {tr("日均可用", "Per day")} {hideAmount ? '****' : `${currencySign()}${(budget.dailyAllowance / 100).toFixed(0)}`}
                  </Text>
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'baseline',
                    gap: 8,
                    marginTop: 6,
                    marginBottom: 10,
                  }}
                >
                  <Money
                    cents={Math.abs(budget.remaining)}
                    type="plain"
                    size={26}
                    style={{ color: overBudget ? p.danger : p.text, fontWeight: '700' }}
                    symbol
                  />
                  <Text style={{ ...typography.caption, color: p.textTertiary }}>
                    {tr("/ 预算", "/ Budget")} {hideAmount ? '****' : `${currencySign()}${(budget.available / 100).toFixed(0)}`}
                  </Text>
                </View>
                <ProgressBar
                  value={budgetRatio}
                  color={overBudget ? p.danger : budgetRatio > 0.8 ? p.warning : p.primary}
                />
              </>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <IconCircle name="pie-chart-outline" color={p.primary} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={{ ...typography.body, color: p.text }}>{tr("还没有设置本月预算", "No budget this month")}</Text>
                  <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }}>
                    {tr("到「预算」页设定后，这里会显示剩余可花与日均额度", "Set a budget to see how much you have left each day.")}
                  </Text>
                </View>
                <Icon name="chevron-forward" size={16} color={p.textTertiary} />
              </View>
            )}
          </Card>
        </View>,
        notices: <>
        {pending.length > 0 ? (
          <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.md }}>
            <Card
              style={{
                padding: spacing.md,
                backgroundColor: p.warningSoft,
                borderColor: p.warningSoft,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="time-outline" size={20} color={p.warning} />
                <Text style={{ ...typography.caption, color: p.text, flex: 1 }}>
                  {tr(`有 ${pending.length} 笔待确认账单，尚未计入余额`,`Pending entries excluded from balances: ${pending.length}`)}
                </Text>
              </View>
            </Card>
          </View>
        ) : null}

        {autoRecurringCount > 0 ? (
          <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.md }}>
            <Card
              style={{
                padding: spacing.md,
                backgroundColor: p.primarySoft,
                borderColor: p.primarySoft,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="repeat" size={20} color={p.primary} />
                <Text style={{ ...typography.caption, color: p.text, flex: 1 }}>
                  {tr(`已自动补记 ${autoRecurringCount} 笔周期账单`,`Recurring entries added: ${autoRecurringCount}`)}
                </Text>
              </View>
            </Card>
          </View>
        ) : null}

        </>,
        links: <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            gap: 8,
            paddingTop: spacing.lg,
          }}
        >
          <Chip icon="repeat" label={tr("周期记账", "Recurring")} onPress={() => nav.navigate('Recurring')} />
          <Chip icon="flag" label={tr("存钱罐", "Savings")} onPress={() => nav.navigate('Goals')} />
          <Chip icon="cloud-download-outline" label={tr("导入导出", "Import & export")} onPress={() => nav.navigate('Data')} />
        </ScrollView>,
        chart: <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.lg }}>
          <SectionHeader title={tr("支出构成", "Spending breakdown")} action={tr("看报表", "Reports")} onAction={() => nav.navigate('Tabs', { screen: 'Stats' })} />
          <Card style={{ marginTop: spacing.sm, padding: spacing.lg }}>
            {cats.length === 0 ? (
              <EmptyState icon="pie-chart-outline" title={tr("本月还没有支出", "No spending this month")} />
            ) : (
              <View style={{ alignItems: 'center' }}>
                <DonutChart
                  size={168}
                  thickness={22}
                  onSelect={openCategory}
                  slices={cats.map(c => ({
                    key: String(c.category_id ?? 'none'),
                    value: c.amount,
                    color: c.color,
                  }))}
                  center={
                    <>
                      <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr("支出", "Expenses")}</Text>
                      <Money
                        cents={summary.expense}
                        type="plain"
                        size={18}
                        style={{ fontWeight: '700' }}
                      />
                    </>
                  }
                />
                <View style={{ width: '100%', marginTop: spacing.lg }}>
                  <RankBar onPress={openCategory}
                    items={cats.slice(0, 6).map(c => ({
                      key: String(c.category_id ?? 'none'),
                      name: c.name,
                      amount: c.amount,
                      ratio: c.ratio,
                      color: c.color,
                    }))}
                  />
                </View>
              </View>
            )}
          </Card>
        </View>,
        }}/>
      </ScrollView>
      <Sheet visible={showLedgerPicker} title={tr("切换账本", "Switch ledger")} onClose={()=>setShowLedgerPicker(false)}>
        <View style={{padding:14}}>
          {ledgers.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => {
                setLedgerId(l.id);
                setShowLedgerPicker(false);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 10,
                paddingHorizontal: 10,
                borderRadius: radius.md,
                backgroundColor: l.id === ledgerId ? p.primarySoft : 'transparent',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <IconCircle name={l.icon} color={l.color} size={30} iconSize={16} />
              <Text style={{ ...typography.body, color: p.text, flex: 1 }}>{displayLabel(l.name)}</Text>
              {l.id === ledgerId ? <Icon name="checkmark" size={18} color={p.primary} /> : null}
            </Pressable>
          ))}
          <Pressable
            onPress={() => {
              setShowLedgerPicker(false);
              nav.navigate('LedgerManage');
            }}
            style={{ paddingVertical: 10, alignItems: 'center' }}
          >
            <Text style={{ ...typography.caption, color: p.primary }}>{tr("管理账本", "Manage ledgers")}</Text>
          </Pressable>
        </View>
      </Sheet>
      {practice&&<TopUpTour close={()=>setPractice(false)} draft={entry=>{
        setPractice(false); setPreset(entry);setAddVisible(true);
      }}/>}
      <AddTransactionSheet
        visible={addVisible}
        onClose={() => setAddVisible(false)}
        preset={preset}
        onSaved={()=>setSaved(v=>v+1)}
      />
    </View>
    </TxActions>
  );
}
