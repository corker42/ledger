// 交易详情：查看、编辑、删除、确认入账、复制为新记录
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography } from '../theme/tokens';
import { Button, Card, Divider, Icon, IconCircle, Money } from '../components/ui';
import { AttachmentStrip } from '../components/Attachments';
import { SettlementCard } from '../components/SettlementCard';
import { confirmDeleteTx } from '../components/TxActions';
import { txTags } from '../components/txActionsModel';
import AddTransactionSheet from '../components/AddTransactionSheet';
import {
  confirmPending,
  getTransaction,
  updateTransaction,
} from '../repo/transactions';
import { cnDateWithWeek, formatMoney } from '../utils/format';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type R = RouteProp<RootStackParamList, 'TxDetail'>;

export default function TxDetailScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const route = useRoute<R>();
  const { refresh } = useApp();
  const { txId } = route.params;

  const [editing, setEditing] = useState(false);

  const txQ = useQuery(() => getTransaction(txId), [txId]);
  const tx = txQ.data;

  if (!tx) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ ...typography.body, color: p.textTertiary }}>
          {txQ.loading ? '正在读取账单…' : txQ.error ? '读取账单失败' : '记录不存在或已删除'}
        </Text>
        {!txQ.loading && <Button title="返回" variant="ghost" onPress={() => nav.goBack()} />}
      </View>
    );
  }

  const tags = txTags(tx.tags);

  const isTransfer = tx.type === 'transfer';
  const color = isTransfer ? p.transfer : tx.category_color ?? p.textTertiary;
  const icon = isTransfer ? 'swap-horizontal' : tx.category_icon ?? 'help-circle';

  const remove = () => {
    confirmDeleteTx(tx, () => {
      refresh();
      nav.goBack();
    });
  };

  const confirm = async () => {
    await confirmPending([tx.id]);
    refresh();
  };

  const toggleStatus = async () => {
    try {
      await updateTransaction(tx.id, { status: 'pending' });
      refresh();
    } catch (err) {
      Alert.alert('无法标记为待确认', err instanceof Error ? err.message : '请稍后重试');
    }
  };

  const openLinked = (id: number) => {
    const state = nav.getState();
    const previous = state.routes[state.index - 1];
    if (previous?.name === 'TxDetail' && previous.params && 'txId' in previous.params && previous.params.txId === id) {
      nav.goBack();
    } else {
      nav.push('TxDetail', { txId: id });
    }
  };

  const lines: { label: string; value: string }[] = [
    { label: '日期', value: tx.date.slice(0, 4) + '年' + cnDateWithWeek(tx.date) + (tx.time ? ` ${tx.time}` : '') },
    { label: '账本', value: tx.ledger_name ?? '-' },
    {
      label: isTransfer ? '转出账户' : '账户',
      value: tx.account_name ?? '未指定',
    },
  ];
  if (tx.place) lines.push({label:'地点',value:tx.place});
  if (isTransfer) lines.push({ label: '转入账户', value: tx.to_account_name ?? '未指定' });
  if (tx.category_name) {
    const path = [tx.root_category_id !== tx.parent_category_id && tx.parent_category_id ? tx.root_category_name : null, tx.parent_category_name, tx.category_name];
    lines.push({ label: '分类', value: path.filter(Boolean).join(' › ') });
  }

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
        <Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={() => nav.goBack()} style={{ width: 72, height: 44, justifyContent: 'center' }}>
          <Icon name="chevron-back" size={24} color={p.text} />
        </Pressable>
        <Text style={{ ...typography.heading, color: p.text }}>详情</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="编辑账单" onPress={() => setEditing(true)}
          style={{ width: 72, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
          <Icon name="create-outline" size={20} color={p.primary} />
          <Text style={{ ...typography.bodyStrong, color: p.primary }}>编辑</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
        <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
          <IconCircle name={icon} color={color} size={56} iconSize={26} />
          <Text style={{ ...typography.body, color: p.textSecondary, marginTop: 10 }}>
            {isTransfer
              ? `${tx.account_name ?? '未指定'} → ${tx.to_account_name ?? '未指定'}`
              : tx.category_name ?? '未分类'}
          </Text>
          <Money
            cents={tx.amount}
            type={tx.type}
            showSign
            size={34}
            style={{ marginTop: 6, fontWeight: '700' }}
            symbol
          />
          {tx.status === 'pending' ? (
            <View
              style={{
                marginTop: 10,
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: radius.pill,
                backgroundColor: p.warningSoft,
              }}
            >
              <Text style={{ ...typography.caption, color: p.warning }}>
                待确认 · 尚未计入余额
              </Text>
            </View>
          ) : null}
          {tx.note ? (
            <Text style={{ ...typography.body, color: p.text, marginTop: 12 }}>{tx.note}</Text>
          ) : null}
          {tags.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {tags.map((t) => (
                <View
                  key={t}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: radius.pill,
                    backgroundColor: p.cardAlt,
                  }}
                >
                  <Text style={{ ...typography.micro, color: p.textSecondary }}>#{t}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>

        {/* 附件照片 */}
        <AttachmentStrip raw={tx.attachments} />

        {!isTransfer && tx.status === 'done' && (
          <SettlementCard key={tx.id + tx.type} tx={tx} onOpen={openLinked} onCenter={() => nav.navigate('Claims')} />
        )}

        <Card padded={false}>
          {lines.map((l, i) => (
            <View key={l.label}>
              {i > 0 ? <Divider style={{ marginLeft: spacing.lg }} /> : null}
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingHorizontal: spacing.lg,
                  paddingVertical: 14,
                }}
              >
                  <Text style={{ ...typography.body, color: p.textSecondary, marginRight: 14 }}>{l.label}</Text>
                  <Text selectable style={{ ...typography.body, color: p.text, flexShrink: 1, textAlign: 'right' }}>{l.value}</Text>
              </View>
            </View>
          ))}
        </Card>

        {tx.status === 'pending' ? (
          <Button title="确认入账" icon="checkmark-circle" onPress={confirm} />
        ) : (
          <Button
            title="标记为待确认"
            variant="soft"
            icon="time-outline"
            onPress={toggleStatus}
          />
        )}
        <Button title="删除" variant="soft" danger icon="trash-outline" onPress={remove} />
      </ScrollView>

      <AddTransactionSheet
        visible={editing}
        onClose={() => setEditing(false)}
        edit={tx}
      />
    </View>
  );
}

export { formatMoney };
