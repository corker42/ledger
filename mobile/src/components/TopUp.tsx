import {currencyLabel,currencySign} from '../i18n';
import React, {useState} from 'react';
import {Keyboard, Pressable, Text, TextInput, View} from 'react-native';
import {useApp, usePalette} from '../store/AppContext';
import {t} from '../i18n';
import {formatMoney, todayStr} from '../utils/format';
import {parseCents, topUpMath} from '../utils/money';
import {Button, Icon, Sheet} from './ui';
import type {AddTxPreset} from './AddTransactionSheet';

export function ReceiptLines({paid,credited,practice=false}:{paid:number; credited:number; practice?:boolean}) {
  const {palette:p,hideAmount}=useApp();
  const amounts=topUpMath(credited,paid);
  if (!amounts) return null;
  const mask=hideAmount&&!practice;
  const money=(cents:number)=>mask?'••••':formatMoney(cents,{symbol:true});
  return <View style={{backgroundColor:p.primarySoft,borderRadius:18,padding:16,gap:9,alignSelf:'stretch'}}>
    <View style={{flexDirection:'row',gap:8,alignItems:'center'}}>
      <Icon name="receipt-outline" color={p.primary} size={20}/>
      <Text style={{fontSize:15,fontWeight:'600',color:p.primary,flex:1}}>{t('本次省下','Saved on this top-up')}</Text>
      {!mask&&<Text style={{fontSize:14,color:p.primary}}>{amounts.discount}</Text>}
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

function Presets({credit,paid,pick}:{credit:number;paid:number;pick:(s:string)=>void}) {
  const p=usePalette();
  return <View style={{flexDirection:'row',gap:8}}>
    {['90','95','97.50'].map(s=>{
      const amount=parseCents(s)!;
      const active=paid===amount, disabled=amount>credit;
      return <Pressable key={s} disabled={disabled} accessibilityRole="button"
        accessibilityState={{selected:active,disabled}} accessibilityLabel={t('实付 ','Pay ')+s}
        onPress={()=>pick(s)} style={{flex:1,alignItems:'center',justifyContent:'center',minHeight:40,
          opacity:disabled?0.4:1,borderRadius:12,backgroundColor:active?p.primary:p.primarySoft}}>
        <Text style={{fontSize:15,color:active?p.onPrimary:p.primary,fontWeight:'600'}}>{currencySign()}{s}</Text>
      </Pressable>;
    })}
  </View>;
}

export function TopUpAmounts({credit,paid,editingCredit,focus,pick}:{
  credit:string;paid:string;editingCredit:boolean;focus:(credit:boolean)=>void;pick:(s:string)=>void;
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
    {target===10000&&<Presets credit={target} paid={cost} pick={pick}/>}
    <Text style={{color:target&&cost&&!math?p.danger:p.textSecondary,lineHeight:19,fontSize:13}}>
      {math?t('省下 ','Saved ')+formatMoney(math.saved,{symbol:true})+' · '+math.discount+t('  充值不计收支','  Excluded from spending')
        :target&&cost?t('实付不能高于到账金额','Payment cannot exceed credit'):t('分别填写到账和实付，充值不计收支。','Enter both amounts. Only purchases count toward spending.')}
    </Text>
  </View>;
}

// Practice has no database dependency. Only the explicit action hands an editable draft to the editor.
export function TopUpTour({close,draft}:{close:()=>void;draft:(entry:AddTxPreset)=>void}) {
  const p=usePalette();
  const [credit,setCredit]=useState('100');
  const [paid,setPaid]=useState('98');
  const [show,setShow]=useState(false);
  const c=parseCents(credit)??0, a=parseCents(paid)??0;
  const ok=topUpMath(c,a);
  return <Sheet visible title={t('咖啡卡充值练习','Café card practice')} onClose={close} closeLabel={t('关闭','Close')}>
    <View style={{paddingHorizontal:20,paddingVertical:12,gap:14}}>
      <View style={{flexDirection:'row',gap:6,alignItems:'center'}}>
        <Icon name="flask-outline" color={p.primary} size={17}/>
        <Text style={{fontSize:14,color:p.primary,fontWeight:'600',flex:1}}>{t('练习中 · 尚未写入任何账本','Practice only · Nothing saved')}</Text>
      </View>
      {show && ok ? <>
        <ReceiptLines paid={a} credited={c} practice/>
        <Text style={{fontSize:14,lineHeight:21,color:p.textSecondary}}>
          {t('确实有这笔充值？带入金额，核对付款账户、储值卡和日期后再保存。','Was this a real top-up? Review the accounts and date before saving.')}
        </Text>
        <Button title={t('转入我的账本核对','Review in my ledger')} icon="create-outline"
          onPress={()=>draft({type:'transfer',amount:a,credited:c,date:todayStr(),fromPractice:true})}/>
        <Button variant="soft" title={t('修改金额','Edit amounts')} onPress={()=>setShow(false)}/>
        <Button variant="ghost" title={t('结束练习，不保存','Finish without saving')} onPress={close}/>
      </> : <>
        <Text style={{fontSize:16,lineHeight:23,color:p.text}}>{currencyLabel('咖啡卡到账 100 元，选一个实付金额，看看能省多少。','Choose a payment for ¥100 of credit, or enter your own amounts.')}</Text>
        <View style={{flexDirection:'row',gap:10}}>
          {[true,false].map(isCredit=>{
            const title=isCredit?t('充值到账','Card credit'):t('实际支付','You pay');
            return <View key={title} style={{flex:1}}>
              <Text style={{fontSize:13,color:p.textSecondary}}>{title} · {currencySign()}</Text>
              <TextInput accessibilityLabel={title} value={isCredit?credit:paid} onChangeText={isCredit?setCredit:setPaid}
                selectTextOnFocus keyboardType="decimal-pad" maxLength={14} style={{fontSize:21,fontWeight:'600',color:p.text,
                  marginTop:5,borderRadius:14,backgroundColor:p.bg,padding:11}}/>
            </View>;
          })}
        </View>
        <Presets credit={c} paid={a} pick={s=>{setPaid(s);Keyboard.dismiss();}}/>
        {!ok&&<Text style={{color:p.danger}}>{c&&a?t('实付不能高于到账金额','Payment cannot exceed credit'):t('请输入正数，最多两位小数','Enter positive amounts with up to two decimals')}</Text>}
        <Button title={t('问账 · 这笔省了多少？','How much did I save?')} icon="sparkles" disabled={!ok}
          onPress={()=>{Keyboard.dismiss();setShow(true);}}/>
      </>}
    </View>
  </Sheet>;
}
