import React,{useRef,useState} from 'react';
import {Alert,Pressable,Text,View} from 'react-native';
import {reloadAppAsync} from 'expo';
import {activeCurrency,stageCurrency} from '../db';
import {t,bookCurrency,currencySign} from '../i18n';
import {currencies,type Currency} from '../utils/exchange';
import {usePalette} from '../store/AppContext';
import {Card} from './ui';

export function CurrencyBooks() {
  const p=usePalette();
  const active=bookCurrency();
  const lock=useRef(false);
  const [busy,setBusy]=useState(false);
  async function switchTo(next:Currency) {
    if(lock.current||next===active)return;
    lock.current=true;
    setBusy(true);
    try {
      await stageCurrency(next);
      await reloadAppAsync('User selected a different ledger currency');
    } catch {
      try {
        await stageCurrency(activeCurrency());
        Alert.alert(t('切换失败，当前账本已保留','Could not switch. Your current ledger is unchanged.'));
      } catch {
        Alert.alert(t('请重启应用后核对账本币种','Restart the app and check the active currency.'));
      }
    } finally {lock.current=false;setBusy(false);}
  }
  function choose(next:Currency) {
    if(lock.current||next===active)return;
    Alert.alert(t('切换到 ','Switch to ')+next,t(
      '应用将重新打开。首次使用会新建空白账本，不会转换或搬动已有流水。请先保存其他页面上未完成的编辑。',
      'The app will reload. A new currency starts with an empty ledger. Existing entries stay in place. Save any open drafts first.'),[
      {text:t('取消','Cancel'),style:'cancel'},
      {text:t('切换','Switch'),onPress:()=>void switchTo(next)},
    ]);
  }
  return <Card style={{gap:11}}>
    <Text style={{color:p.text,fontSize:17,fontWeight:'700'}}>{t('账本币种','Ledger currency')} · {active}</Text>
    <View style={{flexDirection:'row',gap:7}}>
      {currencies.map(code=><Pressable key={code} onPress={()=>choose(code)} accessibilityRole="button"
        disabled={busy||code===active} accessibilityState={{selected:code===active}}
        style={{backgroundColor:code===active?p.primary:p.primarySoft,borderRadius:15,flex:1,alignItems:'center',paddingVertical:10}}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{color:code===active?p.onPrimary:p.primary,fontWeight:'700'}}>{currencySign(code)} {code}</Text>
      </Pressable>)}
    </View>
    <Text style={{color:p.textSecondary,fontSize:13,lineHeight:20}}>{t(
      '不同币种的账户、预算、报表和备份彼此独立。只记一笔外币消费时，在记账页选「外币」即可。',
      'Each currency has separate accounts, budgets, reports and backups. For a single foreign purchase, use FX when adding an entry.')}</Text>
  </Card>;
}
