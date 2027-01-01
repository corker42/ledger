import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
// 资产：净资产、账户列表、转账、余额调节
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
  SectionHeader,
} from '../components/ui';
import AddTransactionSheet from '../components/AddTransactionSheet';
import {
  createAccount,
  deleteAccount,
  listAccounts,
  netWorth,
  updateAccount,
} from '../repo/accounts';
import { formatMoney } from '../utils/format';
import { decimalInput, numberUnits } from '../repo/portfolio';
import { BalanceTrend, ReconcileSheet } from '../components/PortfolioBalance';
import { Sheet } from '../components/ui';
import type { RootStackParamList } from '../navigation/types';
import type { AccountType } from '../db/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const ACCOUNT_TYPES: { value: AccountType; label: string; icon: string; color: string }[] = [
  { value: 'cash', get label() { return tr("现金", "Cash"); }, icon: 'cash', color: '#12B76A' },
  { value: 'alipay', get label() { return tr("支付宝", "Alipay"); }, icon: 'wallet', color: '#1677FF' },
  { value: 'wechat', get label() { return tr("微信", "WeChat"); }, icon: 'chatbubble-ellipses', color: '#07C160' },
  { value: 'bank', get label() { return tr("银行卡", "Bank card"); }, icon: 'card', color: '#7A5AF8' },
  { value: 'credit', get label() { return tr("信用卡", "Credit card"); }, icon: 'card-outline', color: '#F04438' },
  { value: 'investment', get label() { return tr("投资", "Investments"); }, icon: 'trending-up', color: '#F79009' },
  { value: 'other', get label() { return tr("其他", "Other"); }, icon: 'ellipsis-horizontal-circle', color: '#8B95A5' },
];

export default function AssetsScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { refresh, hideAmount } = useApp();

  const [addTx, setAddTx] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [initial, setInitial] = useState('');
  const [includeNetworth, setIncludeNetworth] = useState(true);

  const [hidden,setHidden] = useState(false);
  const [negative,setNegative] = useState(false);
  const saving = React.useRef(false);
  const [reconId, setReconId] = useState<number | null>(null);


  const accQ = useQuery(() => listAccounts(true), []);
  const worthQ = useQuery(() => netWorth(), []);

  const accounts = accQ.data ?? [];
  const worth = worthQ.data;
  const reconAccount = accounts.find(a=>a.id===reconId);
  const openReconcile = (id: number) => {
    if (hideAmount) return Alert.alert(tr("请先在首页显示金额，再进行余额核对。", "Show amounts on Home before reconciling."));
    setReconId(id);
  };

  const openCreate = () => {
    setEditId(null);
    setHidden(false);
    setNegative(false);
    setName('');
    setType('bank');
    setInitial('');
    setIncludeNetworth(true);
    setEditOpen(true);
  };

  const openEdit = (id: number) => {
    const a = accounts.find((x) => x.id === id);
    if (!a) return;
    if (hideAmount) return Alert.alert(tr("请先在首页显示金额，再编辑账户。", "Show amounts on Home before editing."));
    setEditId(id);
    setHidden(!!a.is_hidden);
    setNegative(a.initial_balance<0);
    setName(a.name);
    setType(a.type);
    setInitial(decimalInput(Math.abs(a.initial_balance)));
    setIncludeNetworth(a.include_networth === 1);
    setEditOpen(true);
  };

  const save = async () => {
    if (!name.trim()) {
      Alert.alert(tr("请输入账户名称", "Enter an account name"));
      return;
    }
    if (saving.current) return;
    saving.current = true;
    try {
      const t = ACCOUNT_TYPES.find(x => x.value === type);
      if (!t) throw Error(tr("请选择账户类型。", "Choose an account type."));
      const data = {
        name: name.trim(), type, icon:t.icon, color:t.color,
        initial_balance: (negative ? -1 : 1) * numberUnits(initial || '0'),
      };
      if (editId == null) await createAccount({...data,include_networth:includeNetworth});
      else await updateAccount(editId,{...data,include_networth:includeNetworth?1:0,is_hidden:hidden?1:0});
      setEditOpen(false);
      refresh();
    } catch (e) {
      const reason = e instanceof Error ? e.message : '';
      Alert.alert(reason.includes('holding_account') ? tr("有持仓的投资账户不能更改类型。", "An account with holdings must stay an investment account.") :
        /^[\u4e00-\u9fff]/.test(reason) ? reason : tr("保存失败，请检查账户设置。", "Could not save. Check the account settings."));
    } finally { saving.current=false; }
  };

  const remove = (id: number) => {
    Alert.alert(tr("删除账户", "Delete account"), tr("账户及核对记录将删除，原流水保留并变为「未指定」。确定删除？", "Delete this account and its reconciliations? Existing entries will no longer have an assigned account."), [
      { text: tr("取消", "Cancel"), style: 'cancel' },
      {
        text: tr("删除", "Delete"),
        style: 'destructive',
        onPress: async () => {
          try { await deleteAccount(id); }
          catch { Alert.alert(tr("暂时无法删除，请检查是否关联持仓或计划。", "Check for linked holdings or plans before deleting.")); return; }
          setEditOpen(false);
          refresh();
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
        }}
      >
        <Pressable accessibilityLabel={tr("返回", "Back")} onPress={() => nav.goBack()} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="chevron-back" size={24} color={p.text} />
          <Text style={{ ...typography.title, color: p.text }}>{tr("资产", "Assets")}</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip icon="swap-horizontal" label={tr("转账", "Transfer")} onPress={() => setAddTx(true)} />
          <Chip icon="add" label={tr("账户", "Account")} onPress={openCreate} active />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 110, gap: spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        <Card style={{ padding: spacing.xl }}>
          <Text style={{ ...typography.caption, color: p.textTertiary }}>{tr("净资产", "Net worth")}</Text>
          <Money
            cents={worth?.total ?? 0}
            type="plain"
            size={34}
            style={{ marginTop: 4, fontWeight: '700' }}
            symbol
          />
          <View style={{ flexDirection: 'row', gap: 24, marginTop: spacing.lg }}>
            <View style={{ flex: 1 }}>
              <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr("总资产", "Total assets")}</Text>
              <Money cents={worth?.assets ?? 0} type="plain" size={17} style={{ marginTop: 3 }} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr("总负债", "Liabilities")}</Text>
              <Money
                cents={worth?.debts ?? 0}
                type="plain"
                size={17}
                style={{ marginTop: 3, color: p.expense }}
              />
            </View>
          </View>
        </Card>

        <Card onPress={()=>nav.navigate('Portfolio')}>
          <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
            <IconCircle name="trending-up" size={40} color={p.primary}/>
            <View style={{flex:1,gap:4}}>
              <Text style={{...typography.bodyStrong,color:p.text}}>{tr("股票与基金", "Stocks & funds")}</Text>
              <Text style={{...typography.caption,color:p.textSecondary}}>{tr("登记持仓、更新市值、查看盈亏", "Track holdings, values and returns")}</Text>
            </View>
            <Icon name="chevron-forward" color={p.textTertiary} size={18}/>
          </View>
        </Card>
        <BalanceTrend/>
        <View>
          <SectionHeader title={tr("账户", "Account")} action={tr("新增", "Add")} onAction={openCreate} />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            {accounts.length === 0 ? (
              <EmptyState icon="wallet-outline" title={tr("还没有账户", "No accounts yet")} action={tr("新增账户", "Add account")} onAction={openCreate} />
            ) : (
              accounts.map((a, i) => (
                <View key={a.id}>
                  {i > 0 ? (
                    <View style={{ height: 1, backgroundColor: p.divider, marginLeft: 60 }} />
                  ) : null}
                  <Pressable
                    onPress={() => nav.navigate('AccountDetail', { accountId: a.id })}
                    onLongPress={() => openEdit(a.id)}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      padding: spacing.lg,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <IconCircle name={a.icon} color={a.color} size={40} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ ...typography.body, color: p.text }}>{displayLabel(a.name)}</Text>
                        {a.is_hidden ? (
                          <Icon name="eye-off-outline" size={13} color={p.textTertiary} />
                        ) : null}
                        {!a.include_networth ? (
                          <Text style={{ ...typography.micro, color: p.textTertiary }}>
                            {tr("不计净资产", "Excluded")}
                          </Text>
                        ) : null}
                      </View>
                      {a.pending !== 0 ? (
                        <Text style={{ ...typography.micro, color: p.warning, marginTop: 2 }}>
                          {tr("待确认净变动", "Pending")} {hideAmount?'****':formatMoney(-a.pending,{sign:true})} {currencyLabel("元", "CNY")}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Money
                        cents={a.balance}
                        type="plain"
                        size={16}
                        style={{ color: a.balance < 0 ? p.expense : p.text }}
                      />
                    </View>
                    <Icon name="chevron-forward" size={16} color={p.textTertiary} />
                  </Pressable>
                </View>
              ))
            )}
          </Card>
          {accounts.length > 0 ? (
            <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 8 }}>
              {tr("长按账户可编辑或隐藏，点进账户可核对余额", "Hold to edit or hide an account. Tap to reconcile.")}
            </Text>
          ) : null}
        </View>

        {/* 余额调节快捷入口 */}
        {accounts.length > 0 ? (
          <Card>
            <SectionHeader title={tr("核对余额", "Reconcile")} />
            <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 6 }}>
              {tr("调整差额只影响账户余额，不计日常收支。可在账户详情撤销最近一次核对。", "Only the balance changes. You can undo the latest adjustment in account details.")}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md }}>
              {accounts.map((a) => (
                <Chip
                  key={a.id}
                  label={displayLabel(a.name)}
                  icon={a.icon}
                  onPress={() => openReconcile(a.id)}
                />
              ))}
            </View>
          </Card>
        ) : null}
      </ScrollView>

      <AddTransactionSheet
        visible={addTx}
        onClose={() => setAddTx(false)}
        preset={{ type: 'transfer' }}
        onSaved={refresh}
      />

      {/* 账户编辑 */}
      <Sheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        title={editId == null ? tr("新增账户", "Add account") : tr("编辑账户", "Edit account")}
      >
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("类型", "Type")}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {ACCOUNT_TYPES.map((t) => (
                <Chip
                  key={t.value}
                  label={t.label}
                  icon={t.icon}
                  active={type === t.value}
                  onPress={() => setType(t.value)}
                />
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("名称", "Name")}</Text>
            <Input value={name} onChangeText={setName} placeholder={tr("例如：招商银行储蓄卡", "e.g. Checking")} />
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>
              {currencyLabel("初始余额（元）", "Starting balance (CNY)")}
            </Text>
            <View style={{flexDirection:'row',gap:8}}>
              <Chip label={tr("正余额", "Positive")} active={!negative} onPress={()=>setNegative(false)}/>
              <Chip label={tr("负余额 · 欠款", "Negative · Debt")} active={negative} onPress={()=>setNegative(true)}/>
            </View>
            <Input
              value={initial}
              onChangeText={setInitial}
              placeholder="0"
              keyboardType="decimal-pad"
            />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ ...typography.body, color: p.text }}>{tr("计入净资产", "Include in net worth")}</Text>
            <Chip
              label={includeNetworth ? tr("是", "Yes") : tr("否", "No")}
              active={includeNetworth}
              onPress={() => setIncludeNetworth((v) => !v)}
            />
          </View>
          {editId!=null && <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
            <Text style={{...typography.body,color:p.text}}>{tr("记账时隐藏此账户", "Hide when adding entries")}</Text>
            <Chip label={hidden?tr("是", "Yes"):tr("否", "No")} active={hidden} onPress={()=>setHidden(!hidden)}/>
          </View>}
          <Button title={tr("保存", "Save")} onPress={save} />
          {editId != null ? (
            <Button title={tr("删除账户", "Delete account")} variant="soft" danger onPress={() => remove(editId)} />
          ) : null}
        </View>
      </Sheet>

      {reconAccount && <ReconcileSheet account={reconAccount} close={()=>setReconId(null)}/>}
    </View>
  );
}

export { radius };
