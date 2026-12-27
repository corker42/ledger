import { t as tr, label as displayName } from '../i18n';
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

class ExportNotice extends Error {}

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
      if (hideAmount) throw new ExportNotice(tr('请先在首页显示金额，再预览导出。', 'Show amounts on Home before previewing.'));
      if (preview) {
        if (preview.version !== version) throw new ExportNotice(tr('账单已改变，请返回筛选重新预览。', 'Entries changed. Return to filters and preview again.'));
        await exportSelected(preview.rows,format);
        onClose();
        return;
      }
      if (!validDay(start)||!validDay(end)||(start && end && start>end)) throw new ExportNotice(tr('请使用正确日期，例如 2025-12-31，开始日不能晚于结束日。', 'Use YYYY-MM-DD. Start must be on or before the end date.'));
      const minAmount = min ? numberUnits(min) : null;
      const maxAmount = max ? numberUnits(max) : null;
      if (minAmount!=null && maxAmount!=null && minAmount>maxAmount) throw new ExportNotice(tr('最低金额不能高于最高金额。', 'Minimum cannot exceed maximum.'));
      const result = await listTransactions({ledgerId:book,startDate:start||null,endDate:end||null,
        type,status,minAmount,maxAmount,limit:5001});
      if (!result.length) throw new ExportNotice(tr('该范围没有流水，请调整筛选。', 'No matching entries. Try different filters.'));
      if (result.length>5000) throw new ExportNotice(tr('单次最多预览 5,000 笔，请缩短日期范围。', 'Limit of 5,000 entries. Shorten the date range.'));
      setPreview({rows:result,version});
    } catch (e) {
      setError(e instanceof ExportNotice || e instanceof Error && /^[\u4e00-\u9fff]/.test(e.message) ? e.message : tr('操作失败，请稍后重试。', 'Could not export. Try again later.'));
    } finally { running.current=false; setBusy(false); }
  };
  const label = {...typography.caption,color:p.textSecondary};
  const sum = (t:'income'|'expense')=> (rows??[]).reduce((n,r)=>n+(r.type===t && r.status==='done'?r.amount:0),0);
  return <Sheet visible title={rows?tr('导出预览', 'Export preview'):tr('导出流水', 'Export entries')} onClose={()=>{if(!running.current)onClose();}}>
    <View style={{paddingHorizontal:spacing.lg,paddingBottom:12,gap:spacing.md}}>
      {rows ? <>
        <Text style={{...typography.bodyStrong,color:p.text}}>{book ? displayName(ledgers.find(l=>l.id===book)?.name ?? '') : tr('全部账本', 'All ledgers')} · {rows.length} {tr('笔', 'entries')}</Text>
        <Text style={label}>{start||tr('最早', 'First')} {tr('至', 'to')} {end||tr('最新', 'Latest')}　{tr('待确认', 'Pending')} {rows.filter(r=>r.status==='pending').length} {tr('笔', 'entries')}</Text>
        <Text style={label}>{tr('已入账支出', 'Expenses')} {hideAmount?'****':formatMoney(sum('expense'))}　{tr('收入', 'Income')} {hideAmount?'****':formatMoney(sum('income'))}</Text>
        <Text style={{...typography.caption,color:p.primary}}>{tr('最新', 'Latest')} {Math.min(rows.length,5)} {tr('笔预览', 'entries')}</Text>
        {rows.slice(0,5).map(row=><View key={row.id} style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <Text style={label}>{row.date}</Text>
          <Text style={{...label,flex:1}} numberOfLines={1}>{row.type==='transfer'?tr('转账', 'Transfer'):displayName(row.category_name ?? '')||tr('未分类', 'Uncategorized')}</Text>
          <Money cents={row.amount} type={row.type} showSign/>
        </View>)}
        <Segmented value={format} onChange={setFormat} options={[{value:'xlsx',label:'Excel · XLSX'},{value:'csv',label:'CSV'}]}/>
        <Text style={label}>{tr('文件包含账户、地点、标签与备注，不含附件原件。点下方按钮后由你选择保存或分享位置。', 'Exports include accounts, locations, tags and notes. Attachments are excluded. You choose where to save or share the file.')}</Text>
        <Button title={tr('返回筛选', 'Back to filters')} variant="soft" disabled={busy} onPress={()=>{setError('');setPreview(null);}}/>
      </> : <View pointerEvents={busy?'none':'auto'} style={{gap:spacing.md}}>
        <Text style={label}>{tr('账本', 'Ledger')}</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
          <Chip label={tr('全部账本', 'All ledgers')} active={book==null} onPress={()=>setBook(null)}/>
          {ledgers.map(l=><Chip key={l.id} label={displayName(l.name)} active={book===l.id} onPress={()=>setBook(l.id)}/>)}
        </View>
        <View style={{flexDirection:'row',gap:6}}>
          <Chip label={tr('所选月', 'This month')} onPress={()=>{setStart(monthStart(month));setEnd(monthEnd(month));}}/>
          <Chip label={month.slice(0,4)+tr('年','')} onPress={()=>{setStart(month.slice(0,4)+'-01-01');setEnd(month.slice(0,4)+'-12-31');}}/>
          <Chip label={tr('全部日期', 'All dates')} onPress={()=>{setStart('');setEnd('');}}/>
        </View>
        <Text style={label}>{tr('日期范围（包含起止日，留空不限）', 'Dates inclusive. Leave blank for no limit.')}</Text>
        <View style={{flexDirection:'row',gap:8}}>
          <Input style={{flex:1}} placeholder={tr('开始日期', 'Start date')} value={start} onChangeText={setStart}/>
          <Input style={{flex:1}} placeholder={tr('结束日期', 'End date')} value={end} onChangeText={setEnd}/>
        </View>
        <Segmented value={type} onChange={setType} options={[
          {value:'all',label:tr('全部', 'All')},{value:'expense',label:tr('支出', 'Expense')},{value:'income',label:tr('收入', 'Income')},{value:'transfer',label:tr('转账', 'Transfer')}]}/>
        <Segmented value={status} onChange={setStatus} options={[
          {value:'all',label:tr('全部状态', 'All statuses')},{value:'done',label:tr('已入账', 'Posted')},{value:'pending',label:tr('待确认', 'Pending')}]}/>
        <View style={{flexDirection:'row',gap:8}}>
          <Input style={{flex:1}} placeholder={tr('最低金额', 'Minimum')} keyboardType="decimal-pad" value={min} onChangeText={setMin}/>
          <Input style={{flex:1}} placeholder={tr('最高金额', 'Maximum')} keyboardType="decimal-pad" value={max} onChangeText={setMax}/>
        </View>
      </View>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{color:p.danger}}>{error}</Text>}
      <Button title={rows?tr('导出 ', 'Export ')+rows.length+tr(' 笔 · ', ' entries · ')+format.toUpperCase():tr('预览流水', 'Preview entries')} loading={busy} onPress={run}/>
    </View>
  </Sheet>;
}
