import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useApp } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';
import { Button, Chip, Input, Money, Segmented, Sheet } from './ui';
import { listTransactions } from '../repo/transactions';
import { exportSelected } from '../utils/exporter';
import { monthStart, monthEnd, formatMoney } from '../utils/format';
import type { TxFilter, TxView } from '../db/types';
import { numberUnits } from '../repo/portfolio';

function validDay(s:string) {
  if (!s) return true;
  const d = new Date(s+'T00:00:00Z');
  return /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(d.valueOf()) && d.toISOString().startsWith(s+'T');
}

export default function ExportSheet({onClose}:{onClose:()=>void}) {
  const {ledgerId,ledgers,month,version,palette:p,hideAmount} = useApp();
  const [book,setBook] = useState(ledgerId);
  const [start,setStart] = useState(monthStart(month));
  const [end,setEnd] = useState(monthEnd(month));
  const [min,setMin] = useState('');
  const [max,setMax] = useState('');
  const [type,setType] = useState<NonNullable<TxFilter['type']>>('all');
  const [status,setStatus] = useState<NonNullable<TxFilter['status']>>('all');
  const [format,setFormat] = useState<'xlsx'|'csv'>('xlsx');
  const [preview,setPreview] = useState<{rows:TxView[];version:number}|null>(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const running = useRef(false);
  const rows=preview?.rows;
  const run = async() => {
    if (running.current) return;
    running.current=true;
    setBusy(true);
    setError('');
    try {
      if (hideAmount) throw Error('请先在首页显示金额，再预览导出。');
      if (preview) {
        if (preview.version !== version) throw Error('账单已改变，请返回筛选重新预览。');
        await exportSelected(preview.rows,format);
        onClose();
        return;
      }
      if (!validDay(start)||!validDay(end)||(start && end && start>end)) throw Error('请使用正确日期，例如 2025-12-31，开始日不能晚于结束日。');
      const minAmount = min ? numberUnits(min) : null;
      const maxAmount = max ? numberUnits(max) : null;
      if (minAmount!=null && maxAmount!=null && minAmount>maxAmount) throw Error('最低金额不能高于最高金额。');
      const result = await listTransactions({ledgerId:book,startDate:start||null,endDate:end||null,
        type,status,minAmount,maxAmount,limit:5001});
      if (!result.length) throw Error('该范围没有流水，请调整筛选。');
      if (result.length>5000) throw Error('单次最多预览 5,000 笔，请缩短日期范围。');
      setPreview({rows:result,version});
    } catch (e) {
      setError(e instanceof Error && /^[\u4e00-\u9fff]/.test(e.message) ? e.message : '操作失败，请稍后重试。');
    } finally { running.current=false; setBusy(false); }
  };
  const label = {...typography.caption,color:p.textSecondary};
  const sum = (t:'income'|'expense')=> (rows??[]).reduce((n,r)=>n+(r.type===t && r.status==='done'?r.amount:0),0);
  return <Sheet visible title={rows?'导出预览':'导出流水'} onClose={()=>{if(!running.current)onClose();}}>
    <View style={{paddingHorizontal:spacing.lg,paddingBottom:12,gap:spacing.md}}>
      {rows ? <>
        <Text style={{...typography.bodyStrong,color:p.text}}>{book ? ledgers.find(l=>l.id===book)?.name : '全部账本'} · {rows.length} 笔</Text>
        <Text style={label}>{start||'最早'} 至 {end||'最新'}　待确认 {rows.filter(r=>r.status==='pending').length} 笔</Text>
        <Text style={label}>已入账支出 {hideAmount?'****':formatMoney(sum('expense'))}　收入 {hideAmount?'****':formatMoney(sum('income'))}</Text>
        <Text style={{...typography.caption,color:p.primary}}>最新 {Math.min(rows.length,5)} 笔预览</Text>
        {rows.slice(0,5).map(row=><View key={row.id} style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <Text style={label}>{row.date}</Text>
          <Text style={{...label,flex:1}} numberOfLines={1}>{row.type==='transfer'?'转账':row.category_name||'未分类'}</Text>
          <Money cents={row.amount} type={row.type} showSign/>
        </View>)}
        <Segmented value={format} onChange={setFormat} options={[{value:'xlsx',label:'Excel · XLSX'},{value:'csv',label:'CSV'}]}/>
        <Text style={label}>文件包含账户、地点、标签与备注，不含附件原件。点下方按钮后由你选择保存或分享位置。</Text>
        <Button title="返回筛选" variant="soft" disabled={busy} onPress={()=>{setError('');setPreview(null);}}/>
      </> : <View pointerEvents={busy?'none':'auto'} style={{gap:spacing.md}}>
        <Text style={label}>账本</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
          <Chip label="全部账本" active={book==null} onPress={()=>setBook(null)}/>
          {ledgers.map(l=><Chip key={l.id} label={l.name} active={book===l.id} onPress={()=>setBook(l.id)}/>)}
        </View>
        <View style={{flexDirection:'row',gap:6}}>
          <Chip label="所选月" onPress={()=>{setStart(monthStart(month));setEnd(monthEnd(month));}}/>
          <Chip label={month.slice(0,4)+'年'} onPress={()=>{setStart(month.slice(0,4)+'-01-01');setEnd(month.slice(0,4)+'-12-31');}}/>
          <Chip label="全部日期" onPress={()=>{setStart('');setEnd('');}}/>
        </View>
        <Text style={label}>日期范围（包含起止日，留空不限）</Text>
        <View style={{flexDirection:'row',gap:8}}>
          <Input style={{flex:1}} placeholder="开始日期" value={start} onChangeText={setStart}/>
          <Input style={{flex:1}} placeholder="结束日期" value={end} onChangeText={setEnd}/>
        </View>
        <Segmented value={type} onChange={setType} options={[
          {value:'all',label:'全部'},{value:'expense',label:'支出'},{value:'income',label:'收入'},{value:'transfer',label:'转账'}]}/>
        <Segmented value={status} onChange={setStatus} options={[
          {value:'all',label:'全部状态'},{value:'done',label:'已入账'},{value:'pending',label:'待确认'}]}/>
        <View style={{flexDirection:'row',gap:8}}>
          <Input style={{flex:1}} placeholder="最低金额" keyboardType="decimal-pad" value={min} onChangeText={setMin}/>
          <Input style={{flex:1}} placeholder="最高金额" keyboardType="decimal-pad" value={max} onChangeText={setMax}/>
        </View>
      </View>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{color:p.danger}}>{error}</Text>}
      <Button title={rows?'导出 '+rows.length+' 笔 · '+format.toUpperCase():'预览流水'} loading={busy} onPress={run}/>
    </View>
  </Sheet>;
}
