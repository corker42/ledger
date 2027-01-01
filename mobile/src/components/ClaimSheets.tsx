import {currencyLabel} from '../i18n';
import { t as tr, label as displayName } from '../i18n';
import React, { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import type { TxView } from '../db/types';
import { useQuery } from '../hooks/useQuery';
import { listAccounts } from '../repo/accounts';
import { CLAIM_LABELS, cancelClaim, recordReceipt, saveClaim, type Claim, type ClaimKind } from '../repo/claims';
import { useApp } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';
import { nowTimeStr, shiftMonth, todayStr, yuanToCents } from '../utils/format';
import { CalendarGrid, MonthHeader } from './Calendar';
import { Button, Chip, Input, Money, Segmented, Sheet } from './ui';

type Props = { tx: TxView; received: number; close: () => void };
const toInput = (cents: number) => Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2,'0');
const fromInput = (value: string) => /^\d{1,11}(?:\.\d{0,2})?$/.test(value) ? yuanToCents(value) : 0;
const claimOptions = () => (Object.keys(CLAIM_LABELS) as ClaimKind[]).map(value => ({ value, label: tr(CLAIM_LABELS[value], {refund:'Refund',reimburse:'Claim',aa:'Split'}[value]) }));

function useClaimWrite(close: () => void) {
  const { refresh } = useApp();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const write = async (task: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await task();
      close();
    } catch {
      lock.current = false;
      setBusy(false);
      Alert.alert(tr('未能保存', 'Could not save'), tr('账单或回款可能已经变化。请返回详情核对金额后重试。', 'This entry may have changed. Check the amount and try again.'));
    } finally {
      refresh();
    }
  };
  return { busy, write };
}

export function ClaimSheet({ tx, received, close, claim, initial }: Props & { claim: Claim | null; initial: ClaimKind }) {
  const { palette: p, hideAmount } = useApp();
  const { busy, write } = useClaimWrite(close);
  const [kind,setKind] = useState(initial);
  const [memo,setMemo] = useState(claim?.memo ?? '');
  const [amount,setAmount] = useState(hideAmount ? '' : toInput(claim?.target ?? tx.amount));
  const [count,setCount] = useState('');
  const target = fromInput(amount);
  const valid = target > 0 && target <= tx.amount && target >= received;
  const split = (value: string) => {
    const n = Number(value);
    setCount(value);
    if (/^\d{1,3}$/.test(value) && n >= 2) {
      // 每位朋友交相同的整分，不能均分的尾数由垫付人承担。
      setAmount(toInput(Math.floor(tx.amount / n) * (n - 1)));
    }
  };
  const apply = (submitted: number) => write(() => saveClaim(tx,{target,kind,memo,submitted},claim?.token));
  const stop = () => claim && Alert.alert(tr('取消这项登记？', 'Stop tracking?'), received
    ? tr('保留原支出、已到账收入和关联关系，只停止追踪待收金额。', 'Your expense, payments and links are kept. Tracking the outstanding amount will stop.')
    : tr('不会改变原支出和账户余额。', 'Your expense and balance will stay unchanged.'), [
      { text:tr('返回', 'Back'), style:'cancel' },
      { text:tr('取消登记', 'Stop tracking'), style:'destructive', onPress:() => write(() => cancelClaim(claim)) },
    ]);
  return <Sheet title={claim ? tr('修改登记', 'Edit claim') : tr('登记回款', 'Track repayment')} visible onClose={() => { if (!busy) close(); }}>
    <View style={{ padding:spacing.lg, gap:spacing.md }}>
      <Segmented options={claimOptions()} value={kind} onChange={setKind}/>
      <View style={{ flexDirection:'row', alignItems:'center', gap:6 }}>
        <Text style={{ ...typography.bodyStrong, color:p.text, flex:1 }}>{kind === 'aa' ? tr('朋友合计应付', 'Others owe') : tr('申请总额', 'Claim total')}</Text>
        <Text style={{ ...typography.caption, color:p.textSecondary }}>{tr('原支出', 'Expense')}</Text>
        <Money cents={tx.amount} symbol/>
      </View>
      {kind === 'aa' && !hideAmount && <>
        <Input value={count} keyboardType="numeric" placeholder={tr('输入总人数（含自己）自动均分', 'People splitting the bill, including you')} onChangeText={split}/>
        {!!count && <Text style={{ ...typography.caption,color:p.textSecondary }}>
          {/^\d{1,3}$/.test(count) && Number(count)>=2
            ? <>{tr('每位朋友', 'Each friend pays')} <Money cents={Math.floor(tx.amount/Number(count))} symbol/>{tr('，余下零头由你承担。', '. You cover any rounding.')}</>
            : tr('请输入 2 至 999 人，或直接填写回款总额。', 'Enter 2–999 people or type the total owed below.')}
        </Text>}
      </>}
      <Input value={amount} keyboardType="decimal-pad" placeholder={currencyLabel('本次申请合计（元）', 'Claim total (CNY)')}
        onChangeText={value => { setCount(''); setAmount(value); }}/>
      {!!amount && !valid && <Text style={{ ...typography.caption,color:p.danger }}>
        {tr('请输入正金额，最多两位小数，不低于已到账总额且不超过原支出。', 'Enter a positive amount with up to two decimals, between payments received and the original expense.')}
      </Text>}
      {received > 0 && <Text style={{ ...typography.caption,color:p.textSecondary }}>
        {tr('将沿用这笔支出的全部关联收入，已收', 'Linked payments are kept. Received')} <Money cents={received} symbol/>{tr('。申请总额须包含这部分。', '. Include this in your total.')}
      </Text>}
      <Input value={memo} onChangeText={setMemo} placeholder={kind==='aa'?tr('如周末聚餐、应付人姓名（选填）', 'Event or names (optional)'):tr('对方、单号或用途（选填）', 'Payee, reference or purpose (optional)')}/>
      <Text style={{ ...typography.caption, lineHeight:19, color:p.textSecondary }}>
        {tr('这里只记录进度，不会向外发送申请。实际收到钱后，再关联收入或登记到账。', 'This tracks your claim locally. No request will be sent. When paid, link an existing payment or record a new one.')}
      </Text>
      <Button title={claim?.submitted ? tr('保存修改', 'Save changes') : kind==='aa' ? tr('登记待收', 'Track amount owed') : tr('标记已申请', 'Mark submitted')}
        loading={busy} disabled={busy || !valid} onPress={() => apply(1)}/>
      {kind !== 'aa' && !received && <Button title={claim?.submitted ? tr('改为待申请', 'Mark as draft') : tr('保存为待申请', 'Save as draft')}
        variant="soft" disabled={busy || !valid} onPress={() => apply(0)}/>}
      {claim && <Button title={tr('取消登记', 'Stop tracking')} variant="ghost" danger disabled={busy} onPress={stop}/>}
    </View>
  </Sheet>;
}

export function ReceiptSheet({ tx, received, close, claim }: Props & { claim: Claim }) {
  const { palette:p, hideAmount } = useApp();
  const { busy, write } = useClaimWrite(close);
  const remaining = claim.target - received;
  const accounts = useQuery(() => listAccounts(), []);
  const [account,setAccount] = useState<number | null>(tx.account_id);
  const [date,setDate] = useState(todayStr);
  const [month,setMonth] = useState(date.slice(0,7));
  const [calendar,showCalendar] = useState(false);
  const [note,setNote] = useState('');
  const [amount,setAmount] = useState(hideAmount ? '' : toInput(remaining));
  const cents = fromInput(amount);
  const usable = account === null || !!accounts.data?.some(a => a.id === account);
  const valid = cents > 0 && cents <= remaining && date <= todayStr() && usable;
  const receive = () => write(() => recordReceipt(tx,claim,received,{
    date,time:nowTimeStr(),amount:cents,accountId:account,note,
  }));
  return <Sheet title={tr('新增到账收入', 'Record payment')} visible onClose={() => { if (!busy) close(); }}>
    <View style={{ padding:spacing.lg, gap:spacing.md }}>
      <Text style={{ ...typography.caption, color:p.textSecondary, lineHeight:19 }}>
        {tr('已经记过或导入过这笔收入？请返回选择「关联收入」，避免重复入账。', 'Already recorded this payment? Go back and link it to avoid a duplicate.')}
      </Text>
      <Text style={{ ...typography.bodyStrong, color:p.text }}>{tr('待收', 'Due')} <Money cents={remaining} symbol/> {tr('· 可分次到账', '· Partial payments allowed')}</Text>
      <Input value={amount} onChangeText={setAmount} placeholder={currencyLabel('实际到账金额（元）', 'Amount received (CNY)')} keyboardType="decimal-pad"/>
      {!!amount && (!cents || cents>remaining) && <Text style={{ color:p.danger }}>{tr('请输入待收范围内的正金额，最多两位小数。', 'Enter a positive amount up to the balance due with at most two decimals.')}</Text>}
      <View style={{ flexDirection:'row',alignItems:'center',justifyContent:'space-between' }}>
        <Text style={{ ...typography.bodyStrong, color:p.text }}>{tr('收款账户', 'Receiving account')}</Text>
        <Chip label={date} icon="calendar-outline" onPress={() => showCalendar(!calendar)}/>
      </View>
      {calendar && <View>
        <MonthHeader month={month} onPrev={() => setMonth(shiftMonth(month,-1))} onNext={() => setMonth(shiftMonth(month,1))}/>
        <CalendarGrid month={month} selected={date} showAmounts={false} onSelect={value => {setDate(value);showCalendar(false);}}/>
      </View>}
      {date>todayStr() && <Text style={{color:p.danger}}>{tr('请在实际到账后再登记。', 'Record only payments already received.')}</Text>}
      {accounts.error && <Button title={tr('账户读取失败，重试', 'Retry loading accounts')} variant="soft" onPress={accounts.reload}/>}
      <View style={{ flexDirection:'row',flexWrap:'wrap',gap:8 }}>
        <Chip label={tr('未指定', 'None')} active={account===null} onPress={() => setAccount(null)}/>
        {accounts.data?.map(item => <Chip key={item.id} label={displayName(item.name)} active={account===item.id} onPress={() => setAccount(item.id)}/>)}
      </View>
      {accounts.data && !usable && <Text style={{color:p.textSecondary}}>{tr('原账户不可用，请另选收款账户。', 'Original account unavailable. Choose another.')}</Text>}
      <Input value={note} onChangeText={setNote} placeholder={tr('如小李的聚餐分摊款（选填）', 'Add a note (optional)')}/>
      <Button title={tr('确认新增收入并关联', 'Record and link payment')} disabled={!valid || busy} loading={busy} onPress={receive}/>
    </View>
  </Sheet>;
}
