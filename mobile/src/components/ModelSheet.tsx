import { t } from '../i18n';
import { modelNotice } from '../utils/askLabels';
import React, {useEffect,useRef,useState} from 'react';
import {Keyboard,Text,TextInput,View} from 'react-native';
import {fetch as expoFetch} from 'expo/fetch';
import {Button,Chip,Field,Sheet} from './ui';
import {useApp} from '../store/AppContext';
import {createModel, messageFor, ModelError, normalizeConfig, presets, probeText, type ModelConfig} from '../utils/model';

export default function ModelSheet({current,close,apply}:{
  current:ModelConfig|null; close:()=>void; apply:(next:ModelConfig|null)=>void;
}) {
  const {palette:p}=useApp();
  const [form,setForm]=useState<ModelConfig>(current??{baseUrl:presets[0].baseUrl,model:presets[0].model,apiKey:''});
  const [variant,setVariant]=useState(()=>current?(presets.find(p=>p.baseUrl===current.baseUrl)?.name??'自定义'):presets[0].name);
  const [status,setStatus]=useState('');
  const [testing,setTesting]=useState(false);
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  const local=form.baseUrl.trim().startsWith('http://127.0.0.1:');
  const text={fontSize:13,lineHeight:20,color:p.textSecondary};
  const field={borderRadius:14,backgroundColor:p.cardAlt,color:p.text,fontSize:15,paddingHorizontal:13,paddingVertical:11};
  const inputProps={editable:!testing,maxLength:256,autoCapitalize:'none' as const,
    autoCorrect:false,placeholderTextColor:p.textSecondary,style:field};
  function edit(next:ModelConfig) {
    setStatus('');
    setForm(next);
  }
  async function test() {
    if(active.current) return;
    Keyboard.dismiss();
    const controller=new AbortController();
    active.current=controller;
    setTesting(true);
    setStatus('');
    try {
      const result=await createModel(form,expoFetch).interpret({text:t(probeText,'How much budget is left?'),month:'2025-12',
        selection:{lens:'place'},vocabulary:[]},controller.signal);
      if (result.selection.lens!=='budget') throw new ModelError('已连接，但模型没有正确识别预算问题。');
      if (!controller.signal.aborted) setStatus(t('连接成功，模型正确识别了预算问题。','Connected. The model recognized the budget question.'));
    } catch(error) {
      if(!controller.signal.aborted) setStatus(modelNotice(messageFor(error)));
    } finally {
      active.current=null;
      if(!controller.signal.aborted) setTesting(false);
    }
  }
  function enable() {
    try {apply(normalizeConfig(form));} catch(error){setStatus(modelNotice(messageFor(error)));}
  }
  return <Sheet title={t('大模型接口','AI settings')} visible onClose={close}>
    <View style={{paddingHorizontal:20,paddingTop:16,gap:13}}>
      <View style={{flexDirection:'row',gap:7,flexWrap:'wrap'}}>
        {presets.map(item=><Chip key={item.name} label={item.name==='自定义'?t('自定义','Custom'):item.name==='本机服务'?t('本机服务','Local'):item.name} active={variant===item.name}
          onPress={()=>{if(!testing&&variant!==item.name){
            edit({baseUrl:item.baseUrl,model:item.model,apiKey:''});setVariant(item.name);
          }}}/>)}
      </View>
      <Field label={t('服务地址 · 兼容 Chat Completions','Endpoint · Chat Completions compatible')}>
        <TextInput {...inputProps} accessibilityLabel={t('服务地址','Endpoint')} keyboardType="url"
          placeholder="https://example.com/v1" value={form.baseUrl}
          onChangeText={baseUrl=>{setVariant('自定义');edit({...form,baseUrl,apiKey:''});}}/>
      </Field>
      <Field label={t('模型 ID','Model ID')}><TextInput {...inputProps} accessibilityLabel={t('模型 ID','Model ID')}
        value={form.model} placeholder={t('填写服务端的模型名称','Enter the model ID')} onChangeText={model=>edit({...form,model})}/></Field>
      {local?<Text style={text}>{t('需要设备本地服务，或用 USB 转发到电脑的 18764 端口。模型权重不在安装包里。','Run a local server on this device or forward port 18764 to your computer via USB. Model weights are not included.')}</Text>:
        <Field label={t('API Key · 更改地址时自动清空','API key · Cleared on address change')}><TextInput {...inputProps} accessibilityLabel="API Key"
          maxLength={512} secureTextEntry autoComplete="off" importantForAutofill="no"
          value={form.apiKey} placeholder={t('仅在本次前台会话中使用','Current foreground session only')} onChangeText={apiKey=>edit({...form,apiKey})}/></Field>}
      <Text style={text}>{t('启用后，问句原文、当前月份和视图类型会发送到上方地址。账单明细与筛选清单留在本机。请勿在问句里填写隐私信息。','When enabled, your exact question, selected month and view go to this endpoint. Ledger entries and filter lists stay on device. Leave private details out of questions.')}</Text>
      <Text style={text}>{t('测试只发固定预算问题。服务商可能计费。切到后台或关闭接口后，应用会清空密钥。','The test sends a preset budget question. Provider fees may apply. We clear the API key when the app goes into the background or AI is turned off.')}</Text>
      {!!status&&<Text accessibilityLiveRegion="polite" style={{...text,color:status.startsWith(t('连接成功','Connected'))?p.primary:p.warning}}>{status}</Text>}
      <View style={{flexDirection:'row',gap:10}}>
        <Button style={{flex:1}} variant="soft" title={t('测试连接','Test')} onPress={test} loading={testing}/>
        <Button style={{flex:1}} title={t('启用模型','Enable AI')} disabled={testing} onPress={enable}/>
      </View>
      {current&&<Button title={t('关闭接口，回到离线问账','Disable AI and work offline')} variant="ghost" onPress={()=>apply(null)}/>}
    </View>
  </Sheet>;
}
