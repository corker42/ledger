import React, {createContext, useContext, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {t,label} from '../i18n';
import {useApp} from '../store/AppContext';
import {type TopUpReceipt,undoTopUp} from '../repo/topups';
import {Button,Sheet} from './ui';
import {ReceiptLines} from './TopUp';

const ReceiptContext=createContext<((r:TopUpReceipt)=>void)|null>(null);
export const useTopUpResult=()=>useContext(ReceiptContext);

export function TopUpResultProvider({children}:{children:React.ReactNode}) {
  const [result,setResult]=useState<TopUpReceipt|null>(null);
  return <ReceiptContext.Provider value={setResult}>
    {children}
    {result && <Confirmation result={result} close={()=>setResult(null)}/>}
  </ReceiptContext.Provider>;
}

function Confirmation({result,close}:{result:TopUpReceipt;close:()=>void}) {
  const {row}=result;
  const {refresh,ledgers,setLedgerId,ledgerId,setMonth,palette:p}=useApp();
  const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [undone,setUndone]=useState(false);
  const lock=useRef(false);
  const posted=row.status==='done';
  const ledger=ledgers.find(book=>book.id===row.ledger_id);
  async function act(action:'ask'|'undo') {
    if(lock.current) return;
    lock.current=true;
    setBusy(true);
    try {
      if(action==='undo') {
        await undoTopUp(result);
        refresh();setUndone(true);setError('');
      } else {
        if(!ledger) throw Error('账本不可用');
        if(row.ledger_id!==ledgerId) await setLedgerId(row.ledger_id);
        setMonth(row.date.slice(0,7));
        close();
        nav.navigate('Tabs',{screen:'Explore',params:{target:'topup',id:row.id,ledgerId:row.ledger_id,nonce:Date.now()}});
      }
    } catch (e) {
      setError(e instanceof Error?e.message:t('请稍后重试','Try again later'));
    } finally {lock.current=false;setBusy(false);}
  }
  return <Sheet visible title={undone?t('已撤销充值','Top-up undone'):posted?t('充值已入账','Top-up saved'):t('已保存为待确认','Saved as pending')}
    onClose={()=>{if(!lock.current)close();}} closeLabel={t('完成','Done')}>
    <View style={{gap:13,paddingHorizontal:20,paddingVertical:14}}>
      <Text style={{fontSize:15,color:p.textSecondary}}>{label(ledger?.name??'')} · {row.date}</Text>
      {undone?<Text style={{color:p.text}}>{t('这笔记录已撤销，余额和优惠已重新计算。','Removed the entry and recalculated balances and savings.')}</Text>:<>
        <ReceiptLines paid={row.amount} credited={row.credited}/>
        {!posted&&<Text style={{color:p.warning}}>{t('确认入账后才会更新余额与优惠统计。','Confirm the entry before it affects balances and savings.')}</Text>}
        {!!error&&<Text accessibilityLiveRegion="polite" style={{color:p.danger}}>{error}</Text>}
        {posted&&<Button disabled={busy} title={t('问这笔 · 看本月优惠','See this top-up and monthly savings')} icon="sparkles-outline" onPress={()=>act('ask')}/>}
        <Button disabled={busy} variant="soft" title={t('查看原账单','Open entry')} onPress={()=>{close();nav.navigate('TxDetail',{txId:row.id});}}/>
        {row.attachments==='[]'&&<Button disabled={busy} variant="ghost" title={t('撤销这笔充值','Undo this top-up')} onPress={()=>act('undo')}/>}
      </>}
      {undone&&<Button title={t('完成','Done')} onPress={close}/>}
    </View>
  </Sheet>;
}
