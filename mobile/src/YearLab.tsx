import React from 'react';
import {Text} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from './navigation/types';
import {t} from './i18n';
import {usePalette} from './store/AppContext';
import {Card,Button} from './components/ui';

export default function YearLab() {
  const p=usePalette();
  const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return <Card style={{gap:9}}>
    <Text style={{fontWeight:'700',fontSize:17,color:p.text}}>{t('试试问账 · 小禾的 2025','Try Ask · A year in Hangzhou')}</Text>
    <Text style={{color:p.textSecondary,lineHeight:20}}>{t('这 1,421 笔虚构流水仅供查看，与你的账本、账户和预算分开。','Explore 1,421 fictional entries. Your books, accounts and budgets stay separate.')}</Text>
    <Button variant="soft" title={t('看看江陵路午餐为什么变贵','Why did lunch on Jiangling Road cost more?')}
      onPress={()=>nav.navigate('Tabs',{screen:'Explore',params:{target:'demo',nonce:Date.now()}})}/>
  </Card>;
}
