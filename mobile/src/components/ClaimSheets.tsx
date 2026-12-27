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
const kinds = (Object.keys(CLAIM_LABELS) as ClaimKind[]).map(value => ({ value, label: CLAIM_LABELS[value] }));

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
      Alert.alert('未能保存', '账单或回款可能已经变化。请返回详情核对金额后重试。');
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
  const stop = () => claim && Alert.alert('取消这项登记？', received
    ? '保留原支出、已到账收入和关联关系，只停止追踪待收金额。'
    : '不会改变原支出和账户余额。', [
      { text:'返回', style:'cancel' },
      { text:'取消登记', style:'destructive', onPress:() => write(() => cancelClaim(claim)) },
    ]);
  return <Sheet title={claim ? '修改登记' : '登记回款'} visible onClose={() => { if (!busy) close(); }}>
    <View style={{ padding:spacing.lg, gap:spacing.md }}>
      <Segmented options={kinds} value={kind} onChange={setKind}/>
      <View style={{ flexDirection:'row', alignItems:'center', gap:6 }}>
        <Text style={{ ...typography.bodyStrong, color:p.text, flex:1 }}>{kind === 'aa' ? '朋友合计应付' : '申请总额'}</Text>
        <Text style={{ ...typography.caption, color:p.textSecondary }}>原支出</Text>
        <Money cents={tx.amount} symbol/>
      </View>
      {kind === 'aa' && !hideAmount && <>
        <Input value={count} keyboardType="numeric" placeholder="输入总人数（含自己）自动均分" onChangeText={split}/>
        {!!count && <Text style={{ ...typography.caption,color:p.textSecondary }}>
          {/^\d{1,3}$/.test(count) && Number(count)>=2
            ? <>每位朋友 <Money cents={Math.floor(tx.amount/Number(count))} symbol/>，余下零头由你承担。</>
            : '请输入 2 至 999 人，或直接填写回款总额。'}
        </Text>}
      </>}
      <Input value={amount} keyboardType="decimal-pad" placeholder="本次申请合计（元）"
        onChangeText={value => { setCount(''); setAmount(value); }}/>
      {!!amount && !valid && <Text style={{ ...typography.caption,color:p.danger }}>
        请输入正金额，最多两位小数，不低于已到账总额且不超过原支出。
      </Text>}
      {received > 0 && <Text style={{ ...typography.caption,color:p.textSecondary }}>
        将沿用这笔支出的全部关联收入，已收 <Money cents={received} symbol/>。申请总额须包含这部分。
      </Text>}
      <Input value={memo} onChangeText={setMemo} placeholder={kind==='aa'?'如周末聚餐、应付人姓名（选填）':'对方、单号或用途（选填）'}/>
      <Text style={{ ...typography.caption, lineHeight:19, color:p.textSecondary }}>
        这里只记录进度，不会向外发送申请。实际收到钱后，再关联收入或登记到账。
      </Text>
      <Button title={claim?.submitted ? '保存修改' : kind==='aa' ? '登记待收' : '标记已申请'}
        loading={busy} disabled={busy || !valid} onPress={() => apply(1)}/>
      {kind !== 'aa' && !received && <Button title={claim?.submitted ? '改为待申请' : '保存为待申请'}
        variant="soft" disabled={busy || !valid} onPress={() => apply(0)}/>}
      {claim && <Button title="取消登记" variant="ghost" danger disabled={busy} onPress={stop}/>}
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
  return <Sheet title="新增到账收入" visible onClose={() => { if (!busy) close(); }}>
    <View style={{ padding:spacing.lg, gap:spacing.md }}>
      <Text style={{ ...typography.caption, color:p.textSecondary, lineHeight:19 }}>
        已经记过或导入过这笔收入？请返回选择「关联收入」，避免重复入账。
      </Text>
      <Text style={{ ...typography.bodyStrong, color:p.text }}>待收 <Money cents={remaining} symbol/> · 可分次到账</Text>
      <Input value={amount} onChangeText={setAmount} placeholder="实际到账金额（元）" keyboardType="decimal-pad"/>
      {!!amount && (!cents || cents>remaining) && <Text style={{ color:p.danger }}>请输入待收范围内的正金额，最多两位小数。</Text>}
      <View style={{ flexDirection:'row',alignItems:'center',justifyContent:'space-between' }}>
        <Text style={{ ...typography.bodyStrong, color:p.text }}>收款账户</Text>
        <Chip label={date} icon="calendar-outline" onPress={() => showCalendar(!calendar)}/>
      </View>
      {calendar && <View>
        <MonthHeader month={month} onPrev={() => setMonth(shiftMonth(month,-1))} onNext={() => setMonth(shiftMonth(month,1))}/>
        <CalendarGrid month={month} selected={date} showAmounts={false} onSelect={value => {setDate(value);showCalendar(false);}}/>
      </View>}
      {date>todayStr() && <Text style={{color:p.danger}}>请在实际到账后再登记。</Text>}
      {accounts.error && <Button title="账户读取失败，重试" variant="soft" onPress={accounts.reload}/>}
      <View style={{ flexDirection:'row',flexWrap:'wrap',gap:8 }}>
        <Chip label="未指定" active={account===null} onPress={() => setAccount(null)}/>
        {accounts.data?.map(item => <Chip key={item.id} label={item.name} active={account===item.id} onPress={() => setAccount(item.id)}/>)}
      </View>
      {accounts.data && !usable && <Text style={{color:p.textSecondary}}>原账户不可用，请另选收款账户。</Text>}
      <Input value={note} onChangeText={setNote} placeholder="如小李的聚餐分摊款（选填）"/>
      <Button title="确认新增收入并关联" disabled={!valid || busy} loading={busy} onPress={receive}/>
    </View>
  </Sheet>;
}
