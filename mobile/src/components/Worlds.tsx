import React, { useRef, useState } from 'react';
import { Alert, Image, Pressable, Switch, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../store/AppContext';
import { WORLDS, THEMES, worldIndex } from '../theme/tokens';
import { accents, colorsFor, resolveDark, type Appearance } from '../theme/appearance';
import { illustration, petImage, village } from '../theme/illustrations';
import { Icon, Segmented, Sheet } from './ui';

type Tab='world'|'pet'|'accent';
export function WorldPicker({visible,onClose}:{visible:boolean;onClose:()=>void}){
  return visible ? <Picker onClose={onClose}/> : null;
}

function Picker({onClose}:{onClose:()=>void}){
  const {themeId,pet,motion,accent,applyAppearance,palette:p,themeMode}=useApp();
  const {height}=useWindowDimensions();
  const [draft,setDraft]=useState<Appearance>({themeId,pet,motion,accent});
  const [tab,setTab]=useState<Tab>('world');
  const [plain,setPlain]=useState(!WORLDS.some(w=>w.id===themeId));
  const saving=useRef(false);
  const world=WORLDS.find(w=>w.id===draft.themeId);
  const i=worldIndex(draft.themeId);
  const petIndex=draft.pet==='off' ? -1 : worldIndex(draft.pet);
  const name=THEMES.find(t=>t.id===draft.themeId)?.name;
  const dark=resolveDark(draft.themeId,themeMode,useColorScheme()==='dark');
  const preview=colorsFor(draft,dark);
  const winter=draft.themeId==='christmas';
  const change=(patch:Partial<Appearance>)=>{if(!saving.current)setDraft(s=>({...s,...patch}));};
  const save=async()=>{
    if(saving.current)return;
    saving.current=true;
    try {await applyAppearance(draft);onClose();}
    catch {saving.current=false;Alert.alert('没有保存成功','设置保持原样，请再试一次。');}
  };
  const border=(selected:boolean)=>({borderRadius:16,borderColor:selected?p.primary:p.border,
    borderWidth:1.5,backgroundColor:selected?p.primarySoft:p.card});
  return <Sheet visible fixedHeight={Math.min(704,Math.floor(height*0.87))} title="主题与宠物" onClose={()=>{if(!saving.current)onClose();}} right={
    <Pressable onPress={save} accessibilityRole="button" hitSlop={10}>
      <Text style={{color:p.primary,fontWeight:'700',fontSize:16}}>保存</Text>
    </Pressable>}>
    <View style={{padding:16,gap:14}}>
      <LinearGradient colors={[world?.sky??preview.cardAlt,preview.bg]}
        style={{overflow:'hidden',borderRadius:20,padding:16,minHeight:122,justifyContent:'center',gap:9}}>
        {winter && <Image source={village} resizeMode="cover" style={{position:'absolute',width:'112%',height:'135%'}}/>}
        {petIndex>=0 && <Image source={petImage(petIndex)} resizeMode="contain"
          style={{position:'absolute',right:12,bottom:5,width:106,height:106}}/>}
        <Text style={{color:preview.text,fontWeight:'700',fontSize:18,width:'68%'}} numberOfLines={1}>
          {name} · {WORLDS[petIndex]?.pet ?? '不显示宠物'}
        </Text>
        <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
          <View style={{paddingHorizontal:14,paddingVertical:8,borderRadius:24,backgroundColor:preview.primary}}>
            <Text style={{fontSize:14,fontWeight:'700',color:preview.onPrimary}}>＋ 记一笔</Text>
          </View>
          {(['meal','home'] as const).map(n=><Image key={n} source={illustration(i,n)} style={{width:27,height:27}} resizeMode="contain"/>)}
        </View>
      </LinearGradient>
      <Segmented<Tab> value={tab} onChange={setTab} options={[
        {value:'world',label:'主题'},{value:'pet',label:'宠物'},{value:'accent',label:'强调色'}]}/>
      <Text style={{fontSize:13,lineHeight:20,color:p.textSecondary}}>{
        tab==='world'?'换背景和图标，保留你的伙伴。':tab==='pet'?'点一下打招呼，横向抚摸或长按试试。':'只改按钮和选中颜色，保留主题与宠物。'
      }</Text>
      {tab==='world' && <>
        <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:10}}>
          {[4,0,1,2,3].map(k=>{
            const w=WORLDS[k], active=w.id===draft.themeId;
            return <Pressable key={w.id} accessibilityRole="button" accessibilityState={{selected:active}}
              accessibilityLabel={w.name} onPress={()=>change({themeId:w.id})}
              style={{...border(active),width:k===4?'100%':'48.6%',overflow:'hidden'}}>
              <LinearGradient colors={[w.sky,w.bg]} style={{padding:12,height:k===4?70:91,justifyContent:'space-between'}}>
                {k===4 && <Image source={village} resizeMode="stretch" style={{position:'absolute',width:'100%',height:'100%'}}/>}
                <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
                  <Text style={{fontSize:15,color:w.text,fontWeight:'700'}}>{w.name}</Text>
                  {active && <Icon name="checkmark-circle" size={17} color={w.accent}/>}
                </View>
                {k===4?<Text style={{fontSize:12,color:w.accent}}>节日限定</Text>:
                  <View style={{flexDirection:'row',gap:8}}>{(['meal','home'] as const).map(n=>
                    <Image key={n} source={illustration(k,n)} resizeMode="contain" style={{width:36,height:36}}/>)}</View>}
              </LinearGradient>
            </Pressable>;
          })}
        </View>
        <Pressable accessibilityRole="button" onPress={()=>setPlain(v=>!v)} style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:8}}>
          <Text style={{fontWeight:'600',color:p.text}}>纯色主题</Text>
          <Icon name={plain?'chevron-up':'chevron-down'} size={16} color={p.textSecondary}/>
        </Pressable>
        {plain && <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>{THEMES.slice(WORLDS.length).map(t=>
          <Pressable onPress={()=>change({themeId:t.id})} key={t.id} accessibilityRole="button"
            style={{...border(t.id===draft.themeId),minHeight:44,justifyContent:'center',paddingHorizontal:14}}>
            <Text style={{color:p.text}}>{t.name}主题{t.id===draft.themeId?' ✓':''}</Text>
          </Pressable>)}</View>}
      </>}
      {tab==='pet' && <>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,justifyContent:'space-between'}}>
          {[...WORLDS.map(w=>w.id),'off' as const].map((id,k)=>{
            const active=draft.pet===id;
            return <Pressable key={id} onPress={()=>change({pet:id})} accessibilityRole="button" accessibilityState={{selected:active}}
              style={{...border(active),width:'31%',alignItems:'center',gap:4,paddingVertical:9}}>
              {id==='off'?<View style={{height:65,justifyContent:'center'}}><Icon name="eye-off-outline" color={p.textSecondary} size={26}/></View>:
                <Image source={petImage(k)} resizeMode="contain" style={{width:'90%',height:65}}/>}
              <Text style={{color:active?p.primary:p.text,fontWeight:'600'}}>{WORLDS[k]?.pet??'隐藏宠物'}{active?' ✓':''}</Text>
            </Pressable>;
          })}
        </View>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
          <Text style={{fontSize:15,color:p.text}}>播放宠物和场景动画</Text>
          <Switch accessibilityLabel="播放宠物和场景动画" value={draft.motion} onValueChange={v=>change({motion:v})}
            trackColor={{true:p.primary,false:p.border}}/>
        </View>
      </>}
      {tab==='accent' && <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:10}}>
        {[{id:'default' as const,name:'主题原色'},...accents].map(a=>{
          const selected=draft.accent===a.id;
          const sample=colorsFor({...draft,accent:a.id},dark);
          return <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={a.name+'强调色'} accessibilityState={{selected}}
            onPress={()=>change({accent:a.id})} style={{...border(selected),width:a.id==='default'?'100%':'48.6%',minHeight:52,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:9}}>
            <View style={{width:23,height:23,borderRadius:12,backgroundColor:sample.primary,borderWidth:1,borderColor:p.border}}/>
            <Text style={{fontSize:15,fontWeight:'600',color:p.text,flex:1}}>{a.name}</Text>
            {selected && <Icon name="checkmark" size={18} color={p.primary}/>}
          </Pressable>;
        })}
      </View>}
    </View>
  </Sheet>;
}

