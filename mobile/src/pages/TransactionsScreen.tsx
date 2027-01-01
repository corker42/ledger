import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
import { CategoryPathPicker } from '../components/CategoryPathPicker';
import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AddTransactionSheet from '../components/AddTransactionSheet';
import { CalendarGrid, MonthHeader } from '../components/Calendar';
import { TxActions } from '../components/TxActions';
import { TxDayList } from '../components/TxRow';
import { useTxPages } from '../components/useTxPages';
import { Button, Chip, EmptyState, Icon, Input, Segmented, Sheet } from '../components/ui';
import type { TxFilter, TxStatus, TxType, TxView } from '../db/types';
import { useQuery } from '../hooks/useQuery';
import type { RootStackParamList } from '../navigation/types';
import { listAccounts } from '../repo/accounts';
import { listCategories } from '../repo/categories';
import { useApp, usePalette } from '../store/AppContext';
import { radius, spacing, typography } from '../theme/tokens';
import { currentMonthStr, formatMoney, monthEnd, monthStart, shiftMonth, yuanToCents } from '../utils/format';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ViewMode = 'list' | 'calendar';
interface Filters {
  type: TxType | 'all' | 'topup';
  status: TxStatus | 'all';
  categoryId: number | null;
  accountId: number | null;
  minAmount: string;
  maxAmount: string;
  allMonths: boolean;
}

const defaults: Filters = {
  type: 'all', status: 'all', categoryId: null, accountId: null,
  minAmount: '', maxAmount: '', allMonths: false,
};

export default function TransactionsScreen() {
  const nav = useNavigation<Nav>();
  const { month, setMonth, ledgerId, hideAmount, palette: p } = useApp();
  const [view, setView] = useState<ViewMode>('list');
  const [day, setDay] = useState<string | null>(null);
  const [addVisible, setAddVisible] = useState(false);
  const [search, setSearch] = useState<'month' | 'all' | null>(null);
  const [keyword, setKeyword] = useState('');
  const [filters, setFilters] = useState(defaults);
  const [filterOpen, setFilterOpen] = useState(false);
  const query = useDeferredValue(keyword.trim());
  const calendar = view === 'calendar';
  const selected = calendar && day?.startsWith(month + '-') ? day : null;
  const allMonths = !calendar && (search ? search === 'all' : filters.allMonths);
  const pending = filters.status === 'pending';
  const filter: TxFilter = useMemo(() => ({
    ledgerId, keyword: query,
    type: filters.type === 'topup' ? 'transfer' : filters.type,
    onlyTopUps: filters.type === 'topup', excludeTopUps: filters.type === 'transfer',
    status: filters.status, accountId: filters.accountId, categoryId: filters.categoryId,
    minAmount: filters.minAmount ? yuanToCents(filters.minAmount) : undefined,
    maxAmount: filters.maxAmount ? yuanToCents(filters.maxAmount) : undefined,
    startDate: allMonths ? undefined : monthStart(month),
    endDate: allMonths ? undefined : monthEnd(month),
  }), [ledgerId, query, filters, allMonths, month]);
  const rowFilter = useMemo(() => {
    if (!calendar) return filter;
    return selected ? { ...filter, startDate: selected, endDate: selected } : null;
  }, [calendar, selected, filter]);
  const page = useTxPages(rowFilter, filter);
  const totals = useMemo(() => {
    if (!page.days) return null;
    const amount = { expense: 0, income: 0, count: 0, pending: 0 };
    const byDate: Record<string, { expense: number; income: number }> = {};
    for (const row of page.days) {
      byDate[row.date] = row;
      if (selected && selected !== row.date) continue;
      amount.expense += row.expense;
      amount.income += row.income;
      amount.count += row.count;
      amount.pending += row.pending;
    }
    return { ...amount, byDate };
  }, [page.days, selected]);

  const activeCount = (Object.keys(defaults) as (keyof Filters)[]).filter(k =>
    filters[k] !== defaults[k] && (k !== 'allMonths' || (!calendar && !search)),
  ).length;
  const isFiltered = activeCount > 0 || !!query;
  const openTx = useCallback((tx: TxView) => nav.navigate('TxDetail', { txId: tx.id }), [nav]);
  const changeMonth = (next: string) => { setDay(null); setMonth(next); };
  const cancelSearch = () => { setSearch(null); setKeyword(''); Keyboard.dismiss(); };
  const clearFilters = () => { setFilters(defaults); cancelSearch(); };
  const money = (value: number) => hideAmount ? '****' : formatMoney(value);
  const openFilters = () => { Keyboard.dismiss(); setFilterOpen(true); };
  const summary = [
    [pending ? tr("待付", "Payable") : tr("支出", "Expenses"), totals ? money(totals.expense) : '—'],
    [pending ? tr("待收", "Due in") : tr("收入", "Income"), totals ? money(totals.income) : '—'],
    [tr("笔数", "Entries"), totals ? String(totals.count) : '—'],
  ];

  const calendarHeader = calendar ? (
    <View style={{ backgroundColor: p.card, marginHorizontal: spacing.md, marginBottom: spacing.sm,
      borderRadius: radius.lg, padding: spacing.md }}>
      <CalendarGrid month={month} selected={selected} amounts={totals?.byDate} showAmounts={!hideAmount}
        onSelect={date => setDay(selected === date ? null : date)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 42 }}>
        <Text style={{ ...typography.caption, color: p.textSecondary }}>
          {selected ?? tr("点日期查看当天账单", "Tap a date to view entries")}
        </Text>
        {selected && <Pressable onPress={() => setDay(null)} style={{ padding: 10 }}>
          <Text style={{ ...typography.caption, color: p.primary }}>{tr("看整月", "Full month")}</Text>
        </Pressable>}
      </View>
    </View>
  ) : undefined;
  const empty = calendar && !selected ? undefined : (
    <EmptyState icon="receipt-outline"
      title={isFiltered ? tr("没有符合条件的记录", "No matches") : selected ? tr("这一天没有记录", "No entries that day") : allMonths ? tr("还没有账单", "No entries yet") : tr("本月还没有记录", "No entries this month")}
      action={isFiltered ? tr("清除筛选与搜索", "Clear filters and search") : tr("记一笔", "Add entry")}
      onAction={isFiltered ? clearFilters : () => setAddVisible(true)} />
  );
  const button = (icon: string, label: string, onPress: () => void, count = 0) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, justifyContent: 'center', alignItems: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={22} color={count ? p.primary : p.text} />
      {count > 0 && <Text style={{ position: 'absolute', top: 0, right: 0, borderRadius: 8, minWidth: 16, textAlign: 'center',
        backgroundColor: p.primary, color: p.onPrimary, fontSize: 11, fontWeight: '600' }}>{count}</Text>}
    </Pressable>
  );

  return (
    <TxActions onBack={() => {
      if (search) cancelSearch();
      else if (selected) setDay(null);
      else return false;
      return true;
    }}>
      <View style={{ flex: 1, backgroundColor: p.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 12, paddingTop: spacing.sm }}>
          {search ? (
            <>
              <TextInput value={keyword} onChangeText={setKeyword}
                accessibilityLabel={tr("搜索账单", "Search entries")} placeholder={tr("搜索地点、备注、分类或标签", "Place, note, category or tag")}
                placeholderTextColor={p.textTertiary} autoFocus returnKeyType="search" onSubmitEditing={Keyboard.dismiss}
                style={{ flex: 1, height: 44, borderRadius: radius.md, backgroundColor: p.card,
                  paddingHorizontal: 12, color: p.text, ...typography.body }} />
              {button('close-circle', tr("结束搜索", "Close search"), cancelSearch)}
            </>
          ) : (
            <>
              <View style={{ flex: 1, marginRight: 6 }}>
                <Segmented<ViewMode> value={view} onChange={next => { setDay(null); setView(next); }}
                  options={[{ value: 'list', label: tr("列表", "List") }, { value: 'calendar', label: tr("日历", "Calendar") }]} />
              </View>
              {button('add-circle-outline', tr("记一笔", "Add entry"), () => setAddVisible(true))}
              {button('search-outline', tr("搜索全部月份", "Search all months"), () => { setView('list'); setDay(null); setSearch('all'); })}
            </>
          )}
          {button('options-outline', tr("筛选账单", "Filter entries"), openFilters, activeCount)}
        </View>

        {search ? (
          <View style={{ flexDirection: 'row', gap: 10, padding: spacing.md }}>
            <Chip label={tr("全部月份", "All months")} active={allMonths} onPress={() => setSearch('all')} />
            <Chip label={tr(month.replace('-', ' 年 ') + ' 月', month)} active={!allMonths} onPress={() => setSearch('month')} />
          </View>
        ) : allMonths ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            minHeight: 54, paddingHorizontal: spacing.lg }}>
            <Text style={{ ...typography.heading, color: p.text }}>{tr("全部月份", "All months")}</Text>
            <Chip label={tr("按月查看", "By month")} onPress={() => setFilters({ ...filters, allMonths: false })} />
          </View>
        ) : (
          <MonthHeader month={month} onPrev={() => changeMonth(shiftMonth(month, -1))}
            onNext={() => changeMonth(shiftMonth(month, 1))} onToday={() => changeMonth(currentMonthStr())} />
        )}

        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: spacing.md, marginBottom: spacing.sm }}>
          {summary.map(([label, value], i) => (
            <View key={label} style={{ flex: i === 2 ? 0.54 : 1, backgroundColor: p.card,
              borderRadius: radius.md, padding: 12 }}>
              <Text style={{ ...typography.micro, color: p.textSecondary }}>{label}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...typography.bodyStrong, color: p.text,
                fontVariant: ['tabular-nums'], fontSize: 17, marginTop: 3 }}>{value}</Text>
            </View>
          ))}
        </View>
        {pending || !!totals?.pending ? (
          <Text style={{ color: p.textSecondary, ...typography.caption, marginLeft: spacing.lg, marginVertical: 4 }}>
            {pending ? tr("待确认的金额未计入余额", "Pending amounts are excluded from balances.") : tr("含 ", "Includes ") + totals?.pending + tr(" 笔待确认，未计入收支", " pending, excluded from totals")}
          </Text>
        ) : null}
        <TxDayList page={page} onPress={openTx} totals={totals?.byDate ?? {}} showYear={allMonths}
          calendar={calendarHeader} empty={empty} />

        {filterOpen && <FilterSheet initial={filters} showTime={!search && !calendar}
          onClose={() => setFilterOpen(false)} onApply={next => { setFilters(next); setFilterOpen(false); }} />}
        <AddTransactionSheet visible={addVisible} onClose={() => setAddVisible(false)}
          preset={{ date: selected ?? (!allMonths && month !== currentMonthStr() ? monthStart(month) : undefined) }} />
      </View>
    </TxActions>
  );
}

function FilterSheet({ initial, showTime, onApply, onClose }: {
  initial: Filters; showTime: boolean; onApply: (filters: Filters) => void; onClose: () => void;
}) {
  const p = usePalette();
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const patch = (change: Partial<Filters>) => { setError(''); setDraft(d => ({ ...d, ...change })); };
  const cats = useQuery(() => listCategories(), []);
  const accounts = useQuery(() => listAccounts(true), []);
  const apply = () => {
    const min = draft.minAmount.trim(), max = draft.maxAmount.trim();
    if ([min, max].some(v => v && !/^(?:\d{1,11}(?:\.\d{0,2})?|\.\d{1,2})$/.test(v))) {
      setError(tr("请输入有效金额，最多两位小数。", "Enter an amount with up to two decimal places."));
      return;
    }
    if (max && yuanToCents(min) > yuanToCents(max)) {
      setError(tr("最小金额不能高于最大金额。", "Minimum cannot exceed maximum."));
      return;
    }
    onApply({ ...draft, minAmount: min, maxAmount: max });
  };
  const label = { ...typography.caption, color: p.textSecondary };
  return (
    <Sheet visible onClose={onClose} title={tr("筛选", "Filters")}
      right={<Pressable onPress={() => patch(defaults)} hitSlop={8}>
        <Text style={{ ...typography.body, color: p.primary }}>{tr("重置", "Reset")}</Text>
      </Pressable>}>
      <View style={{ padding: spacing.lg, gap: 12 }}>
        <Text style={label}>{tr("类型", "Type")}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([['all',tr("全部", "All")],['expense',tr("支出", "Expenses")],['income',tr("收入", "Income")],['transfer',tr("转账", "Transfer")],['topup',tr("充值", "Top-up")]] as const).map(([type, name]) =>
            <Chip key={type} label={name} active={draft.type === type}
              onPress={() => patch({ type, categoryId: type === draft.type ? draft.categoryId : null })} />)}
        </View>
        <Text style={label}>{tr("状态", "Status")}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([['all',tr("全部", "All")],['done',tr("已入账", "Confirmed")],['pending',tr("待确认", "Pending")]] as const).map(([status, name]) =>
            <Chip key={status} label={name} active={draft.status === status} onPress={() => patch({ status })} />)}
        </View>
        {draft.type !== 'transfer' && draft.type !== 'topup' && <>
          <Text style={label}>{tr("分类", "Category")}</Text>
          <CategoryPathPicker categories={(cats.data ?? []).filter(c => draft.type === 'all' || c.type === draft.type)}
            value={draft.categoryId} resetLabel={tr("全部分类", "All categories")} onChange={categoryId => patch({ categoryId })} />
        </>}
        <Text style={label}>{tr("账户", "Account")}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8 }}>
          <Chip label={tr("全部账户", "All accounts")} active={!draft.accountId} onPress={() => patch({ accountId: null })} />
          {accounts.data?.map(a => <Chip key={a.id} label={displayLabel(a.name)} icon={a.icon} active={draft.accountId === a.id}
            onPress={() => patch({ accountId: draft.accountId === a.id ? null : a.id })} />)}
        </ScrollView>
        <Text style={label}>{currencyLabel("金额范围（元）", "Range (CNY)")}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Input value={draft.minAmount} onChangeText={minAmount => patch({ minAmount })}
            placeholder={tr("最小金额", "Minimum")} keyboardType="decimal-pad" style={{ flex: 1 }} />
          <Text style={label}>{tr("至", "to")}</Text>
          <Input value={draft.maxAmount} onChangeText={maxAmount => patch({ maxAmount })}
            placeholder={tr("最大金额", "Maximum")} keyboardType="decimal-pad" style={{ flex: 1 }} />
        </View>
        {showTime && <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label={tr("当前月份", "This month")} active={!draft.allMonths} onPress={() => patch({ allMonths: false })} />
          <Chip label={tr("全部月份", "All months")} active={draft.allMonths} onPress={() => patch({ allMonths: true })} />
        </View>}
        {!!error && <Text style={{ ...label, color: p.danger }}>{error}</Text>}
        <Button title={tr("完成", "Done")} onPress={apply} />
      </View>
    </Sheet>
  );
}

export { formatMoney };
