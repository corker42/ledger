import { t, label } from '../i18n';
import { monthAbbr, entryCount } from '../utils/askLabels';
import React, { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { useApp } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { readYearbook, readMemories, type MemoryFilter } from '../repo/memories';
import { formatMoney } from '../utils/format';
import { Card, Chip, Icon, SectionHeader, Sheet, ProgressBar, Button } from '../components/ui';
import { AttachmentStrip } from '../components/Attachments';
import { MotionAmount } from '../components/MotionAmount';

type Pick = { title:string; filter:MemoryFilter };
export default function MemoriesScreen() {
  const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {palette:p,ledgerId,month,hideAmount}=useApp();
  const [year,setYear]=useState(month.slice(0,4));
  const [count,setCount]=useState(4);
  const [pick,setPick]=useState<Pick|null>(null);
  const [size,setSize]=useState(10);
  const q=useQuery(()=>readYearbook(ledgerId!,year),[year,ledgerId],!!ledgerId);
  const data=q.data?.year===year && q.data.ledgerId===ledgerId ? q.data:undefined;
  const info=data?.summary;
  const money=(n:number)=>hideAmount?'****':formatMoney(n,{symbol:true});
  const open=(title:string,filter:MemoryFilter)=>{setSize(10);setPick({title,filter});};
  const items=useQuery(async()=>({pick,ledgerId,rows:await readMemories(ledgerId!,year,pick!.filter,size)}),
    [pick,ledgerId,year,size],!!pick && !!ledgerId);
  const rows=items.data?.pick===pick && items.data?.ledgerId===ledgerId ? items.data.rows:undefined;
  const most=Math.max(1,...(data?.monthly??[]).map(m=>m.amount));
  const place=pick && 'place' in pick.filter?pick.filter.place:null;
  const launchMap=()=>place && Alert.alert(t('打开手机地图？','Open maps?'),t('仅将「'+place+'」交给地图应用搜索，不发送账单或金额。','Share “'+place+'” with your maps app? No entries or amounts will be sent.'),[
    {text:t('取消','Cancel'),style:'cancel'},{text:t('打开地图','Open map'),onPress:()=>Linking.openURL('geo:0,0?q='+encodeURIComponent(place))
      .catch(()=>Alert.alert(t('没有可用的地图应用，可在手机地图中搜索地点名称。','Could not open a maps app. Try searching manually.')))}]);
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{paddingHorizontal:16,height:56,alignItems:'center',flexDirection:'row',gap:12}}>
      <Pressable hitSlop={12} onPress={()=>nav.goBack()} accessibilityLabel={t('返回','Back')}><Icon name="chevron-back" size={24} color={p.text}/></Pressable>
      <Text style={{fontSize:18,fontWeight:'700',color:p.text,flex:1}}>{t('这一年的足迹','Year in review')}</Text>
      {[-1,1].map(d=><React.Fragment key={d}>
        {d===1 && <Text style={{color:p.text,fontWeight:'600'}}>{year}</Text>}
        <Pressable accessibilityLabel={d===1?t('下一年','Next year'):t('上一年','Previous year')} disabled={Number(year)+d<1900||Number(year)+d>2199}
          onPress={()=>{setYear(String(Number(year)+d));setCount(4);}} hitSlop={7} style={{paddingVertical:12}}>
          <Icon name={d===1?'chevron-forward':'chevron-back'} size={18} color={p.primary}/>
        </Pressable>
      </React.Fragment>)}
    </View>
    <ScrollView contentContainerStyle={{paddingHorizontal:16,gap:16,paddingBottom:52}}>
      {q.error?<Button title={t('读取失败，点此重试','Could not load. Retry')} onPress={q.reload}/>:
        !info||!data?<Text style={{color:p.textSecondary}}>{t('整理账单中…','Preparing entries…')}</Text>:!info.days?
        <Card><Text style={{color:p.textSecondary}}>{t('这一年还没有已入账的支出。试试切换年份。','No posted expenses this year. Try another year.')}</Text></Card>:<>
        <Card style={{gap:10}}>
          <Text style={{color:p.primary,fontSize:13}}>{year}{t(' 年 · ',' · ')}{info.days}{t(' 个消费日 · ',' spending days · ')}{info.places}{t(' 处记录地点',' places')}</Text>
          <MotionAmount value={money(info.amount)} style={{fontSize:31,color:p.text,fontWeight:'700',fontVariant:['tabular-nums']}}/>
          <Text style={{color:p.textSecondary,lineHeight:19,fontSize:13}}>{t('按实际流出统计，回款另记收入。点月份查看那段时间的账单。','Based on actual outflows. Refunds count as income. Tap a month to view entries.')}</Text>
          <View style={{flexDirection:'row',gap:4,marginTop:8}}>
            {Array.from({length:12},(_,i)=>{
              const key=year+'-'+String(i+1).padStart(2,'0');
              const m=data.monthly.find(v=>v.month===key);
              return <Pressable key={key} disabled={!m} onPress={()=>open(monthAbbr(i+1)+' · '+money(m!.amount),{month:key})}
                accessibilityLabel={monthAbbr(i+1)+' '+money(m?.amount??0)}
                style={{flex:1,height:94,justifyContent:'flex-end',alignItems:'center',gap:5}}>
                <View style={{width:'88%',maxWidth:28,borderRadius:4,height:m?Math.max(3,Math.round(m.amount/most*66)):0,
                  backgroundColor:m?.amount===most?p.primary:p.textSecondary,opacity:m?.amount===most?1:0.55}}/>
                <Text style={{fontSize:11,color:m?p.text:p.textTertiary}}>{i+1}</Text>
              </Pressable>;
            })}
          </View>
          <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
            <Chip label={t('周末 ','Weekends ')+money(info.weekends)} onPress={()=>open(t('周末的消费','Weekend spending'),{weekend:true})}/>
            <Chip label={t('带凭证 '+info.photos+' 笔','With receipts · '+info.photos)} icon="images-outline" onPress={()=>open(t('照片和发票','Photos and receipts'),{photos:true})}/>
          </View>
        </Card>
        <SectionHeader title={t('常去的地方','Frequent places')}/>
        <Card style={{gap:8}}>
          {data.places.length===0 && <Text style={{color:p.textSecondary}}>{t('在记账时填写地点或主动定位，回头就能按地点找账单。','Add a place to entries to find them by location later.')}</Text>}
          {data.places.slice(0,count).map(row=><Pressable key={row.place} onPress={()=>open(row.place,{place:row.place})}
            style={{flexDirection:'row',gap:12,alignItems:'center',paddingVertical:8}}>
            <Icon name="location-outline" size={22} color={p.primary}/>
            <View style={{flex:1,gap:2}}><Text numberOfLines={1} style={{color:p.text,fontWeight:'600'}}>{row.place}</Text>
            <Text style={{color:p.textSecondary,fontSize:12}}>{row.days}{t(' 天 · ',' days · ')}{entryCount(row.count)}</Text></View>
            <Text style={{fontWeight:'600',color:p.text}}>{money(row.amount)}</Text>
            <Icon name="chevron-forward" color={p.textTertiary} size={14}/>
          </Pressable>)}
          {count<data.places.length && <Button title={t('更多地点','More places')} variant="soft" onPress={()=>setCount(c=>c+12)}/>}
        </Card>
        <SectionHeader title={t('最常记的五类支出','Top five categories by days')}/>
        <Card style={{gap:14}}>
          {data.categories.map(row=><Pressable key={String(row.id)} style={{gap:8}}
            onPress={()=>open(label(row.name)+' · '+row.days+t(' 天',' days'),{category:row.id})}>
            <View style={{flexDirection:'row',gap:5}}>
              <Text numberOfLines={1} style={{flex:1,color:p.text}}>{label(row.name)} · {row.days}{t(' 天',' days')}</Text>
              <Text style={{color:p.textSecondary,fontSize:13}}>{t('每笔约 ','Avg ')}{money(Math.round(row.amount/row.count))}</Text>
            </View>
            <ProgressBar height={5} value={row.days/info.days} color={p.primary}/>
          </Pressable>)}
        </Card>
      </>}
    </ScrollView>
    <Sheet title={t('回看流水','Review entries')} visible={!!pick} onClose={()=>setPick(null)}>
      <View style={{padding:16,gap:14}}>
        <Text style={{color:p.primary,fontSize:17,fontWeight:'700'}}>{pick?.title}</Text>
        {place && <Button title={t('在手机地图中查看','View in maps')} icon="map-outline" variant="soft" onPress={launchMap}/>}
        {items.error?<Button title={t('读取失败，重试','Could not load. Retry')} onPress={items.reload}/>:!rows?.length?
          <Text style={{color:p.textSecondary}}>{rows?t('暂无符合条件的账单','No matching entries'):t('加载中…','Loading…')}</Text>:
          rows.slice(0,size).map(row=><Card key={row.id} style={{gap:7}} onPress={()=>{
            setPick(null);nav.navigate('TxDetail',{txId:row.id});
          }}>
            <Text style={{fontSize:12,color:p.textSecondary}}>{row.date} {row.time} · {label(row.category)}</Text>
            <Text style={{fontWeight:'700',fontSize:19,color:p.text}}>{money(row.amount)}</Text>
            {!hideAmount && !!row.note && <Text style={{color:p.text}}>{row.note}</Text>}
            {!hideAmount && !!row.place && <Text style={{color:p.textSecondary}}>{row.place}</Text>}
            {!hideAmount && row.attachments!=='[]' && <AttachmentStrip raw={row.attachments}/>}
          </Card>)}
        {rows && rows.length>size && <Button title={t('继续查看','Load more')} variant="soft" onPress={()=>setSize(n=>n+10)}/>}
      </View>
    </Sheet>
  </View>;
}
