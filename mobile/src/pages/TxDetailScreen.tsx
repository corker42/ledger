import { t as tr, label as displayLabel } from '../i18n';
import { sampleText } from '../utils/sampleText';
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
import {bookCurrency} from '../i18n';
import {readFx} from '../utils/exchange';
import {FxSummary} from '../components/ExchangeSheet';
import { ReceiptLines } from '../components/TopUp';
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
  const { refresh, setMonth, ledgerId, setLedgerId, hideAmount } = useApp();
  const { txId } = route.params;

  const [spending,setSpending]=useState(false);
  const [editing, setEditing] = useState(false);

  const txQ = useQuery(() => getTransaction(txId), [txId]);
  const tx = txQ.data;
  const fx=tx&&readFx(tx.fx_json,tx.amount,bookCurrency());

  if (!tx) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ ...typography.body, color: p.textTertiary }}>
          {txQ.loading ? tr("正在读取账单…", "Loading entry…") : txQ.error ? tr("读取账单失败", "Could not load entry") : tr("记录不存在或已删除", "Entry unavailable or deleted")}
        </Text>
        {!txQ.loading && <Button title={tr("返回", "Back")} variant="ghost" onPress={() => nav.goBack()} />}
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
      Alert.alert(tr("无法标记为待确认", "Could not mark as pending"), err instanceof Error ? err.message : tr("请稍后重试", "Try again later"));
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
    { label: tr("日期", "Date"), value: tx.date.slice(0, 4) + tr("年", " ") + cnDateWithWeek(tx.date) + (tx.time ? ` ${tx.time}` : '') },
    { label: tr("账本", "Ledger"), value: displayLabel(tx.ledger_name ?? '-') },
    {
      label: isTransfer ? tr("转出账户", "From") : tr("账户", "Account"),
      value: displayLabel(tx.account_name ?? tr("未指定", "Not set")),
    },
  ];
  if (tx.place) lines.push({label:tr("地点", "Place"),value:sampleText(tx, tx.place)});
  if (isTransfer) lines.push({ label: tr("转入账户", "To"), value: displayLabel(tx.to_account_name ?? tr("未指定", "Not set")) });
  if (tx.category_name) {
    const path = [tx.root_category_id !== tx.parent_category_id && tx.parent_category_id ? tx.root_category_name : null, tx.parent_category_name, tx.category_name];
    lines.push({ label: tr("分类", "Category"), value: path.filter(Boolean).map(s => displayLabel(s!)).join(' › ') });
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
        <Pressable accessibilityRole="button" accessibilityLabel={tr("返回", "Back")} onPress={() => nav.goBack()} style={{ width: 72, height: 44, justifyContent: 'center' }}>
          <Icon name="chevron-back" size={24} color={p.text} />
        </Pressable>
        <Text style={{ ...typography.heading, color: p.text }}>{tr("详情", "Details")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("编辑账单", "Edit entry")} onPress={() => setEditing(true)}
          style={{ width: 72, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
          <Icon name="create-outline" size={20} color={p.primary} />
          <Text style={{ ...typography.bodyStrong, color: p.primary }}>{tr("编辑", "Edit")}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
        <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
          <IconCircle name={icon} color={color} size={56} iconSize={26} />
          <Text style={{ ...typography.body, color: p.textSecondary, marginTop: 10 }}>
            {isTransfer
              ? `${displayLabel(tx.account_name ?? tr("未指定", "Not set"))} → ${displayLabel(tx.to_account_name ?? tr("未指定", "Not set"))}`
              : displayLabel(tx.category_name ?? tr("未分类", "Uncategorized"))}
          </Text>
          {tx.credited!=null?<View style={{alignSelf:'stretch',marginTop:12}}><ReceiptLines paid={tx.amount} credited={tx.credited}/></View>:<Money
            cents={tx.amount}
            type={tx.type}
            showSign
            size={34}
            style={{ marginTop: 6, fontWeight: '700' }}
            symbol
          />}
          {fx&&<View style={{marginTop:10}}><FxSummary fx={fx} hidden={hideAmount}/></View>}
          {tx.fx_json&&!fx&&<Text style={{color:p.warning}}>{tr('原币信息需要核对','Review currency information')}</Text>}
          {tx.status==='done' && (tx.credited!=null||tx.type==='expense')&&
            <Button variant="ghost" icon="sparkles-outline"
              title={tx.credited!=null?tr('问这笔充值','Ask about this top-up'):tr('问这笔消费','Ask about this purchase')}
              onPress={async()=>{
                try {
                  if (tx.ledger_id!==ledgerId) await setLedgerId(tx.ledger_id);
                  setMonth(tx.date.slice(0,7));
                  nav.navigate('Tabs',{screen:'Explore',params:{target:tx.credited!=null?'topup':'entry',id:tx.id,ledgerId:tx.ledger_id,nonce:Date.now()}});
                } catch {Alert.alert(tr('账本已变化，请重新打开。','Reopen this ledger.'));}
              }}/>}
          {tx.status==='done'&&tx.type==='expense'&&tx.ledger_id===ledgerId&&!hideAmount&&
            <Button variant="soft" icon="ticket-outline" title={tr('从这笔拼一趟','Make a trip from this entry')}
              onPress={()=>nav.navigate('DayDesk',{ledgerId:tx.ledger_id,anchor:tx.id,date:tx.date})}/>}
          {tx.status==='done'&&tx.credited!=null&&tx.to_account_id!=null&&
            <Button title={tr('用这张卡记消费','Pay with this card')} variant="soft" icon="card-outline" onPress={()=>setSpending(true)}/>}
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
                {tr("待确认 · 尚未计入余额", "Pending · excluded from balance")}
              </Text>
            </View>
          ) : null}
          {tx.note ? (
            <Text style={{ ...typography.body, color: p.text, marginTop: 12 }}>{sampleText(tx, tx.note)}</Text>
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
                  <Text style={{ ...typography.micro, color: p.textSecondary }}>#{sampleText(tx,t)}</Text>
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
          <Button title={tr("确认入账", "Confirm entry")} icon="checkmark-circle" onPress={confirm} />
        ) : (
          <Button
            title={tr("标记为待确认", "Mark as pending")}
            variant="soft"
            icon="time-outline"
            onPress={toggleStatus}
          />
        )}
        <Button title={tr("删除", "Delete")} variant="soft" danger icon="trash-outline" onPress={remove} />
      </ScrollView>

      {spending&&<AddTransactionSheet visible onClose={()=>setSpending(false)}
        preset={{type:'expense',account_id:tx.to_account_id,ledger_id:tx.ledger_id}}
        onSaved={()=>Alert.alert(tr('消费已保存','Purchase saved'))}/>}
      <AddTransactionSheet
        visible={editing}
        onClose={() => setEditing(false)}
        edit={tx}
      />
    </View>
  );
}

export { formatMoney };
