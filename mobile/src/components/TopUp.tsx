import {currencySign,t} from '../i18n';
import React from 'react';
import {Pressable, Text, View} from 'react-native';
import {useApp, usePalette} from '../store/AppContext';
import {formatMoney} from '../utils/format';
import {parseCents, topUpMath} from '../utils/money';
import {Icon} from './ui';

export function ReceiptLines({paid,credited}:{paid:number; credited:number}) {
  const {palette:p,hideAmount}=useApp();
  const amounts=topUpMath(credited,paid);
  if (!amounts) return null;
  const money=(cents:number)=>hideAmount?'••••':formatMoney(cents,{symbol:true});
  return <View style={{backgroundColor:p.primarySoft,borderRadius:18,padding:16,gap:9,alignSelf:'stretch'}}>
    <View style={{flexDirection:'row',gap:8,alignItems:'center'}}>
      <Icon name="receipt-outline" color={p.primary} size={20}/>
      <Text style={{fontSize:15,fontWeight:'600',color:p.primary,flex:1}}>{t('本次省下','Saved on this top-up')}</Text>
      {!hideAmount&&<Text style={{fontSize:14,color:p.primary}}>{amounts.discount}</Text>}
    </View>
    <Text numberOfLines={1} adjustsFontSizeToFit style={{color:p.text,fontSize:33,fontWeight:'800',fontVariant:['tabular-nums']}}>{money(amounts.saved)}</Text>
    <View style={{borderTopColor:p.border,borderStyle:'dashed',borderTopWidth:1}}/>
    {[[t('充值到账','Card credit'),money(credited)],[t('实际支付','You paid'),'− '+money(paid)]].map(([key,value])=>
      <View key={key} style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <Text style={{color:p.textSecondary,flex:1}}>{key}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{color:p.text,fontWeight:'600',fontSize:16,flexShrink:1,fontVariant:['tabular-nums']}}>{value}</Text>
      </View>)}
    <Text style={{fontSize:12,lineHeight:18,color:p.textSecondary}}>{t('到账减实付就是优惠。用卡消费时再记支出。','Savings equal credit minus payment. Count spending when you use the card.')}</Text>
  </View>;
}

export function TopUpAmounts({credit,paid,editingCredit,focus}:{
  credit:string;paid:string;editingCredit:boolean;focus:(credit:boolean)=>void;
}) {
  const p=usePalette();
  const target=parseCents(credit)??0, cost=parseCents(paid)??0;
  const math=topUpMath(target,cost);
  return <View style={{paddingHorizontal:18,paddingBottom:12,gap:8}}>
    <View style={{flexDirection:'row',gap:10}}>
      {[true,false].map(isCredit=>{
        const title=isCredit?t('充值到账','Card credit'):t('实际支付','You pay');
        const current=isCredit?credit:paid;
        const active=editingCredit===isCredit;
        return <Pressable key={title} onPress={()=>focus(isCredit)} accessibilityRole="button"
          accessibilityState={{selected:active}} accessibilityLabel={title+' '+(current||'0')}
          style={{flex:1,paddingHorizontal:12,paddingVertical:10,borderRadius:16,borderWidth:1.5,
            borderColor:active?p.primary:p.border,backgroundColor:active?p.primarySoft:p.card}}>
          <Text style={{color:active?p.primary:p.textSecondary,fontWeight:'600'}}>{title}</Text>
          <Text style={{color:current?p.text:p.textTertiary,fontWeight:'700',fontSize:24,marginTop:4}}
            numberOfLines={1} adjustsFontSizeToFit>{currencySign()}{current||'0.00'}</Text>
        </Pressable>;
      })}
    </View>
    <Text style={{color:target&&cost&&!math?p.danger:p.textSecondary,lineHeight:19,fontSize:13}}>
      {math?t('省下 ','Saved ')+formatMoney(math.saved,{symbol:true})+' · '+math.discount+t('  充值不计收支','  Excluded from spending')
        :target&&cost?t('实付不能高于到账金额','Payment cannot exceed credit'):t('分别填写到账和实付，充值不计收支。','Enter both amounts. Only purchases count toward spending.')}
    </Text>
  </View>;
}
