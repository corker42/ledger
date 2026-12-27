import React, { useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Keepsake } from '../components/Companion';
import { Button, Card, Icon, Loading, ProgressBar } from '../components/ui';
import { useMotion } from '../hooks/useMotion';
import { useQuery } from '../hooks/useQuery';
import { equipMemento, MEMENTOS, readCompanionBook, type Memento } from '../repo/companionBook';
import { useApp } from '../store/AppContext';
import { petImage } from '../theme/illustrations';
import { radius, spacing, typography, WORLDS, worldIndex } from '../theme/tokens';

export default function CompanionBookScreen() {
  const { palette:p, ledgerId, ledgers, pet, refresh } = useApp();
  const nav = useNavigation();
  const motion = useMotion();
  const index = pet==='off' ? -1 : worldIndex(pet);
  const ledger = ledgers.find(l=>l.id===ledgerId);
  const query = useQuery(()=>ledgerId ? readCompanionBook(ledgerId) : Promise.resolve(null),[ledgerId]);
  const book = query.data?.ledgerId===ledgerId ? query.data : null;
  const [updating,setUpdating] = useState(false);
  const lock = useRef(false);
  const [message,setMessage] = useState('');

  const choose = async (item:Memento) => {
    if (!ledgerId || !book || lock.current || item.days>book.days) return;
    lock.current = true;
    setUpdating(true);
    try {
      const remove = item.id===book.equipped?.id;
      await equipMemento(ledgerId,remove ? null : item.id);
      setMessage(remove ? '已取下纪念章' : '已佩戴「'+item.title+'」');
    } catch {
      Alert.alert('未能更换纪念章','请核对当前账本的记录天数，再试一次。');
    } finally {
      refresh();
      setUpdating(false);
      lock.current=false;
    }
  };

  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{paddingHorizontal:spacing.lg,paddingVertical:6,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={()=>nav.goBack()}
        style={{width:48,minHeight:44,justifyContent:'center'}}>
        <Icon name="chevron-back" color={p.text} size={24}/>
      </Pressable>
      <Text style={{...typography.heading,color:p.text}}>陪伴纪念册</Text>
      <View style={{width:48}}/>
    </View>
    {query.error ? <Button title="读取失败，点击重试" variant="soft" onPress={query.reload}/> :
     !book ? <Loading/> : <ScrollView contentContainerStyle={{padding:spacing.lg,gap:spacing.lg,paddingBottom:40}}>
      <Card style={{gap:spacing.md}}>
        <Text numberOfLines={1} style={{...typography.caption,color:p.textSecondary}}>
          {ledger?.name} · {book.first ? '从 '+book.first+' 开始' : '等待第一篇记录'}
        </Text>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <View style={{flex:1,gap:6}}>
            <Text style={{...typography.bodyStrong,color:p.primary}}>
              {index>=0 && WORLDS[index].pet+' · '}{book.stage}
            </Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{fontWeight:'700',fontSize:34,color:p.text,fontVariant:['tabular-nums']}}>
              {book.days}<Text style={{fontSize:15}}> 天记录</Text>
            </Text>
            <Text style={{...typography.caption,color:p.textSecondary}}>
              {book.next ? '再记录 '+(book.next.days-book.days)+' 天，解锁'+book.next.title : '六枚纪念章都收齐了'}
            </Text>
          </View>
          {index>=0 ? <View style={{width:100,height:100}}>
            <Image source={petImage(index)} resizeMode="contain" fadeDuration={0} style={{width:100,height:100}}/>
            {book.equipped && <View style={{position:'absolute',top:-6,right:-3}}>
              <Keepsake item={book.equipped} key={book.equipped.id} size={30} animate={motion}/>
            </View>}
          </View> : <Icon name="book-outline" color={p.primary} size={54}/>}
        </View>
        <ProgressBar value={book.next ? book.days/book.next.days : 1} height={6} color={p.primary}/>
        <View style={{flexDirection:'row',gap:8}}>
          {[['用过的分类',book.categories],['正结余月份',book.positiveMonths],['收藏纪念章',book.unlocked.length+'/6']].map(([label,n])=>
            <View key={label} style={{flex:1,gap:4}}>
              <Text style={{...typography.micro,color:p.textSecondary}}>{label}</Text>
              <Text style={{...typography.heading,color:p.text}}>{n}</Text>
            </View>)}
        </View>
      </Card>

      <View style={{gap:6}}>
        <Text style={{...typography.heading,color:p.text}}>纪念章</Text>
        <Text style={{...typography.caption,lineHeight:19,color:p.textSecondary}}>
          点亮后轻触佩戴，再点一次取下。{pet==='off'?'宠物已隐藏，恢复显示后可在首页看到。':'佩戴的纪念章会出现在首页伙伴身旁。'}
        </Text>
      </View>
      <View style={{gap:spacing.sm}}>
        {[0,3].map(offset=>
          <View key={offset} style={{flexDirection:'row',gap:spacing.sm}}>
            {MEMENTOS.slice(offset,offset+3).map(item=>{
              const active = item.id === book.equipped?.id;
              const locked = item.days>book.days;
              const disabled = locked || updating;
              return <Pressable key={item.id} accessibilityRole="button"
                accessibilityState={{selected:active,disabled}}
                accessibilityLabel={item.title+(locked?'，累计记录 '+item.days+' 天解锁':active?'，点击取下':'，点击佩戴')}
                disabled={disabled} onPress={()=>choose(item)}
                style={({pressed})=>({flex:1,paddingVertical:15,alignItems:'center',gap:8,
                  borderRadius:radius.lg,borderWidth:1,borderColor:active?p.primary:p.border,
                  backgroundColor:active?p.primarySoft:p.card,opacity:pressed?0.78:1})}>
                <View style={{opacity:locked?0.42:1}}>
                  <Keepsake item={item} size={52} animate={active && motion}/>
                </View>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{...typography.bodyStrong,color:active?p.primary:p.text}}>{item.title}</Text>
                <View style={{flexDirection:'row',alignItems:'center',gap:3}}>
                  <Icon name={locked?'lock-closed-outline':active?'checkmark-circle':'checkmark'} color={active?p.primary:p.textSecondary} size={13}/>
                  <Text style={{...typography.micro,color:active?p.primary:p.textSecondary}}>
                    {active?'已佩戴':locked?item.days+' 天解锁':item.days+' 天'}
                  </Text>
                </View>
              </Pressable>;
            })}
          </View>
        )}
      </View>
      {message && <Text accessibilityLiveRegion="polite" style={{...typography.bodyStrong,color:p.primary}}>{message}</Text>}
      <Text style={{...typography.caption,lineHeight:20,color:p.textSecondary}}>
        每个有已入账记录的日期算一天，补记也算。无需连续打卡，金额大小不影响进度。只统计本账本截至今天的记录，删除或撤回账单后按实际天数重新计算。
      </Text>
    </ScrollView>}
  </View>;
}
