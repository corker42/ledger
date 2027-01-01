import React, { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, AppState, Pressable, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { bookCurrency, t } from '../i18n';
import { useApp, usePalette } from '../store/AppContext';
import { Divider, Icon, IconCircle, Row, Sheet } from '../components/ui';
import { narrationLines } from './narration';
import type { ReadProps, Voice } from './ReadAloud';

const native = requireOptionalNativeModule<{
  reserve:()=>number;
  stop:()=>void;
  play:(ticket:number, id:Voice, english:boolean, symbols:string)=>Promise<boolean>;
}>('LedgerSpeech');
const voices = {
  suqing:['苏晴','Suqing'], linxi:['林溪','Linxi'], luchuan:['陆川','Luchuan'],
} as const;
const storageKey='ledger.mili.voice.v1';
async function preference():Promise<Voice> {
  const saved=await AsyncStorage.getItem(storageKey);
  return saved==='linxi'||saved==='luchuan'?saved:'suqing';
}

// One local playback owner. A newly pressed button takes over instead of queueing amounts.
let active:symbol|null=null;
let generation=0;
const subscribers=new Set<()=>void>();
function subscribe(listener:()=>void) {
  subscribers.add(listener);
  return ()=>{subscribers.delete(listener);};
}
function publish(owner:symbol|null) {
  active=owner;
  generation++;
  subscribers.forEach(listener=>listener());
}
function end(owner:symbol) {
  if (active!==owner) return;
  native?.stop();
  publish(null);
}

export function ReadAloud({reading,voice,fallback,compact=false}:ReadProps) {
  const {language,hideAmount,palette:p,ledgerId,version}=useApp();
  const currency=reading.currency??bookCurrency();
  const focused=useIsFocused();
  const owner=useRef(Symbol()).current;
  const selected=useSyncExternalStore(subscribe,()=>active===owner);
  const identity=JSON.stringify(reading);
  const enabled=focused && !hideAmount && !!native;
  useLayoutEffect(()=>{
    if (!enabled) return;
    const sub=AppState.addEventListener('change',next=>{if(next!=='active')end(owner);});
    const blur=AppState.addEventListener('blur',()=>end(owner));
    return ()=>{sub.remove();blur.remove();end(owner);};
  },[enabled,owner,identity,ledgerId,version,language,currency,voice]);
  if (!enabled) return fallback??null;
  async function play() {
    if (!native || AppState.currentState!=='active') return;
    if (active===owner) {end(owner);return;}
    if (active) end(active);
    publish(owner);
    const attempt=generation;
    try {
      const ticket=native.reserve();
      const id=voice??await preference();
      if (active!==owner || generation!==attempt) return;
      // The vocabulary is only loaded on first use.
      const {encodeSpeech}=require('./encode') as typeof import('./encode');
      const sequences=narrationLines(reading,currency,language).map(line=>encodeSpeech(line,language));
      await native.play(ticket,id,language==='en',JSON.stringify(sequences));
    } catch (err) {
      if (active!==owner || generation!==attempt) return;
      const code=(err as {code?:string})?.code;
      const message=code==='MUTED'?t('媒体音量为零。请调高音量后再试听。','Raise media volume and try again.')
        :code==='AUDIO_FOCUS'?t('声音通道正在使用，请稍后再试。','Audio is busy. Try again later.')
        :t('这次未能朗读，账本不受影响。','Could not play this summary. Your ledger is unchanged.');
      Alert.alert(t('离线朗读','Offline speech'),message);
    } finally {
      if (active===owner && generation===attempt) publish(null);
    }
  }
  const text=selected?t('停止','Stop'):voice?t('试听','Try'):t('朗读','Listen');
  const a11y=voice?text+' '+t(voices[voice][0],voices[voice][1]):selected?t('停止朗读','Stop reading'):t('朗读摘要','Read summary');
  const ink=selected?p.onPrimary:p.primary;
  return <Pressable onPress={play} accessibilityRole="button" accessibilityLabel={a11y}
    accessibilityState={{selected}} hitSlop={compact?0:4}
    style={({pressed})=>({minHeight:40,minWidth:40,justifyContent:'center',alignItems:'center',opacity:pressed?0.65:1})}>
    <View style={{backgroundColor:selected?p.primary:p.primarySoft,borderRadius:18,paddingHorizontal:compact?8:11,
      paddingVertical:7,flexDirection:'row',alignItems:'center',gap:5}}>
      <Icon name={selected?'stop':'volume-medium-outline'} size={compact?19:16} color={ink}/>
      {!compact && <Text style={{color:ink,fontWeight:'600',fontSize:13}}>{text}</Text>}
    </View>
  </Pressable>;
}

export function VoiceSettings() {
  const p=usePalette();
  const {hideAmount}=useApp();
  const [chosen,setChosen]=useState<Voice>('suqing');
  const [busy,setBusy]=useState(false);
  const [open,setOpen]=useState(false);
  const show=useCallback(async()=>{
    try {setChosen(await preference());setOpen(true);}
    catch {Alert.alert(t('无法读取音色设置','Could not load voice preference'));}
  },[]);
  if (!native) return null;
  async function choose(id:Voice) {
    if (busy) return;
    setBusy(true);
    try {
      if (active) end(active);
      await AsyncStorage.setItem(storageKey,id);
      setChosen(id);
    } catch {
      Alert.alert(t('音色未保存，请重试','Voice not saved. Please try again.'));
    } finally {setBusy(false);}
  }
  return <>
    <Row title={t('离线朗读','Offline speech')}
      subtitle={t('问账和另一天 · 选择音色','Ask and Another Day · Choose a voice')}
      left={<IconCircle name="volume-medium-outline" color={p.primary} size={34}/>}
      onPress={show} chevron/>
    <Divider style={{marginLeft:62}}/>
    <Sheet visible={open} title={t('离线朗读','Offline speech')} closeLabel={t('完成','Done')}
      onClose={()=>{if(active) end(active);setOpen(false);}}>
      {open&&<View style={{paddingHorizontal:20,paddingBottom:18,gap:10}}>
        <Text style={{color:p.textSecondary,fontSize:14,lineHeight:21}}>
          {t('在问账结果或行程票上点朗读，再点一次就停。只读摘要，不读商户和备注。','Tap Listen in Ask or on a pass. Tap again to stop. Merchant names and notes stay private.')}
        </Text>
        {(Object.keys(voices) as Voice[]).map(id=><View key={id} style={{flexDirection:'row',alignItems:'center',gap:12}}>
          <Pressable accessibilityRole="radio" accessibilityState={{checked:chosen===id,disabled:busy}}
            disabled={busy} onPress={()=>choose(id)}
            style={{flexDirection:'row',alignItems:'center',minHeight:52,flex:1,gap:12}}>
            <Icon name={chosen===id?'radio-button-on':'radio-button-off'} color={chosen===id?p.primary:p.textTertiary} size={20}/>
            <Text style={{color:p.text,fontSize:16,fontWeight:chosen===id?'700':'400'}}>{t(voices[id][0],voices[id][1])}</Text>
          </Pressable>
          <ReadAloud reading={{kind:'preview'}} voice={id}/>
        </View>)}
        <Text style={{color:p.textSecondary,fontSize:13,lineHeight:20}}>
          {hideAmount?t('金额已隐藏，朗读和试听已暂停。','Amounts are hidden. Speech and previews are paused.')
            :t('试听只播放一句话。隐藏金额、锁屏或离开应用会停播。','Previews play a short phrase. Hiding amounts, locking or leaving stops playback.')}
        </Text>
        <Text style={{color:p.textTertiary,fontSize:12}}>mili-tts  ·  Kevin Zhou  ·  Apache 2.0</Text>
      </View>}
    </Sheet>
  </>;
}
