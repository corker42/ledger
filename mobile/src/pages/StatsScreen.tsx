import { t as tr, label as displayLabel } from '../i18n';
import { monthAbbr } from '../utils/monthAbbr';
// 报表：分类构成、趋势、标签统计、下钻
import React, { useMemo, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { colorize } from '../utils/categoryColors';
import { listCategories } from '../repo/categories';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { useMotion } from '../hooks/useMotion';
import { radius, spacing, typography } from '../theme/tokens';
import {
  Card,
  EmptyState,
  Icon,
  IconCircle,
  Money,
  SectionHeader,
  Segmented,
} from '../components/ui';
import { BarChart, DonutChart, RankBar } from '../components/charts';
import {topUpSummary} from '../repo/topups';
import { TxActions } from '../components/TxActions';
import { MotionAmount } from '../components/MotionAmount';
import { TxRow } from '../components/TxRow';
import {
  categoryDrilldown,
  categoryStats,
  dailyStats,
  listTransactions,
  periodSummary,
  tagStats,
} from '../repo/transactions';
import {
  cnMonth,
  currentMonthStr,
  eachDate,
  formatMoney,
  formatMoneyCompact,
  monthEnd,
  monthStart,
  pad2,
  shiftMonth,
  todayStr,
  addDaysStr,
} from '../utils/format';
import type { RootStackParamList, TabParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Period = 'month' | 'prev' | 'year' | 'd30';
type Kind = 'expense' | 'income';
const PAGE_SIZE = 50;
type Branch = { id: number; name: string };
type Selection = { id: number | null; pages: number; subtree?: boolean };

function TrendRows({ stamp, kind, motion, onClose }: { motion: boolean; stamp: string; kind: Kind; onClose: () => void }) {
  const { ledgerId, palette: p } = useApp();
  const nav = useNavigation<Nav>();
  const [limit, setLimit] = useState(4);
  const isMonth = stamp.length === 7;
  const { data, error, reload } = useQuery(() => listTransactions({
    ledgerId, type: kind, status: 'done', limit: limit + 1,
    startDate: isMonth ? monthStart(stamp) : stamp,
    endDate: isMonth ? monthEnd(stamp) : stamp,
  }), [stamp, ledgerId, kind, limit]);
  const progress = React.useRef(new Animated.Value(motion ? 0 : 1)).current;
  const [height, setHeight] = useState(0);
  const [closing, setClosing] = useState(false);
  React.useEffect(() => {
    if (!motion || !height) {
      if (closing) onClose();
      if (!motion) progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: closing ? 0 : 1, duration: closing ? 140 : 205,
      easing: Easing.out(Easing.cubic), useNativeDriver: false, isInteraction: false,
    });
    animation.start(({ finished }) => { if (finished && closing) onClose(); });
    return () => animation.stop();
  }, [motion, height, closing, progress, onClose]);
  return (
    <Animated.View style={[{ marginHorizontal: -spacing.lg }, motion ? { overflow: 'hidden', opacity: progress,
      height: progress.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) } : undefined]}>
      <View onLayout={e => setHeight(e.nativeEvent.layout.height)} style={motion ? { position: 'absolute', left: 0, right: 0, top: 0 } : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: p.divider, marginTop: 8, marginHorizontal: spacing.lg }}>
          <Text style={{ ...typography.caption, color: p.textSecondary, flex: 1 }}>
            {isMonth ? tr("当月", "Monthly") : tr("当日", "Daily")}{tr('', ' ')}{kind === 'expense' ? tr("支出", "Expenses") : tr("收入", "Income")}{tr('明细','')}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => setClosing(true)}
            style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
            <Text style={{ ...typography.caption, color: p.primary }}>{tr("收起", "Hide")}</Text>
          </Pressable>
        </View>
        {error ? (
          <Pressable onPress={reload} style={{ padding: spacing.lg }}>
            <Text style={{ color: p.primary }}>{tr("读取失败，点此重试", "Could not load. Tap to retry.")}</Text>
          </Pressable>
        ) : !data?.length ? (
          <Text style={{ ...typography.caption, color: p.textSecondary, paddingHorizontal: spacing.lg }}>{data ? tr("没有已入账记录", "No confirmed entries") : tr("正在读取明细…", "Loading entries…")}</Text>
        ) : data.slice(0, limit).map(tx => (
          <TxRow key={tx.id} tx={tx} showDate={isMonth} onPress={t => nav.navigate('TxDetail', { txId: t.id })} />
        ))}
        {data && data.length > limit && !error && (
          <Pressable accessibilityRole="button" onPress={() => setLimit(limit + 20)} style={{ alignItems: 'center', padding: 12 }}>
            <Text style={{ color: p.primary }}>{tr("更多流水", "More entries")}</Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

function DetailPage({ query }: { query: Parameters<typeof categoryDrilldown>[0] }) {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { data, error, reload } = useQuery(() => categoryDrilldown(query),
    [query.start, query.end, query.ledgerId, query.type, query.categoryId, query.depth, query.parentId, query.offset]);
  if (error) return <Pressable onPress={reload} style={{ padding: spacing.lg }}>
    <Text style={{ color: p.primary }}>{tr("明细读取失败，点此重试", "Could not load entries. Tap to retry.")}</Text>
  </Pressable>;
  if (!data) return <Text style={{ color: p.textSecondary, padding: spacing.lg }}>{tr("正在读取明细…", "Loading entries…")}</Text>;
  return <>{data.map(tx => (
    <View key={tx.id}>
      <View style={{ height: 1, backgroundColor: p.divider, marginLeft: 68 }} />
      <TxRow tx={tx} showDate onPress={t => nav.navigate('TxDetail', { txId: t.id })} />
    </View>
  ))}</>;
}

export default function StatsScreen() {
  const { month, ledgerId } = useApp();
  const { params } = useRoute<RouteProp<TabParamList, 'Stats'>>();
  const jump = params?.focus;
  const seen = React.useRef<number | undefined>(undefined);
  const target = jump?.month === month && jump.ledgerId === ledgerId && jump.nonce !== seen.current ? jump : undefined;
  React.useEffect(() => { seen.current = jump?.nonce; }, [jump]);
  return <Report key={`${ledgerId}:${month}:${jump?.nonce ?? 0}`} initial={target}/>;
}

function RechargeReport({ledgerId,start,end}:{ledgerId:number;start:string;end:string}) {
  const {palette:p,hideAmount}=useApp();
  const nav=useNavigation<Nav>();
  const [limit,setLimit]=useState(0);
  const summary=useQuery(()=>topUpSummary(ledgerId,start,end),[ledgerId,start,end]);
  const list=useQuery(()=>listTransactions({ledgerId,onlyTopUps:true,status:'done',startDate:start,endDate:end,limit}),
    [ledgerId,start,end,limit],limit>0);
  if (summary.error) return <Pressable onPress={summary.reload}><Text style={{color:p.warning}}>
    {tr('充值汇总读取失败，点此重试','Could not load top-ups. Tap to retry.')}</Text></Pressable>;
  const sums=summary.data;
  if(!sums?.count)return null;
  const money=(v:number)=>hideAmount?'••••':formatMoney(v,{symbol:true});
  return <Card style={{gap:10}}>
    <SectionHeader title={tr('充值优惠','Top-up savings')+' · '+sums.count}
      action={limit?tr('收起','Collapse'):tr('查看明细','Details')} onAction={()=>setLimit(limit?0:5)}/>
    <Text style={{fontSize:24,fontWeight:'700',color:p.primary}}>{money(sums.saved)}</Text>
    <Text style={{color:p.textSecondary}}>{tr('到账 ','Credit ')+money(sums.credited)+tr('   −   实付 ','   −   Paid ')+money(sums.paid)}</Text>
    <Text style={{...typography.caption,color:p.textSecondary}}>{tr('充值不计入收支，用卡消费才占预算。','Only purchases count towards spending and budgets.')}</Text>
    {limit>0&&(list.error?<Pressable onPress={list.reload}><Text style={{color:p.danger}}>{tr('重试','Retry')}</Text></Pressable>:<>
      {list.data?.map(row=><TxRow key={row.id} tx={row} showDate onPress={r=>nav.navigate('TxDetail',{txId:r.id})}/>)}
      {sums.count>limit&&<Pressable onPress={()=>setLimit(limit+10)} style={{paddingVertical:9}}>
        <Text style={{color:p.primary}}>{tr('更多充值','Show more')}</Text></Pressable>}
    </>)}
  </Card>;
}

function Report({ initial }: { initial?: NonNullable<TabParamList['Stats']>['focus'] }) {
  const p = usePalette();
  const motion = useMotion();
  const { width } = useWindowDimensions();
  const { month, ledgerId, hideAmount, version } = useApp();
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const chartY = React.useRef(0);
  const focusChart = () => scroll.current?.scrollTo({ y: Math.max(0, chartY.current - spacing.sm), animated: motion });

  const [kind, setKind] = useState<Kind>('expense');
  const [period, setPeriod] = useState<Period>('month');
  const [base, setBase] = useState<1 | 2>(1);
  const jumpPending = React.useRef(!!initial);
  const [path, setPath] = useState<Branch[]>(initial?.branch && initial.id != null ? [{ id: initial.id, name: initial.name }] : []);
  const [selection, setDrill] = useState<Selection | null>(initial && !initial.branch ? { id: initial.id, pages: 1 } : null);
  const branchQ = useQuery(async () => ({ version, rows: await listCategories() }), []);
  React.useEffect(() => {
    if (branchQ.data?.version !== version || !path.length) return;
    const next: Branch[] = [];
    for (const item of path) {
      const c = branchQ.data.rows.find(n => n.id === item.id);
      if (!c || (next.length && c.parent_id !== next[next.length - 1].id) ||
          (!next.length && ((base === 1) !== (c.parent_id == null)))) break;
      next.push({ id: c.id, name: c.name });
    }
    if (next.length !== path.length) setDrill(null);
    if (next.length !== path.length || next.some((c, i) => c.name !== path[i].name)) setPath(next);
  }, [branchQ.data, path, base, version]);
  const depth = (base + path.length) as 1 | 2 | 3;
  const parent = path[path.length - 1];
  const parentId = parent?.id;
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [selectedBar, setSelectedBar] = useState<string | null>(null);
  const closeTrend = React.useCallback(() => setSelectedBar(null), []);

  const range = useMemo(() => {
    if (period === 'month') return { start: monthStart(month), end: monthEnd(month) };
    if (period === 'prev') {
      const m = shiftMonth(month, -1);
      return { start: monthStart(m), end: monthEnd(m) };
    }
    if (period === 'd30') return { start: addDaysStr(todayStr(), -29), end: todayStr() };
    const y = month.slice(0, 4);
    return { start: `${y}-01-01`, end: `${y}-12-31` };
  }, [period, month]);

  const rangeWithLedger = useMemo(() => ({ ...range, ledgerId }), [range, ledgerId]);

  const rootKey = [kind, period, range.start, range.end, ledgerId].join(':');
  const ringKey = [rootKey, base, depth, parentId].join(':');
  const reportQ = useQuery(async () => {
    const [summary, days, categories, tags] = await Promise.all([
      periodSummary(rangeWithLedger), dailyStats(rangeWithLedger),
      categoryStats({ ...rangeWithLedger, type: kind, depth: 1 }),
      tagStats({ ...rangeWithLedger, type: kind }),
    ]);
    return { key: rootKey, summary, days, categories, tags };
  }, [rootKey]);
  const detailRing = !!parent || base === 2;
  const childQ = useQuery(async () => ({
    key: ringKey, rows: await categoryStats({ ...rangeWithLedger, type: kind, depth, parentId }),
  }), [ringKey], detailRing);

  // 分组和总计只使用当前收支类型及日期范围的同一批结果。
  const report = reportQ.data?.key === rootKey ? reportQ.data : undefined;
  const current = !detailRing ? report?.categories : childQ.data?.key === ringKey ? childQ.data.rows : undefined;
  const cats = useMemo(() => colorize(current ?? [], parentId), [current, parentId]);
  const count = report?.categories.reduce((n, c) => n + c.count, 0);
  const subtotal = cats.reduce((n, c) => n + c.amount, 0);
  const subcount = cats.reduce((n, c) => n + c.count, 0);
  const drill = selection && (selection.subtree && parent && subcount > 0
    ? { name: parent.name, category_id: parent.id, amount: subtotal, count: subcount }
    : cats.find(c => c.category_id === selection.id));
  const detailDepth = selection?.subtree ? (depth === 3 ? 2 : 1) : depth;
  const detailParentId = selection?.subtree ? path[path.length - 2]?.id : parentId;
  const shownPages = drill && selection ? Math.min(selection.pages, Math.ceil(drill.count / PAGE_SIZE)) : 0;
  const chooseCategory = (key: string) => {
    const entry = cats.find(c => c.key === key);
    if (!entry) return;
    setDirection('in');
    if (entry.has_children && depth < 3 && entry.category_id != null) {
      setPath([...path, { id: entry.category_id, name: entry.name }]);
      setDrill(null);
    } else {
      setDrill({ id: entry.category_id, pages: 1 });
    }
    focusChart();
  };
  const goTo = (level: number) => {
    setDirection(level < path.length || base === 2 ? 'out' : 'in');
    setDrill(null);
    setPath(path.slice(0, level));
    focusChart();
  };
  const goBack = () => {
    if (!drill && !parent) {
      if (!selectedBar) return false;
      closeTrend();
      return true;
    }
    goTo(drill ? path.length : path.length - 1);
    return true;
  };
  const total = report?.summary[kind];

  /* 趋势数据 */
  const trend = useMemo(() => {
    const rows = report?.days ?? [];
    if (period === 'year') {
      // 按月聚合
      const map = new Map<string, number>();
      for (const r of rows) {
        const m = r.date.slice(0, 7);
        map.set(m, (map.get(m) ?? 0) + (kind === 'expense' ? r.expense : r.income));
      }
      const y = month.slice(0, 4);
      return Array.from({ length: 12 }, (_, i) => {
        const key = `${y}-${pad2(i + 1)}`;
        return { key, label: monthAbbr(i+1), value: map.get(key) ?? 0 };
      });
    }
    // 按日
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.date, kind === 'expense' ? r.expense : r.income);
    const days = eachDate(range.start, range.end);
    return days.map((d) => ({
      key: d,
      label: d.slice(8, 10),
      value: map.get(d) ?? 0,
    }));
  }, [report, period, kind, range, month]);

  const dayCount = useMemo(() => eachDate(range.start, range.end).length, [range]);
  const avgPerDay = total != null && dayCount > 0 ? Math.round(total / dayCount) : 0;
  const maxBar = trend.reduce((m, b) => (b.value > m.value ? b : m), { key: '', label: '', value: 0 });
  const selectedBarValue = trend.find((b) => b.key === selectedBar)?.value ?? null;

  const chartW = width - spacing.lg * 2 - spacing.lg * 2;

  const periodLabel =
    period === 'month' ? cnMonth(month) : period === 'prev' ? cnMonth(shiftMonth(month, -1)) : period === 'd30' ? tr("近 30 天", "Last 30 days") : tr(`${month.slice(0, 4)} 年`, month.slice(0,4));

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: 10 }}>
        <Segmented<Kind>
          value={kind}
          onChange={(v) => {
            setKind(v);
            setDrill(null);
            setPath([]);
            setSelectedBar(null);
          }}
          options={[
            { value: 'expense', label: tr("支出", "Expenses") },
            { value: 'income', label: tr("收入", "Income") },
          ]}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              { v: 'month', l: monthAbbr(Number(month.slice(5))) },
              { v: 'prev', l: monthAbbr(Number(shiftMonth(month,-1).slice(5))) },
              { v: 'd30', l: tr("近30天", "30 days") },
              { v: 'year', l: month.slice(0,4)+tr("年", "") },
            ] as const
          ).map((o) => (
            <Pressable
              key={o.v}
              onPress={() => {
                setPeriod(o.v);
                setDrill(null);
                setPath([]);
                setSelectedBar(null);
              }}
              style={{
                flex: 1,
                paddingVertical: 11,
                borderRadius: radius.pill,
                backgroundColor: period === o.v ? p.primarySoft : 'transparent',
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  ...typography.caption,
                  color: period === o.v ? p.primary : p.textSecondary,
                  fontWeight: period === o.v ? '600' : '400',
                }}
              >
                {o.l}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <TxActions onBack={goBack}>
      {reportQ.error ? (
        <Pressable accessibilityRole="button" onPress={reportQ.reload}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ ...typography.body, color: p.primary }}>{tr("报表读取失败，点此重试", "Could not load report. Tap to retry.")}</Text>
        </Pressable>
      ) : !report ? (
        <View accessibilityLiveRegion="polite" style={{ padding: 24, gap: 12 }}>
          <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("正在整理", "Loading ")}{periodLabel}{tr("的账单…", "…")}</Text>
          <View style={{ width: '65%', height: 40, backgroundColor: p.skeleton, borderRadius: 8 }} />
          <View style={{ height: 96, backgroundColor: p.skeleton, borderRadius: radius.lg }} />
          <View style={{ height: 188, backgroundColor: p.skeleton, borderRadius: radius.lg }} />
        </View>
      ) : (
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 110, gap: spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        {/* 概览数字 */}
        <Card>
          <Text style={{ ...typography.caption, color: p.textTertiary }}>
            {periodLabel} · {kind === 'expense' ? tr("支出", "Expenses") : tr("收入", "Income")}
          </Text>
          <MotionAmount value={hideAmount ? '****' : formatMoney(report.summary[kind], { symbol: true })}
            style={{ color:p.text, fontSize:32, marginTop:4, fontWeight:'700', fontVariant:['tabular-nums'] }} />
          <View style={{ flexDirection:'row', flexWrap:'wrap', rowGap:12, marginTop:spacing.md }}>
            {([
              [tr("日均", "Daily avg."), avgPerDay],
              [kind === 'expense' ? tr("支出笔数", "Expenses") : tr("收入笔数", "Payments in"), String(count)],
              [period === 'year' ? tr("最高月", "Peak month") : tr("最高日", "Peak day"), maxBar.value],
              [tr("收支结余", "Net"), report.summary.net],
            ] as const).map(([label, value]) => (
              <View key={label} style={{ width: '50%', paddingRight: 8 }}>
                <Text style={{ ...typography.micro, color:p.textSecondary }}>{label}</Text>
                <MotionAmount value={typeof value === 'string' ? value : hideAmount ? '****' : formatMoney(value)}
                  style={{ ...typography.bodyStrong, color:p.text, fontSize:16, marginTop:2, fontVariant:['tabular-nums'] }} />
              </View>
            ))}
          </View>
        </Card>

        {ledgerId!=null&&<RechargeReport key={ledgerId+range.start+range.end} ledgerId={ledgerId} start={range.start} end={range.end}/>}
        {/* 趋势 */}
        <Card>
          <SectionHeader
            title={period === 'year' ? tr("月度趋势", "Monthly trend") : tr("每日趋势", "Daily trend")}
            onAction={closeTrend}
            action={selectedBarValue != null ? `${selectedBar} · ${hideAmount ? '****' : formatMoney(selectedBarValue)}` : undefined}
          />
          <View style={{ marginTop: spacing.md }}>
            {trend.every((t) => t.value === 0) ? (
              <EmptyState icon="bar-chart-outline" title={tr("这段时间没有记录", "No entries in this period")} />
            ) : (
              <BarChart
                data={trend}
                color={kind === 'expense' ? p.expense : p.income}
                height={170}
                selectedKey={selectedBar}
                onSelect={k => {
                  setSelectedBar(cur => cur === k ? null : k);
                  setPath([]);
                  setDrill(null);
                }}
                labelEvery={period === 'year' ? 1 : 5}
              />
            )}
          </View>
          {selectedBar && <TrendRows motion={motion} key={rootKey + selectedBar} stamp={selectedBar} kind={kind} onClose={closeTrend} />}
        </Card>

        {/* 分类构成 */}
        <View onLayout={event => {
          chartY.current = event.nativeEvent.layout.y;
          if (jumpPending.current && current) {
            jumpPending.current = false;
            requestAnimationFrame(focusChart);
          }
        }}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...typography.heading, color: p.text, flexShrink: 1 }}>
                {parent ? (depth === 3 ? tr("三级构成", "Third level") : tr("二级构成", "Subcategories")) : tr("分类构成", "Categories")}
              </Text>
              {parent || drill ? (
                <Pressable accessibilityRole="button" onPress={goBack}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 }}>
                  <Icon name="chevron-back" size={16} color={p.primary} />
                  <Text style={{ ...typography.caption, color: p.primary }}>{tr("返回上一级", "Go back")}</Text>
                </Pressable>
              ) : (
                <Pressable accessibilityRole="button" accessibilityHint={tr("切换一级或二级分类汇总", "Switch category level")}
                  onPress={() => { setBase(base === 1 ? 2 : 1); goTo(0); }}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12,
                    minHeight: 40, borderRadius: radius.pill, backgroundColor: p.cardAlt,
                  }}>
                  <Icon name="layers-outline" size={15} color={p.textSecondary} />
                  <Text style={{ ...typography.caption, color: p.textSecondary }}>
                    {base === 1 ? tr("一级分类", "Main") : tr("二级分类", "Sub")}
                  </Text>
                  <Icon name="swap-horizontal" size={14} color={p.textSecondary} />
                </Pressable>
              )}
            </View>
            {(parent || drill) && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Pressable accessibilityRole="button" onPress={() => goTo(0)}
                  style={{ justifyContent: 'center', minHeight: 40 }}>
                  <Text style={{ ...typography.caption, color: p.primary }}>{tr("全部分类", "All categories")}</Text>
                </Pressable>
                {path.map((item, i) => (
                  <React.Fragment key={item.id}>
                    <Icon name="chevron-forward" size={13} color={p.textTertiary} />
                    <Pressable accessibilityRole="button" onPress={() => goTo(i + 1)}
                      style={{ flexShrink: 1, minHeight: 40, justifyContent: 'center' }}>
                      <Text numberOfLines={1} style={{ ...typography.caption, color: p.primary }}>{displayLabel(item.name)}</Text>
                    </Pressable>
                  </React.Fragment>
                ))}
                {drill && !selection?.subtree && (
                  <>
                    <Icon name="chevron-forward" size={13} color={p.textTertiary} />
                    <Text numberOfLines={1} style={{ ...typography.caption, flexShrink: 1, color: p.text }}>{displayLabel(drill.name)}</Text>
                  </>
                )}
              </View>
            )}
            {detailRing && childQ.error ? (
              <Pressable onPress={childQ.reload} style={{ paddingVertical: spacing.lg }}>
                <Text style={{ color: p.primary }}>{tr("分类读取失败，点此重试", "Could not load categories. Tap to retry.")}</Text>
              </Pressable>
            ) : !current ? (
              <View style={{ minHeight: 320, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: p.textSecondary }}>{tr("正在汇总分类…", "Grouping entries…")}</Text>
              </View>
            ) : cats.length === 0 ? (
              <EmptyState icon="pie-chart-outline" title={tr("这段时间没有记录", "No entries in this period")} />
            ) : (
              <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
                <DonutChart
                  size={Math.min(216, chartW)}
                  thickness={30}
                  transitionKey={ringKey}
                  direction={direction}
                  selectedKey={drill && !selection?.subtree ? String(drill.category_id ?? 'none') : null}
                  onSelect={chooseCategory}
                  onBack={parent || drill ? goBack : undefined}
                  slices={cats.map(c => ({ key: c.key, value: c.amount, color: c.color }))}
                  center={
                    <>
                      <Text numberOfLines={1} style={{ ...typography.caption, color: p.textSecondary, maxWidth: 104 }}>
                        {displayLabel(drill?.name ?? parent?.name ?? tr("合计", "Total"))}
                      </Text>
                      <MotionAmount value={hideAmount ? '****' : formatMoney(drill?.amount ?? subtotal)}
                        style={{
                          fontSize: 21, color: p.text, fontWeight: '700', maxWidth: Math.min(120, chartW - 88),
                          fontVariant: ['tabular-nums'], marginVertical: 2,
                        }} />
                      <Text style={{ ...typography.micro, color: parent || drill ? p.primary : p.textSecondary }}>
                        {parent || drill ? tr("轻触返回", "Go back") : tr(`${subcount} 笔`,`${subcount} ${subcount===1?'entry':'entries'}`)}
                      </Text>
                    </>
                  }
                />
                {!drill && (
                  <>
                    {parent ? (
                      <Pressable accessibilityRole="button"
                        onPress={() => { setDrill({ id: parent.id, pages: 1, subtree: true }); focusChart(); }}
                        style={{ minHeight: 44, justifyContent: 'center' }}>
                        <Text style={{ ...typography.caption, color: p.primary }}>{tr("查看全部", "View all")} {subcount} {tr("笔明细  ›", "entries  ›")}</Text>
                      </Pressable>
                    ) : (
                      <Text style={{ ...typography.micro, color: p.textSecondary, marginVertical: spacing.md }}>
                        {tr("轻触圆环或下方分类，查看构成与明细", "Tap the chart or a category to see the entries.")}
                      </Text>
                    )}
                    <View style={{ width: '100%' }}>
                      <RankBar items={cats} onPress={chooseCategory} />
                    </View>
                  </>
                )}
              </View>
            )}
          </Card>
        </View>

        {/* 明细替代冗长排行，避免点中扇区后还要滚过所有分类。 */}
        {drill && selection ? (
          <Card padded={false}>
            <View style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              paddingHorizontal: spacing.lg, paddingTop: spacing.sm,
            }}>
              <Text numberOfLines={1} style={{ ...typography.heading, color: p.text, flex: 1 }}>
                {displayLabel(drill.name)} · {drill.count} {tr("笔", "entries")}
              </Text>
              <Pressable accessibilityRole="button" onPress={goBack}
                style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ ...typography.caption, color: p.primary }}>{tr("收起", "Hide")}</Text>
              </Pressable>
            </View>
            {Array.from({ length: shownPages }, (_, page) => (
              <DetailPage
                key={[ringKey, detailDepth, drill.category_id, page].join(':')}
                query={{
                  ...rangeWithLedger, categoryId: drill.category_id, type: kind, depth: detailDepth,
                  parentId: detailParentId, limit: PAGE_SIZE, offset: page * PAGE_SIZE,
                }}
              />
            ))}
            {shownPages * PAGE_SIZE < drill.count && (
              <Pressable accessibilityRole="button" onPress={() => setDrill({ ...selection, pages: shownPages + 1 })}
                style={{ padding: spacing.lg, alignItems: 'center' }}>
                <Text style={{ color: p.primary }}>{tr("再看", "Show")} {Math.min(PAGE_SIZE, drill.count - shownPages * PAGE_SIZE)} {tr("笔", "entries")}</Text>
              </Pressable>
            )}
          </Card>
        ) : null}

        {/* 标签 */}
        <Card>
          <SectionHeader title={tr("标签统计", "Tags")} />
          <View style={{ marginTop: spacing.md, gap: 10 }}>
            {report.tags.length === 0 ? (
              <Text style={{ ...typography.caption, color: p.textTertiary }}>
                {tr("还没有打标签的记录。记账时加上「报销」「出差」这类标签，可以跨分类统计。", "Add tags like “business trip” to compare entries across categories.")}
              </Text>
            ) : (
              report.tags.map((t) => (
                <View
                  key={t.tag}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                >
                  <IconCircle name="pricetag" color={p.primary} size={30} iconSize={14} />
                  <Text style={{ ...typography.body, color: p.text, flex: 1 }}>#{t.tag}</Text>
                  <Text style={{ ...typography.caption, color: p.textTertiary }}>{t.count} {tr("笔", "entries")}</Text>
                  <Money cents={t.amount} type="plain" size={15} />
                </View>
              ))
            )}
          </View>
        </Card>
      </ScrollView>
      )}
      </TxActions>
    </View>
  );
}

export { formatMoneyCompact, currentMonthStr };
