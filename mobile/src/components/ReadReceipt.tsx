import { File, Paths } from 'expo-file-system';
import React, { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import * as Documents from 'expo-document-picker';
import * as Images from 'expo-image-picker';
import { usePalette } from '../store/AppContext';
import { Chip } from './ui';
import { entryService } from './WidgetEntryService';

// null 表示正在选择或识别，空串表示本次没有可用文字。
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
      if (!entryService) throw new Error('当前系统不支持自动识别，可直接输入或粘贴。');
      let text: string|null;
      if (kind==='voice') text=await entryService.dictate();
      else {
        if(kind==='camera' && !(await Images.requestCameraPermissionsAsync()).granted)
          throw new Error('未开启相机，可改选已有截图。');
        const result=kind==='camera' ? await Images.launchCameraAsync({mediaTypes:['images'],quality:0.85})
          : await Documents.getDocumentAsync({type:'image/*',multiple:false,copyToCacheDirectory:true});
        if (result.canceled) return;
        const uri=result.assets[0].uri;
        try {
          if(!alive.current)return;
          setMessage('正在本机读取文字…');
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
      setMessage(text===null ? '' : text?.trim() ? '请核对实付金额、日期和分类，再填入草稿。' : '没有识别到文字，可重拍或手输。');
    } catch (error) {
      if (alive.current) setMessage(error instanceof Error ? error.message : '无法识别，可以手动输入。');
    } finally {
      busy.current=false;
      if (alive.current) onText(output, fromImage);
    }
  }
  return <>
    <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
      <Chip label="截图" icon="image-outline" onPress={()=>read('image')}/>
      <Chip label="拍小票" icon="camera-outline" onPress={()=>read('camera')}/>
      <Chip label="语音" icon="mic-outline" onPress={()=>Alert.alert('系统语音输入','优先离线。手机的语音服务可能联网处理录音，请确认后继续。',[
        {text:'取消',style:'cancel'},{text:'继续',onPress:()=>read('voice')}])}/>
    </View>
    {!!message && <Text accessibilityLiveRegion="polite" style={{color:p.primary,fontSize:13}}>{message}</Text>}
  </>;
}
