import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
// 账户详情：余额、待确认、流水、余额调节
import React, { useCallback, useMemo } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography, r as scaleRadius } from '../theme/tokens';
import { Button, Card, EmptyState, Icon, IconCircle, Money } from '../components/ui';
import { PageFooter, TxRow } from '../components/TxRow';
import { TxActions } from '../components/TxActions';
import { useTxPages } from '../components/useTxPages';
import { accountTransactions, getAccount } from '../repo/accounts';
import { formatMoney } from '../utils/format';
import { BalanceTrend, EventHistory, ReconcileSheet } from '../components/PortfolioBalance';
import type { RootStackParamList } from '../navigation/types';
import type { TxView } from '../db/types';
import { useState } from 'react';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type R = RouteProp<RootStackParamList, 'AccountDetail'>;

export default function AccountDetailScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const route = useRoute<R>();
  const { hideAmount } = useApp();
  const { accountId } = route.params;

  const [reconOpen, setReconOpen] = useState(false);


  const accQ = useQuery(() => getAccount(accountId), [accountId]);
  const filter = useMemo(() => ({ accountId }), [accountId]);
  const page = useTxPages(filter);
  const acc = accQ.data;
  const txs = page.items;

  const openTx = useCallback((t: TxView) => nav.push('TxDetail', { txId: t.id }), [nav]);

  const balanceCard = (
    <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
      <IconCircle name={acc?.icon ?? 'wallet'} color={acc?.color ?? p.primary} size={56} iconSize={26} />
      <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 10 }}>{tr("当前余额", "Current balance")}</Text>
      <Money
        cents={acc?.balance ?? 0}
        type="plain"
        size={32}
        style={{ marginTop: 4, fontWeight: '700', color: (acc?.balance ?? 0) < 0 ? p.expense : p.text }}
        symbol
      />
      {acc && acc.pending !== 0 ? (
        <Text style={{ ...typography.caption, color: p.warning, marginTop: 8 }}>
          {tr("待确认净变动", "Pending")} {hideAmount?'••••':formatMoney(-acc.pending,{sign:true})} {currencyLabel("元", "CNY")}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: spacing.lg }}>
        <Button
          title={tr("核对余额", "Reconcile")}
          disabled={!acc}
          variant="soft"
          icon="sync-outline"
          onPress={() => {
            if (hideAmount) return Alert.alert(tr("请先在首页显示金额，再核对余额。", "Show amounts on Home before reconciling."));
            setReconOpen(true);
          }}
          style={{ paddingHorizontal: 18, height: 40 }}
        />
      </View>
    </Card>
  );

  // 流水卡片被拆成「表头 + 若干行」交给 FlatList 虚拟化，
  // 所以每行自己带卡片底色与边框，首行/末行补圆角，拼起来与整张卡片一致。
  const cardR = scaleRadius(p, radius.lg);
  const hair = StyleSheet.hairlineWidth;

  const renderRow = useCallback(
    ({ item, index }: ListRenderItemInfo<TxView>) => {
      const isFirst = index === 0;
      const isLast = index === txs.length - 1;
      return (
        <View
          style={{
            backgroundColor: p.card,
            borderColor: p.border,
            borderLeftWidth: hair,
            borderRightWidth: hair,
            borderTopWidth: isFirst ? hair : 0,
            borderBottomWidth: isLast ? hair : 0,
            borderTopLeftRadius: isFirst ? cardR : 0,
            borderTopRightRadius: isFirst ? cardR : 0,
            borderBottomLeftRadius: isLast ? cardR : 0,
            borderBottomRightRadius: isLast ? cardR : 0,
            overflow: 'hidden',
          }}
        >
          {index > 0 ? <View style={{ height: 1, backgroundColor: p.divider, marginLeft: 68 }} /> : null}
          <TxRow tx={item} showDate onPress={openTx} />
        </View>
      );
    },
    [txs.length, p, cardR, hair, openTx],
  );

  const listHeader = useMemo(
    () => (
      <View style={{ gap: spacing.md }}>
        {balanceCard}
        <EventHistory id={accountId}/>
        <BalanceTrend accountId={accountId}/>
        <View
          style={{
            backgroundColor: p.card,
            borderColor: p.border,
            borderWidth: hair,
            borderBottomWidth: 0,
            borderTopLeftRadius: cardR,
            borderTopRightRadius: cardR,
            overflow: 'hidden',
          }}
        >
          <View style={{ padding: spacing.lg, paddingBottom: spacing.sm }}>
            <Text style={{ ...typography.heading, color: p.text }}>{tr("流水", "Entries")}</Text>
          </View>
        </View>
      </View>
    ),
    // balanceCard 依赖 acc / p，p 变化时整体重建即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [acc, accountId, hideAmount, p, cardR, hair],
  );

  return (
    <TxActions>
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
        <Text style={{ ...typography.heading, color: p.text }}>{displayLabel(acc?.name ?? tr("账户", "Account"))}</Text>
        <View style={{ width: 34 }} />
      </View>

      {txs.length === 0 && !page.loading && !page.error ? (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}>
          {balanceCard}
        <EventHistory id={accountId}/>
        <BalanceTrend accountId={accountId}/>
          <Card padded={false}>
            <View style={{ padding: spacing.lg, paddingBottom: spacing.sm }}>
              <Text style={{ ...typography.heading, color: p.text }}>{tr("流水", "Entries")}</Text>
            </View>
            <EmptyState icon="receipt-outline" title={tr("这个账户还没有流水", "No entries for this account")} />
          </Card>
        </ScrollView>
      ) : (
        <FlatList
          data={txs}
          keyExtractor={(t) => String(t.id)}
          renderItem={renderRow}
          ListHeaderComponent={listHeader}
          ListFooterComponent={<PageFooter page={page} />}
          onEndReached={page.loadMore}
          onEndReachedThreshold={0.6}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews
        />
      )}

      {reconOpen && acc && <ReconcileSheet account={acc} close={()=>setReconOpen(false)}/>}
    </View>
    </TxActions>
  );
}

export { radius, accountTransactions };
