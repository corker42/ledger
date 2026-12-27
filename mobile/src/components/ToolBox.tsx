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
    ['分期', 'card-outline', () => nav.navigate('Plans',{initial:'installment'})],
    ['借还款', 'swap-horizontal', () => nav.navigate('Plans',{initial:'loan'})],
    ['退款报销', 'receipt-outline', () => nav.navigate('Claims')],
    ['订阅', 'repeat', () => nav.navigate('Plans',{initial:'subscription'})],
    ['投资持仓', 'trending-up', () => nav.navigate('Portfolio')],
    ['年度预算', 'pie-chart-outline', () => nav.navigate('Annual')],
    ['购物清单', 'bag-handle-outline', () => nav.navigate('Wishes')],
    ['常用模板', 'copy-outline', () => nav.navigate('Templates')],
  ] as const;
  async function pin() {
    const supported = await entryService?.pinWidget().catch(()=>false);
    if (!supported) Alert.alert('添加快捷记账', '请长按安卓桌面空白处，在「小组件」中找到台账，拖到桌面。');
  }
  return <Card padded={false} style={{paddingVertical:12}}>
    <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:16}}>
      <Text style={{fontWeight:'700',fontSize:16,color:p.text}}>记账工具</Text>
      <Pressable accessibilityRole="button" onPress={pin} style={{minHeight:40,flexDirection:'row',gap:5,alignItems:'center'}}>
        <Icon name="add-circle-outline" size={17} color={p.primary}/>
        <Text style={{fontSize:13,color:p.primary}}>添加桌面记账</Text>
      </Pressable>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {tools.map(([name,icon,go])=><Pressable key={name} onPress={go} accessibilityRole="button"
        style={({pressed})=>({width:'25%',alignItems:'center',gap:5,paddingVertical:10,opacity:pressed?0.6:1})}>
        <IconCircle name={icon} color={p.primary} size={36}/>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{color:p.text,fontWeight:'500',fontSize:13}}>{name}</Text>
      </Pressable>)}
    </View>
    <Pressable onPress={()=>nav.navigate('Memories')} accessibilityRole="button" style={({pressed})=>({
      marginHorizontal:14,marginTop:7,padding:13,borderRadius:15,backgroundColor:p.primarySoft,opacity:pressed?0.7:1,
      flexDirection:'row',alignItems:'center',gap:10})}>
      <Icon name="footsteps-outline" size={22} color={p.primary}/>
      <View style={{flex:1}}>
        <Text style={{color:p.text,fontWeight:'700',fontSize:15}}>这一年的足迹</Text>
        <Text style={{fontSize:12,color:p.textSecondary,marginTop:3}}>常去的地方、消费习惯和照片回忆</Text>
      </View>
      <Icon name="chevron-forward" color={p.primary} size={18}/>
    </Pressable>
  </Card>;
}
