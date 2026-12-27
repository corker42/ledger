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
  const launchMap=()=>place && Alert.alert('打开手机地图？','仅将「'+place+'」交给地图应用搜索，不发送账单或金额。',[
    {text:'取消',style:'cancel'},{text:'打开地图',onPress:()=>Linking.openURL('geo:0,0?q='+encodeURIComponent(place))
      .catch(()=>Alert.alert('没有可用的地图应用，可在手机地图中搜索地点名称。'))}]);
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{paddingHorizontal:16,height:56,alignItems:'center',flexDirection:'row',gap:12}}>
      <Pressable hitSlop={12} onPress={()=>nav.goBack()} accessibilityLabel="返回"><Icon name="chevron-back" size={24} color={p.text}/></Pressable>
      <Text style={{fontSize:18,fontWeight:'700',color:p.text,flex:1}}>这一年的足迹</Text>
      {[-1,1].map(d=><React.Fragment key={d}>
        {d===1 && <Text style={{color:p.text,fontWeight:'600'}}>{year}</Text>}
        <Pressable accessibilityLabel={d===1?'下一年':'上一年'} disabled={Number(year)+d<1900||Number(year)+d>2199}
          onPress={()=>{setYear(String(Number(year)+d));setCount(4);}} hitSlop={7} style={{paddingVertical:12}}>
          <Icon name={d===1?'chevron-forward':'chevron-back'} size={18} color={p.primary}/>
        </Pressable>
      </React.Fragment>)}
    </View>
    <ScrollView contentContainerStyle={{paddingHorizontal:16,gap:16,paddingBottom:52}}>
      {q.error?<Button title="读取失败，点此重试" onPress={q.reload}/>:
        !info||!data?<Text style={{color:p.textSecondary}}>整理账单中…</Text>:!info.days?
        <Card><Text style={{color:p.textSecondary}}>这一年还没有已入账的支出。试试切换年份。</Text></Card>:<>
        <Card style={{gap:10}}>
          <Text style={{color:p.primary,fontSize:13}}>{year} 年 · {info.days} 个消费日 · {info.places} 处记录地点</Text>
          <MotionAmount value={money(info.amount)} style={{fontSize:31,color:p.text,fontWeight:'700',fontVariant:['tabular-nums']}}/>
          <Text style={{color:p.textSecondary,lineHeight:19,fontSize:13}}>按实际流出统计，回款另记收入。点月份查看那段时间的账单。</Text>
          <View style={{flexDirection:'row',gap:4,marginTop:8}}>
            {Array.from({length:12},(_,i)=>{
              const key=year+'-'+String(i+1).padStart(2,'0');
              const m=data.monthly.find(v=>v.month===key);
              return <Pressable key={key} disabled={!m} onPress={()=>open((i+1)+' 月 · '+money(m!.amount),{month:key})}
                accessibilityLabel={(i+1)+'月 '+money(m?.amount??0)}
                style={{flex:1,height:94,justifyContent:'flex-end',alignItems:'center',gap:5}}>
                <View style={{width:'88%',maxWidth:28,borderRadius:4,height:m?Math.max(3,Math.round(m.amount/most*66)):0,
                  backgroundColor:m?.amount===most?p.primary:p.textSecondary,opacity:m?.amount===most?1:0.55}}/>
                <Text style={{fontSize:11,color:m?p.text:p.textTertiary}}>{i+1}</Text>
              </Pressable>;
            })}
          </View>
          <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
            <Chip label={'周末 '+money(info.weekends)} onPress={()=>open('周末的消费',{weekend:true})}/>
            <Chip label={'带凭证 '+info.photos+' 笔'} icon="images-outline" onPress={()=>open('照片和发票',{photos:true})}/>
          </View>
        </Card>
        <SectionHeader title="常去的地方"/>
        <Card style={{gap:8}}>
          {data.places.length===0 && <Text style={{color:p.textSecondary}}>在记账时填写地点或主动定位，回头就能按地点找账单。</Text>}
          {data.places.slice(0,count).map(row=><Pressable key={row.place} onPress={()=>open(row.place,{place:row.place})}
            style={{flexDirection:'row',gap:12,alignItems:'center',paddingVertical:8}}>
            <Icon name="location-outline" size={22} color={p.primary}/>
            <View style={{flex:1,gap:2}}><Text numberOfLines={1} style={{color:p.text,fontWeight:'600'}}>{row.place}</Text>
            <Text style={{color:p.textSecondary,fontSize:12}}>{row.days} 天 · {row.count} 笔</Text></View>
            <Text style={{fontWeight:'600',color:p.text}}>{money(row.amount)}</Text>
            <Icon name="chevron-forward" color={p.textTertiary} size={14}/>
          </Pressable>)}
          {count<data.places.length && <Button title="更多地点" variant="soft" onPress={()=>setCount(c=>c+12)}/>}
        </Card>
        <SectionHeader title="最常记的五类支出"/>
        <Card style={{gap:14}}>
          {data.categories.map(row=><Pressable key={String(row.id)} style={{gap:8}}
            onPress={()=>open(row.name+' · '+row.days+' 天',{category:row.id})}>
            <View style={{flexDirection:'row',gap:5}}>
              <Text numberOfLines={1} style={{flex:1,color:p.text}}>{row.name} · {row.days} 天</Text>
              <Text style={{color:p.textSecondary,fontSize:13}}>每笔约 {money(Math.round(row.amount/row.count))}</Text>
            </View>
            <ProgressBar height={5} value={row.days/info.days} color={p.primary}/>
          </Pressable>)}
        </Card>
      </>}
    </ScrollView>
    <Sheet title="回看流水" visible={!!pick} onClose={()=>setPick(null)}>
      <View style={{padding:16,gap:14}}>
        <Text style={{color:p.primary,fontSize:17,fontWeight:'700'}}>{pick?.title}</Text>
        {place && <Button title="在手机地图中查看" icon="map-outline" variant="soft" onPress={launchMap}/>}
        {items.error?<Button title="读取失败，重试" onPress={items.reload}/>:!rows?.length?
          <Text style={{color:p.textSecondary}}>{rows?'暂无符合条件的账单':'加载中…'}</Text>:
          rows.slice(0,size).map(row=><Card key={row.id} style={{gap:7}} onPress={()=>{
            setPick(null);nav.navigate('TxDetail',{txId:row.id});
          }}>
            <Text style={{fontSize:12,color:p.textSecondary}}>{row.date} {row.time} · {row.category}</Text>
            <Text style={{fontWeight:'700',fontSize:19,color:p.text}}>{money(row.amount)}</Text>
            {!hideAmount && !!row.note && <Text style={{color:p.text}}>{row.note}</Text>}
            {!hideAmount && !!row.place && <Text style={{color:p.textSecondary}}>{row.place}</Text>}
            {!hideAmount && row.attachments!=='[]' && <AttachmentStrip raw={row.attachments}/>}
          </Card>)}
        {rows && rows.length>size && <Button title="继续查看" variant="soft" onPress={()=>setSize(n=>n+10)}/>}
      </View>
    </Sheet>
  </View>;
}
