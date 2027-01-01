import { t as tr, label as displayLabel } from '../i18n';
import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { usePalette } from '../store/AppContext';
import { Card, Icon, IconCircle } from './ui';
import { entryService } from './WidgetEntryService';

export function ToolBox() {
  const p = usePalette();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const tools = [
    [tr("分期","Installments"), 'card-outline', () => nav.navigate('Plans',{initial:'installment'})],
    [tr("借还款","Loans"), 'swap-horizontal', () => nav.navigate('Plans',{initial:'loan'})],
    [tr("退款报销","Claims"), 'receipt-outline', () => nav.navigate('Claims')],
    [tr("订阅","Subscriptions"), 'repeat', () => nav.navigate('Plans',{initial:'subscription'})],
    [tr("投资持仓","Investments"), 'trending-up', () => nav.navigate('Portfolio')],
    [tr("年度预算","Annual budget"), 'pie-chart-outline', () => nav.navigate('Annual')],
    [tr("购物清单","Wishlist"), 'bag-handle-outline', () => nav.navigate('Wishes')],
    [tr("常用模板","Templates"), 'copy-outline', () => nav.navigate('Templates')],
  ] as const;
  async function pin() {
    const supported = await entryService?.pinWidget().catch(()=>false);
    if (!supported) Alert.alert(tr("添加快捷记账","Quick entry"), tr("请长按安卓桌面空白处，在「小组件」中找到台账，拖到桌面。","Long press the Android home screen, open Widgets and add the 台账 widget."));
  }
  return <Card padded={false} style={{paddingVertical:12}}>
    <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:16}}>
      <Text style={{fontWeight:'700',fontSize:16,color:p.text}}>{tr("记账工具","Tools")}</Text>
      <Pressable accessibilityRole="button" onPress={pin} style={{minHeight:40,flexDirection:'row',gap:5,alignItems:'center'}}>
        <Icon name="add-circle-outline" size={17} color={p.primary}/>
        <Text style={{fontSize:13,color:p.primary}}>{tr("添加桌面记账","Add widget")}</Text>
      </Pressable>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {tools.map(([name,icon,go])=><Pressable key={name} onPress={go} accessibilityRole="button"
        style={({pressed})=>({width:'25%',alignItems:'center',gap:5,paddingVertical:10,opacity:pressed?0.6:1})}>
        <IconCircle name={icon} color={p.primary} size={36}/>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{color:p.text,fontWeight:'500',fontSize:13}}>{displayLabel(name)}</Text>
      </Pressable>)}
    </View>
    <Pressable onPress={()=>nav.navigate('Memories')} accessibilityRole="button" style={({pressed})=>({
      marginHorizontal:14,marginTop:7,padding:13,borderRadius:15,backgroundColor:p.primarySoft,opacity:pressed?0.7:1,
      flexDirection:'row',alignItems:'center',gap:10})}>
      <Icon name="footsteps-outline" size={22} color={p.primary}/>
      <View style={{flex:1}}>
        <Text style={{color:p.text,fontWeight:'700',fontSize:15}}>{tr("这一年的足迹","Year in places")}</Text>
        <Text style={{fontSize:12,color:p.textSecondary,marginTop:3}}>{tr("常去的地方、消费习惯和照片回忆","Places, spending habits and photos")}</Text>
      </View>
      <Icon name="chevron-forward" color={p.primary} size={18}/>
    </Pressable>
    <Pressable accessibilityRole="button" onPress={()=>nav.navigate('DayDesk')}
      style={({pressed})=>({marginHorizontal:20,paddingTop:10,minHeight:56,flexDirection:'row',alignItems:'center',gap:10,opacity:pressed?0.6:1})}>
      <Icon name="ticket-outline" color={p.primary} size={21}/>
      <Text style={{color:p.text,fontSize:15,fontWeight:'700'}}>{tr('另一天','Another Day')}</Text>
      <Text style={{color:p.textSecondary,fontSize:12,flex:1}}>{tr('拼小票、剪出第三天、用回来','Tickets, spliced days & use days')}</Text>
      <Icon name="chevron-forward" color={p.primary} size={18}/>
    </Pressable>
  </Card>;
}
