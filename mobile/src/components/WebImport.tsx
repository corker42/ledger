import React,{useState} from 'react';
import {Switch,Text,View} from 'react-native';
import {useApp,usePalette} from '../store/AppContext';
import {formatMoney} from '../utils/format';
import {t} from '../i18n';
import type {WebPreview} from '../repo/webImport';
import {Button,Card,Sheet} from './ui';

type Props={
  data:WebPreview;busy:boolean;close:()=>void;
  confirm:(addBudget:boolean,addAssets:boolean)=>void;
};

export function WebImport({data,busy,close,confirm}:Props) {
  const p=usePalette();
  const {hideAmount}=useApp();
  const [addBudget,budget]=useState(false);
  const [addAssets,assets]=useState(false);
  const {book,totals,name,accounts,missing}=data;
  const money=(value:number)=>hideAmount?'••••':formatMoney(value,{symbol:true,currency:book.currency});
  const label={fontSize:14,lineHeight:21,color:p.textSecondary};
  const title={fontSize:16,fontWeight:'600' as const,color:p.text};
  const option=(heading:string,detail:string,on:boolean,change:(v:boolean)=>void)=>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <View style={{flex:1,gap:3}}><Text style={title}>{heading}</Text><Text style={label}>{detail}</Text></View>
      <Switch accessibilityLabel={heading} disabled={busy} value={on} onValueChange={change} trackColor={{true:p.primary}}/>
    </View>;
  return <Sheet visible title={t('核对网页备份','Review web backup')} height="90%" onClose={()=>{if(!busy)close();}}>
    <View style={{padding:18,gap:16,paddingBottom:30}}>
      <Card style={{gap:10}}>
        <Text style={{...title,fontSize:19}}>{name} · {book.currency}</Text>
        <Text style={label}>{totals.first} — {totals.last}</Text>
        <Text style={label}>{book.rows.length}{t(' 笔流水，含 ',' entries · ')}{totals.topups}{t(' 笔充值、',' top-ups · ')}{totals.foreign}{t(' 笔原币记录',' FX entries')}</Text>
        {[[t('消费','Spending'),money(totals.expenses)],[t('收入','Income'),money(totals.income)],
          [t('充值到账','Credited'),money(totals.credited)],[t('充值优惠','Top-up savings'),money(totals.saved)]].map(([key,value])=>
          <View key={key} style={{flexDirection:'row',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
            <Text style={label}>{key}</Text><Text style={title}>{value}</Text>
          </View>)}
      </Card>
      <Text style={label}>{t('新建账本和以下账户，保留原账本。分类按原路径匹配，缺少的分类会补齐。','Creates a new ledger and these accounts. Missing categories are added. Existing entries stay intact.')}</Text>
      <Text style={title}>{accounts.map(a=>a.name).join('  /  ')}</Text>
      {option(t('计入净资产','Include in net worth'),t('同一笔钱已在手机上记录时，请保持关闭。','Leave off if the same funds are already recorded on this phone.'),addAssets,assets)}
      {missing.length>0?option(t('补充空白月份的总预算','Fill missing monthly budgets'),
        t('同币种账本共用总预算。可补充 '+missing.length+' 个月，不覆盖已有预算。','Monthly limits are shared across this currency. Fills '+missing.length+' missing months without replacing existing budgets.'),
        addBudget,budget):book.budgets.size>0?<Text style={label}>{t('这些月份已有总预算，全部保留。','All these months already have budgets. Existing values will be kept.')}</Text>:null}
      <Button loading={busy} disabled={busy} title={t('确认新建并迁入','Create and import')} onPress={()=>confirm(addBudget,addAssets)}/>
    </View>
  </Sheet>;
}
