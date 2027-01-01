import { t as tr } from '../i18n';
import { File, Paths } from 'expo-file-system';
import React, { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import * as Documents from 'expo-document-picker';
import * as Images from 'expo-image-picker';
import { usePalette } from '../store/AppContext';
import { Chip } from './ui';
import { entryService } from './WidgetEntryService';

export function ReadReceipt({ onText }: { onText:(text:string|null, fromImage:boolean)=>void }) {
  const p=usePalette();
  const [message,setMessage]=useState('');
  const busy=useRef(false);
  const alive=useRef(true);
  React.useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  async function read(kind:'voice'|'image'|'camera') {
    if (!alive.current || busy.current) return;
    busy.current=true;
    const fromImage = kind !== 'voice';
    let output = '';
    onText(null, fromImage);

    setMessage('');
    try {
      if (!entryService) throw new Error(tr('当前系统不支持自动识别，可直接输入或粘贴。', 'Scanning unavailable. Type or paste instead.'));
      let text: string|null;
      if (kind==='voice') text=await entryService.dictate();
      else {
        if(kind==='camera' && !(await Images.requestCameraPermissionsAsync()).granted)
          throw new Error(tr('未开启相机，可改选已有截图。', 'Camera access is off. Choose an existing image.'));
        const result=kind==='camera' ? await Images.launchCameraAsync({mediaTypes:['images'],quality:0.85})
          : await Documents.getDocumentAsync({type:'image/*',multiple:false,copyToCacheDirectory:true});
        if (result.canceled) return;
        const uri=result.assets[0].uri;
        try {
          if(!alive.current)return;
          setMessage(tr('正在本机读取文字…', 'Reading text on this device…'));
          text=await entryService.scanReceipt(uri);
        } finally {
          // The picker made a local copy. Never delete content provider originals or attached receipts.
          if (uri.startsWith(Paths.cache.uri.replace(/\/$/,'')+'/')) {
            try { const copy=new File(uri); if(copy.exists)copy.delete(); }
            catch { console.warn('识别缓存暂由系统清理'); }
          }
        }
      }
      if (!alive.current) return;
      output = text?.trim().slice(0,4096) ?? '';
      setMessage(text===null ? '' : text?.trim() ? tr('请核对实付金额、日期和分类，再填入草稿。', 'Check the amount, date and category before filling the draft.') : tr('没有识别到文字，可重拍或手输。', 'No text found. Try another photo or type manually.'));
    } catch (error) {
      if (alive.current) setMessage(error instanceof Error ? error.message : tr('无法识别，可以手动输入。', 'Recognition failed. Please type manually.'));
    } finally {
      busy.current=false;
      if (alive.current) onText(output, fromImage);
    }
  }
  return <>
    <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
      <Chip label={tr('截图', 'Image')} icon="image-outline" onPress={()=>read('image')}/>
      <Chip label={tr('拍小票', 'Camera')} icon="camera-outline" onPress={()=>read('camera')}/>
      <Chip label={tr('语音', 'Voice')} icon="mic-outline" onPress={()=>Alert.alert(tr('系统语音输入', 'Voice input'),tr('优先离线。手机的语音服务可能联网处理录音，请确认后继续。', 'Your phone will try offline recognition first. Its speech service may process audio online. Continue?'),[
        {text:tr('取消', 'Cancel'),style:'cancel'},{text:tr('继续', 'Continue'),onPress:()=>read('voice')}])}/>
    </View>
    {!!message && <Text accessibilityLiveRegion="polite" style={{color:p.primary,fontSize:13}}>{message}</Text>}
  </>;
}
