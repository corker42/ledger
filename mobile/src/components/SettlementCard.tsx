import { t as tr, label as displayLabel } from '../i18n';
import { claimKindText, claimStatusText } from '../utils/claimText';
import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { TxView } from '../db/types';
import { useQuery } from '../hooks/useQuery';
import {
  linkIncomes, settlementCandidates, settlementItems, settlementTotals, unlinkIncome,
  type SettlementItem,
} from '../repo/settlements';
import { useApp, usePalette } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';
import { formatMoney } from '../utils/format';
import { ClaimSheet, ReceiptSheet } from './ClaimSheets';
import { claimFor, type ClaimKind } from '../repo/claims';
import { Button, Card, Chip, Divider, Icon, Input, Money, ProgressBar, Sheet } from './ui';

function ItemLabel({ item }: { item: SettlementItem }) {
  const p = usePalette();
  return (
    <View style={{ flex: 1 }}>
      <Text numberOfLines={1} style={{ ...typography.body, color: p.text }}>
        {item.note.trim() || displayLabel(item.category_name || tr("未分类", "Uncategorized"))}
      </Text>
      <Text numberOfLines={1} style={{ ...typography.caption, color: p.textSecondary, marginTop: 3 }}>
        {[item.date, item.time?.slice(0, 5), displayLabel(item.account_name ?? '')].filter(Boolean).join('  ')}
      </Text>
    </View>
  );
}

function IncomePicker({ tx, remaining, onClose }: { tx: TxView; remaining: number; onClose: () => void }) {
  const p = usePalette();
  const { refresh } = useApp();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<SettlementItem[]>([]);
  const [saving, setSaving] = useState(false);
  const { personal: left } = settlementTotals(remaining, picked);
  const query = useQuery(async () => ({
    page, search, ...await settlementCandidates(tx.ledger_id, remaining, search, page),
  }), [tx.ledger_id, remaining, search, page]);
  const data = query.data?.page === page && query.data.search === search ? query.data : null;
  const canSubmit = !saving && picked.length > 0 && left >= 0;

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await linkIncomes(tx, picked);
      refresh();
      onClose();
    } catch {
      setSaving(false);
      setPicked([]);
      refresh();
      Alert.alert(tr("未能关联", "Unable to link"), tr("本次选择没有保存。请检查账单是否已变化，或回款是否超过应收总额。", "Nothing was saved. Check whether entries changed or payments exceed the amount due."));
    }
  };

  return (
    <Sheet visible onClose={() => { if (!saving) onClose(); }} title={tr("关联已有收入", "Link income")}
      right={
        <Pressable accessibilityRole="button" hitSlop={10} disabled={!canSubmit} onPress={submit}>
          <Text style={{ ...typography.bodyStrong, color: canSubmit ? p.primary : p.textTertiary }}>
            {saving ? tr("保存中", "Saving") : tr("关联", "Link")}
          </Text>
        </Pressable>
      }
    >
      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ ...typography.bodyStrong, flex: 1, color: p.text }}>{tr("已选", "Selected")} {picked.length} {tr("笔", "entries")}</Text>
          <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("关联后剩余", "Remaining")}</Text>
          <Money type="plain" cents={left} size={18} symbol />
        </View>
        <Text style={{ ...typography.caption, color: p.textSecondary, lineHeight: 20 }}>
          {tr("仅显示本账本中已入账、未关联且不超过待关联金额的收入。每笔收入只能全额关联一次。", "Only unlinked, confirmed income up to the outstanding amount appears here. Each payment can be linked once, in full.")}
        </Text>
        <Input value={search} onChangeText={value => { setSearch(value); setPage(0); }}
          placeholder={tr("搜索备注、日期、账户或分类", "Note, date, account or category")} returnKeyType="search" />
        {query.error ? <Button title={tr("读取失败，点击重试", "Could not load. Tap to retry.")} variant="soft" onPress={query.reload} />
          : !data ? <Text style={{ color: p.textSecondary }}>{tr("正在查找收入…", "Looking for income…")}</Text>
          : !data.items.length ? (
            <Text style={{ ...typography.body, color: p.textSecondary, paddingVertical: 12 }}>
              {search ? tr("没有匹配的收入", "No matching income") : tr("没有可关联的收入。收到转账后，先把它记为一笔收入，再回来关联。", "No income to link. Record the payment as income first, then return to link it.")}
            </Text>
          ) : data.items.map(item => {
            const checked = picked.some(row => row.id === item.id);
            const disabled = saving || (!checked && item.amount > left);
            return (
              <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }}
                disabled={disabled}
                onPress={() => setPicked(rows => checked ? rows.filter(row => row.id !== item.id) : [...rows, item])}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, opacity: disabled ? 0.45 : 1 }}>
                <Icon name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={checked ? p.primary : p.textTertiary} />
                <ItemLabel item={item} />
                <Money type="income" cents={item.amount} showSign symbol />
              </Pressable>
            );
          })}
        {page > 0 || data?.next ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button style={{ flex: 1 }} title={tr("上一页", "Previous")} variant="soft" disabled={page === 0 || saving} onPress={() => setPage(page - 1)} />
            <Button style={{ flex: 1 }} title={tr("下一页", "Next")} variant="soft" disabled={!data?.next || saving} onPress={() => setPage(page + 1)} />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

export function SettlementCard({ tx, onOpen, onCenter }: { tx: TxView; onOpen: (id:number)=>void; onCenter:()=>void }) {
  const { refresh, hideAmount, palette:p } = useApp();
  const [panel,setPanel] = useState<ClaimKind|'link'|'receive'|null>(null);
  const expense = tx.type === 'expense';
  const query = useQuery(async () => {
    const items = await settlementItems(tx);
    const expenseId = expense ? tx.id : items[0]?.id;
    const claim = expenseId ? await claimFor(expenseId) : null;
    return {items,claim};
  },[tx.id,tx.type]);
  if (query.error) return <Button title={tr("重新读取回款", "Reload payments")} variant="soft" onPress={query.reload} />;
  if (!query.data || (!expense && !query.data.items.length)) return null;
  const {items,claim} = query.data;
  const {collected,personal} = settlementTotals(tx.amount,expense ? items : []);
  const remaining = claim ? claim.target-collected : personal;
  const canLink = expense && remaining > 0 && (!claim || !!claim.submitted);
  const label = claim ? claimKindText(claim.kind) : tr("回款", "Recovery");
  const unlink = (id:number) => Alert.alert(tr("解除这笔回款关联？", "Unlink this payment?"),tr("原支出和收入都会保留，已登记的待收金额将随之更新。", "Both entries will remain. The outstanding amount will update."),[
    {text:tr("取消", "Cancel"),style:'cancel'},
    {text:tr("解除关联", "Unlink"),onPress:async () => {
      try {
        await unlinkIncome(expense ? tx.id : id, expense ? id : tx.id);
        refresh();
      } catch { Alert.alert(tr("未能解除关联", "Could not unlink"),tr("请稍后重试。", "Try again later.")); }
    }},
  ]);
  const stat = (title:string,value:number,color:string) => (
    <View style={{ flex:1, gap:5 }}>
      <Text style={{ ...typography.caption, color:p.textSecondary }}>{title}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...typography.heading,color,fontVariant:['tabular-nums'] }}>
        {hideAmount ? '****' : formatMoney(value,{symbol:true})}
      </Text>
    </View>
  );
  const close = () => setPanel(null);
  return <Card style={{gap:10}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:7}}>
      <Icon name="return-down-back-outline" color={p.primary} size={20}/>
      <Text style={{ flex:1,...typography.bodyStrong,color:p.text }}>
        {!expense ? tr(label+'原支出',label+' · Expense') : claim ? label+' · '+claimStatusText({...claim,received:collected}) : tr("退款与分摊", "Refunds & splits")}
      </Text>
      <Pressable onPress={onCenter} accessibilityRole="button" style={{minHeight:40,justifyContent:'center'}}>
        <Text style={{ ...typography.caption,color:p.primary }}>{tr("回款中心 ›", "Recoveries ›")}</Text>
      </Pressable>
    </View>
    {expense && !claim && tx.amount>0 && <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      {(['refund','reimburse','aa'] as const).map(kind => (
        <Chip key={kind} label={claimKindText(kind)} active={false}
          style={{minHeight:40,backgroundColor:p.primarySoft}} onPress={() => setPanel(kind)}/>
      ))}
    </View>}
    {expense && (items.length>0 || !!claim) && <>
      {claim && <Pressable accessibilityRole="button" onPress={() => setPanel(claim.kind)}
        style={{flexDirection:'row',alignItems:'center',gap:6,minHeight:42}}>
        <Text numberOfLines={2} style={{flex:1,...typography.caption,color:p.textSecondary}}>
          {claim.memo ? claim.memo+' · ' : ''}{tr("应收", "Receivable")} <Money cents={claim.target} symbol/>
        </Text>
        <Text style={{color:p.primary,...typography.bodyStrong}}>{claim.submitted?tr("修改登记", "Edit claim"):tr("确认申请", "Mark submitted")}</Text>
      </Pressable>}
      <View style={{flexDirection:'row',gap:6}}>
        {stat(claim?tr("还待收", "Due"):tr("原支出", "Expense"),claim?remaining:tx.amount,p.text)}
        {stat(tr("已收回", "Received"),collected,p.income)}
        {stat(tr("个人自付", "Your share"),personal,p.primary)}
      </View>
      {!hideAmount && <ProgressBar value={collected / (claim?.target ?? tx.amount)} color={p.income} height={5}/>}
    </>}
    {canLink && <View style={{flexDirection:'row',gap:8}}>
      <Button title={tr("关联收入", "Link income")} style={{flex:1}} variant="soft" onPress={() => setPanel('link')}/>
      {claim && <Button title={tr("新增到账", "Add payment")} style={{flex:1}} onPress={() => setPanel('receive')}/>}
    </View>}
    {items.map(item => <View key={item.id}>
      <Divider/>
      <View style={{flexDirection:'row',alignItems:'center',gap:14,paddingTop:8}}>
        <Pressable onPress={() => onOpen(item.id)} accessibilityRole="button"
          style={{flex:1,flexDirection:'row',alignItems:'center',minHeight:44,gap:6}}>
          <ItemLabel item={item}/>
          <Money cents={item.amount} type={expense?'income':'expense'} symbol showSign/>
          <Icon name="chevron-forward" size={13}/>
        </Pressable>
        <Pressable onPress={() => unlink(item.id)} accessibilityRole="button" hitSlop={6}>
          <Text style={{...typography.caption,color:p.primary,paddingVertical:9}}>{tr("解除", "Unlink")}</Text>
        </Pressable>
      </View>
    </View>)}
    <Text style={{...typography.caption,color:p.textSecondary,lineHeight:19}}>
      {claim || items.length ? tr("报表按实际收支记录，个人自付只扣减已到账的关联收入。", "Reports show actual transactions. Your share deducts linked payments received.") : tr("选择回款类型登记进度。已经记过收入，可直接关联。", "Choose the recovery type or link income you already recorded.")}
    </Text>
    {panel==='link' && canLink && <IncomePicker tx={tx} remaining={remaining} onClose={close}/>}
    {panel==='receive' && claim && canLink && <ReceiptSheet tx={tx} claim={claim} received={collected} close={close}/>}
    {panel && panel!=='link' && panel!=='receive' &&
      <ClaimSheet initial={panel} claim={claim} received={collected} tx={tx} close={close}/>}
  </Card>;
}
