import { t as tr } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Linking, PermissionsAndroid, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { usePalette } from '../store/AppContext';
import { selectPhotoPlace } from '../utils/attachments';
import { nowTimeStr } from '../utils/format';
import { Icon, Sheet } from './ui';

type Position = { latitude:number; longitude:number; accuracy:number; precise:boolean };
type PlaceService = {
  current():Promise<Position>;
  label(lat:number, lon:number):Promise<string|null>;
  cancel():void;
};
const service = requireOptionalNativeModule<PlaceService>('LedgerPlace');
const { ACCESS_FINE_LOCATION: fine, ACCESS_COARSE_LOCATION: coarse } = PermissionsAndroid.PERMISSIONS;

async function authorize(){
  if(await PermissionsAndroid.check(coarse) || await PermissionsAndroid.check(fine)) return 'granted';
  const result=await PermissionsAndroid.requestMultiple([coarse,fine]);
  return result[fine]==='granted' ? 'granted' : result[coarse];
}

type Props = {
  time:string; place:string; onCancel:()=>void; onSave:(time:string,place:string)=>void;
};
export function TimePlaceSheet({time,place,onSave,onCancel}:Props){
  const p=usePalette();
  const [clock,setClock]=useState(time);
  const [name,setName]=useState(place);
  const [message,setMessage]=useState('');
  const [help,setHelp]=useState(false);
  const [busy,setBusy]=useState(false);
  const serial=useRef(0);
  const pending=useRef(false);
  const input=useRef<React.ElementRef<typeof TextInput>>(null);
  const cancel=()=>{
    serial.current++;
    if(pending.current) service?.cancel();
    pending.current=false;
  };
  useEffect(()=>cancel,[]);
  const manual=(text:string)=>{
    cancel();setBusy(false);setMessage('');setHelp(false);setName(text);
  };
  const save=()=>{
    const t=clock.trim().replace('：',':').replace(/^(\d{1,2})(\d{2})$/,'$1:$2').replace(/^(\d):/,'0$1:');
    if(t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)){
      setMessage(tr('请用 24 小时制填写，例如 09:30', 'Enter a 24-hour time, e.g. 09:30')); input.current?.focus();return;
    }
    cancel(); onSave(t,name.trim());
  };
  const locate=async()=>{
    if(!service||pending.current)return;
    Keyboard.dismiss();
    const ticket=++serial.current;
    pending.current=true;
    setHelp(false); setBusy(true); setMessage(tr('等待系统定位，可以随时取消。', 'Finding your location. Cancel anytime.'));
    let timer:ReturnType<typeof setTimeout>|undefined;
    try {
      const permission=await authorize();
      if(ticket!==serial.current)return;
      if(permission!=='granted'){
        setHelp(permission==='never_ask_again');
        setMessage(tr('没有定位权限。可手动填地点，也可以留空记账。', 'Location access is off. Enter a place manually or leave it blank.'));return;
      }
      const pos=await service.current();
      if(ticket!==serial.current)return;
      const digits=pos.precise?5:2;
      const coordinates=pos.latitude.toFixed(digits)+', '+pos.longitude.toFixed(digits);
      setMessage(tr('正在查询地名…', 'Looking up the place…'));
      const timeout=new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),3200);});
      const label=await Promise.race([service.label(pos.latitude,pos.longitude).catch(()=>null),timeout]);
      if(ticket!==serial.current)return;
      if (!label) service.cancel();
      const value=label || coordinates;
      const setResult=()=>{
        if(ticket!==serial.current)return;
        setName(value);
        const accuracy=pos.precise && pos.accuracy>0 ? tr('约 ', 'About ')+Math.ceil(pos.accuracy)+tr(' 米', ' m') : tr('大致位置', 'Approximate location');
        setMessage((label ? tr('已获取地名', 'Place found') : tr('地名暂不可用，已填入坐标', 'Name unavailable. Coordinates added'))+' · '+accuracy+tr('，可直接修改。', '. You can edit this.'));
      };
      if(name.trim() && name!==value){
        setMessage('');
        Alert.alert(tr('替换原地点？', 'Replace this place?'),value,[{text:tr('保留原地点', 'Keep current'),style:'cancel'},{text:tr('替换', 'Replace'),onPress:setResult}]);
      }else setResult();
    }catch(err){
      if(ticket!==serial.current)return;
      const message=err instanceof Error ? err.message : '';
      setMessage(/定位|权限|信号/.test(message)?message:tr('暂时无法定位，可手动填写或稍后再试。', 'Location unavailable. Enter a place or try later.'));
    }finally{
      if(timer)clearTimeout(timer);
      if(ticket===serial.current){pending.current=false;setBusy(false);}
    }
  };
  const photo=async()=>{
    if(busy)return;
    const ticket=++serial.current;
    try{
      const coord=await selectPhotoPlace();
      if(coord && ticket===serial.current)Alert.alert(tr('使用照片的拍摄坐标？', 'Use the photo location?'),coord+tr('\n请确认拍摄地就是消费地。不会添加原图。', '\nConfirm that the photo was taken at the purchase location. The photo will not be attached.'),[
        {text:tr('取消', 'Cancel'),style:'cancel'},{text:tr('填入地点', 'Use place'),onPress:()=>{if(ticket===serial.current)manual(coord);}}]);
    }catch(e){if(ticket===serial.current)setMessage(e instanceof Error?e.message:tr('无法读取坐标，请手动填写。', 'Could not read the location. Enter a place.'));}
  };
  const field={backgroundColor:p.cardAlt,color:p.text,borderRadius:14,fontSize:16,minHeight:48,paddingHorizontal:14};
  return <Sheet visible title={tr('时间与地点', 'Time & place')} onClose={()=>{cancel();onCancel();}} right={
    <Pressable hitSlop={10} accessibilityRole="button" onPress={save}><Text style={{fontSize:16,color:p.primary,fontWeight:'700'}}>{tr('完成', 'Done')}</Text></Pressable>}>
    <View style={{paddingHorizontal:18,paddingTop:12,gap:12}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <Text style={{color:p.text,fontWeight:'600'}}>{tr('时间', 'Time')}</Text>
        <TextInput ref={input} style={{...field,flex:1,fontVariant:['tabular-nums']}} accessibilityLabel={tr('消费时间', 'Transaction time')}
          selectTextOnFocus value={clock} keyboardType="number-pad" onChangeText={v=>setClock(v.replace('：',':'))}
          onBlur={()=>{setClock(v=>v.replace(/^(\d{1,2})(\d{2})$/,'$1:$2').replace(/^(\d):/,'0$1:'));}}
          maxLength={5} placeholder="09:30" placeholderTextColor={p.textTertiary}/>
        <Pressable onPress={()=>setClock(nowTimeStr())} style={{padding:12}}><Text style={{color:p.primary,fontWeight:'600'}}>{tr('现在', 'Now')}</Text></Pressable>
      </View>
      <View style={{...field,flexDirection:'row',alignItems:'center',paddingRight:0}}>
        <Icon name="location-outline" size={18} color={p.textSecondary}/>
        <TextInput style={{flex:1,color:p.text,fontSize:15,paddingHorizontal:8,minHeight:48}} value={name}
          accessibilityLabel={tr('地点或门店', 'Place or store')} onChangeText={manual} placeholder={tr('地点或门店（选填）', 'Place or store (optional)')} placeholderTextColor={p.textTertiary} maxLength={160}/>
        {name ? <Pressable accessibilityRole="button" accessibilityLabel={tr('清除地点', 'Clear place')} onPress={()=>manual('')} style={{padding:13}}>
          <Icon name="close-circle" size={19} color={p.textSecondary}/></Pressable>:null}
      </View>
      {Platform.OS==='android' && service && <Pressable accessibilityRole="button"
        onPress={busy?()=>manual(name):locate} style={({pressed})=>({minHeight:48,alignItems:'center',justifyContent:'center',backgroundColor:p.primarySoft,
          flexDirection:'row',gap:8,borderRadius:14,opacity:pressed ? 0.68 : 1})}>
        {busy?<ActivityIndicator color={p.primary}/>:<Icon name="navigate-outline" size={18} color={p.primary}/>}
        <Text style={{fontWeight:'700',color:p.primary,fontSize:15}}>{busy?tr('取消定位', 'Cancel'):tr('使用当前位置', 'Use current location')}</Text>
      </Pressable>}
      <Text accessibilityLiveRegion="polite" style={{fontSize:13,lineHeight:20,color:p.textSecondary}}>{message ||
        tr('仅在点击后定位一次，系统查询地名可能联网。账单只保存你确认的文字。', 'Tapping the button requests your location once. The system may look up a place name online. Only the text you confirm is saved.')}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between'}}>
        <Pressable onPress={photo} disabled={busy} style={{paddingVertical:12}}><Text style={{color:p.primary}}>{tr('从原图读取拍摄坐标', 'Use photo coordinates')}</Text></Pressable>
        {help && <Pressable onPress={()=>Linking.openSettings().catch(()=>setMessage(tr('请在系统设置中打开定位权限。', 'Enable location access in system settings.')))} style={{paddingVertical:12}}><Text style={{color:p.primary}}>{tr('应用设置', 'App settings')}</Text></Pressable>}
      </View>
    </View>
  </Sheet>;
}

