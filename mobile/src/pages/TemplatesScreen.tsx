import {currencyLabel} from '../i18n';
import { t as tr, label as displayName } from '../i18n';
import React, { useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AddTransactionSheet, { type AddTxPreset } from '../components/AddTransactionSheet';
import { CategoryPathPicker } from '../components/CategoryPathPicker';
import { parseTxAmount } from '../components/txActionsModel';
import { Button, Card, Chip, EmptyState, Icon, IconCircle, Input, Loading, Money, Segmented, Sheet } from '../components/ui';
import type { TxType } from '../db/types';
import { useQuery } from '../hooks/useQuery';
import { listAccounts } from '../repo/accounts';
import { listCategories } from '../repo/categories';
import { listTransactions } from '../repo/transactions';
import { listTemplates, needsRepair, removeTemplate, saveTemplate, templateDraft, templateFromTx,
  type EntryTemplate, type TemplateInput } from '../repo/templates';
import { useApp } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';

const typeLabels = () => ({expense:tr('支出', 'Expense'),income:tr('收入', 'Income'),transfer:tr('转账', 'Transfer')});
const blank:TemplateInput = {
  name:'',type:'expense',note:'',amount:0,account_id:null,to_account_id:null,category_id:null,
};

function TemplateEditor({start,id,ledgerId,close}:{
  start:TemplateInput;id?:number;ledgerId:number;close:()=>void;
}) {
  const {palette:p,refresh} = useApp();
  const [form,setForm] = useState(start);
  const [credit,setCredit]=useState(start.credited!=null?String(start.credited/100):'');
  const [amount,setAmount] = useState(start.amount ? String(start.amount/100) : '');
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const categories = useQuery(()=>listCategories(),[]);
  const accounts = useQuery(()=>listAccounts(),[]);
  const patch = (data:Partial<TemplateInput>)=>setForm(old=>({...old,...data}));
  const transfer = form.type==='transfer';
  const save = async () => {
    if(lock.current) return;
    const cents = amount.trim() ? parseTxAmount(amount) : 0;
    if (cents===null) return Alert.alert(tr('请填写有效金额，或留空', 'Enter a valid amount or leave it blank'));
    setBusy(true);
    lock.current=true;
    try {
      const credited = transfer && credit.trim() ? parseTxAmount(credit) : null;
      if (transfer && credit.trim() && !credited) throw Error(tr('请核对充值到账金额','Check the card credit'));
      await saveTemplate(ledgerId,{...form,amount:cents,credited},id);
      refresh();
      close();
    } catch(err) {
      lock.current=false;
      setBusy(false);
      Alert.alert(tr('保存失败', 'Could not save'),err instanceof Error ? err.message : tr('请检查模板内容', 'Check the template details'));
    }
  };
  const choose = (key:'account_id'|'to_account_id',label:string) =>
    <View style={{gap:6}}>
      <Text style={{...typography.caption,color:p.textSecondary}}>{label}</Text>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>
        {!transfer && <Chip label={tr('未指定', 'None')} active={form[key]===null} onPress={()=>patch({account_id:null})}/>}
        {accounts.data?.map(a=><Chip label={displayName(a.name)} key={a.id} active={form[key]===a.id} onPress={()=>patch({[key]:a.id})}/>)}
      </ScrollView>
      {form[key]!==null && accounts.data && !accounts.data.some(a=>a.id===form[key]) &&
        <Text style={{color:p.danger}}>{tr('原账户不可用，请重新选择。', 'Account unavailable. Choose another.')}</Text>}
    </View>;
  return <Sheet title={id?tr('编辑模板', 'Edit template'):tr('新建模板', 'New template')} visible onClose={()=>{if(!busy) close();}}>
    <View style={{padding:spacing.lg,gap:spacing.md}}>
      <Segmented<TxType> options={(['expense','income','transfer'] as const).map(value=>({value,label:typeLabels()[value]}))}
        value={form.type} onChange={type=>{if(type!==form.type) patch({type,category_id:null,to_account_id:null});}}/>
      <Input placeholder={tr('模板名，例如工作日早餐', 'Name, e.g. Breakfast')} value={form.name} onChangeText={name=>patch({name})}/>
      <Input placeholder={currencyLabel('金额（元），留空每次填写', 'Amount (CNY), optional')} keyboardType="decimal-pad" value={amount} onChangeText={setAmount}/>
      {transfer&&<Input placeholder={tr('充值到账额 · 普通转账留空','Card credit · blank for transfers')} keyboardType="decimal-pad" value={credit} onChangeText={setCredit}/>}
      {!transfer && <CategoryPathPicker categories={categories.data?.filter(c=>c.type===form.type) ?? []}
        value={form.category_id} onChange={category_id=>patch({category_id})}/>}
      {choose('account_id',transfer?tr('转出账户', 'From'):tr('账户', 'Account'))}
      {transfer && choose('to_account_id',tr('转入账户', 'To'))}
      <Input placeholder={tr('每次使用时带入的备注（选填）', 'Default note (optional)')} value={form.note} onChangeText={note=>patch({note})}/>
      {(accounts.error || categories.error) && <Button title={tr('账户或分类读取失败，重试', 'Retry accounts and categories')} variant="soft"
        onPress={()=>{accounts.reload();categories.reload();}}/>}
      <Button title={tr('保存模板', 'Save template')} disabled={busy || !accounts.data || !categories.data} loading={busy} onPress={save}/>
    </View>
  </Sheet>;
}

export default function TemplatesScreen() {
  const { ledgerId } = useApp();
  return ledgerId===null ? <Loading/> : <LedgerTemplates key={ledgerId} ledgerId={ledgerId}/>;
}

function LedgerTemplates({ledgerId}:{ledgerId:number}) {
  const {palette:p,hideAmount,refresh,ledgers} = useApp();
  const nav = useNavigation();
  const query = useQuery(()=>listTemplates(ledgerId),[ledgerId]);
  const recent = useQuery(()=>listTransactions({ledgerId,status:'done',limit:12}),[ledgerId]);
  const [editor,setEditor] = useState<{start:TemplateInput;id?:number}|null>(null);
  const [draft,setDraft] = useState<AddTxPreset|null>(null);
  const [message,setMessage] = useState('');
  const opening = useRef(false);
  const reveal = (go:()=>void) => {
    if(!hideAmount) return go();
    Alert.alert(tr('打开后将显示预填金额', 'Show the saved amount?'),tr('只在这次编辑或记账中显示。', 'It will only appear in this form.'),[
      {text:tr('取消', 'Cancel'),style:'cancel'},{text:tr('继续', 'Continue'),onPress:go},
    ]);
  };
  const apply = async (item:EntryTemplate) => {
    if(opening.current) return;
    opening.current=true;
    try {
      setDraft(await templateDraft(ledgerId,item.id));
      setMessage('');
    } catch {
      refresh();
      Alert.alert(tr('模板已变化', 'Template has changed'),tr('请检查分类和账户，修改模板后再记账。', 'Check or update the template category and account first.'));
    } finally { opening.current=false; }
  };
  const remove = (item:EntryTemplate) => Alert.alert(tr('删除模板？', 'Delete template?'),tr('以前记入的账单将保留。', 'Existing entries will be kept.'),[
    {text:tr('取消', 'Cancel'),style:'cancel'},
    {text:tr('删除', 'Delete'),style:'destructive',onPress:async()=>{
      try { await removeTemplate(ledgerId,item.id); refresh(); setMessage(tr('已删除模板', 'Template deleted')); }
      catch { Alert.alert(tr('删除失败，请重新核对', 'Could not delete. Check the template.')); }
    }},
  ]);
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{paddingHorizontal:spacing.lg,paddingVertical:6,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <Pressable accessibilityRole="button" accessibilityLabel={tr('返回', 'Back')} onPress={()=>nav.goBack()} style={{width:60,minHeight:44,justifyContent:'center'}}>
        <Icon name="chevron-back" color={p.text} size={24}/>
      </Pressable>
      <Text style={{...typography.heading,color:p.text}}>{tr('常用模板', 'Templates')}</Text>
      <Pressable accessibilityRole="button" onPress={()=>setEditor({start:blank})} style={{width:60,minHeight:44,alignItems:'flex-end',justifyContent:'center'}}>
        <Text style={{...typography.bodyStrong,color:p.primary}}>{tr('＋新建', '＋ New')}</Text>
      </Pressable>
    </View>
    {query.error ? <Button title={tr('加载模板失败，点击重试', 'Retry loading templates')} variant="soft" onPress={query.reload}/> :
    !query.data ? <Loading/> : <FlatList data={query.data} keyExtractor={item=>String(item.id)}
      contentContainerStyle={{padding:spacing.lg,paddingBottom:36}}
      ListHeaderComponent={<View style={{gap:spacing.md}}>
        {recent.error ? <Button title={tr('最近账单读取失败，重试', 'Retry recent entries')} variant="soft" onPress={recent.reload}/> :
         !!recent.data?.length && <>
          <Text style={{...typography.bodyStrong,color:p.text}}>{tr('从最近账单创建', 'Use a recent entry')}</Text>
          <ScrollView horizontal contentContainerStyle={{gap:10}} showsHorizontalScrollIndicator={false}>
            {recent.data.filter(tx=>!tx.fx_json).map(tx=><Card key={tx.id} style={{gap:6,width:126,padding:12}}
              onPress={()=>reveal(()=>setEditor({start:templateFromTx(tx)}))}>
              <Text style={{...typography.caption,color:p.textSecondary}} numberOfLines={1}>{tx.date.slice(5)} · {tx.credited!=null?tr('充值','Top up'):displayName(tx.category_name||typeLabels()[tx.type])}</Text>
              <Money cents={tx.amount} symbol type={tx.type} showSign/>
            </Card>)}
          </ScrollView>
          <Text style={{...typography.caption,color:p.textSecondary,lineHeight:19}}>
            {tr('只复制类型、金额、分类与账户。旧备注、位置和照片不带入。', 'Only type, amount, category and account carry over. Notes, location and photos stay private.')}
          </Text>
        </>}
        {!!message && <Text accessibilityLiveRegion="polite" style={{color:p.primary}}>{message}</Text>}
        <Text style={{...typography.bodyStrong,color:p.text}}>
          {displayName(ledgers.find(l=>l.id===ledgerId)?.name ?? '')} · {query.data.length} {tr('个模板', query.data.length === 1 ? 'template' : 'templates')}
        </Text>
      </View>}
      ListEmptyComponent={<EmptyState icon="bookmarks-outline" title={tr('保存常用的收支和转账', 'Save your usual entries')}
        desc={tr('下次轻点模板，用今天的日期打开记账草稿，确认后才会记入账本。', 'Tap a template to open a draft dated today. Confirm it before saving.')}
        action={tr('手动新建', 'Create a template')} onAction={()=>setEditor({start:blank})}/>}
      renderItem={({item})=>{
        const repair = needsRepair(item);
        const edit = () => reveal(()=>setEditor({start:item,id:item.id}));
        return <Card style={{marginTop:12,gap:6}}>
          <Pressable accessibilityRole="button" onPress={repair ? edit : ()=>reveal(()=>apply(item))}
            style={{flexDirection:'row',alignItems:'center',gap:9,minHeight:52}}>
            <IconCircle name={item.icon ?? (item.type==='transfer'?'swap-horizontal':'bookmark-outline')} color={p.primary} size={38}/>
            <View style={{flex:1,gap:4}}>
              <Text style={{...typography.bodyStrong,color:p.text}} numberOfLines={1}>{item.name}</Text>
              <Text style={{...typography.caption,color:repair?p.danger:p.textSecondary}} numberOfLines={2}>
                {repair?tr('请补充分类或账户', 'Check category or account'):[item.credited!=null?tr('充值','Top up'):typeLabels()[item.type],displayName(item.category_name ?? ''),displayName(item.account_name ?? ''),item.to_name && '→ '+displayName(item.to_name)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {item.amount ? <Money cents={item.amount} type={item.type} symbol/> :
              <Text style={{...typography.caption,color:p.textSecondary}}>{tr('金额待填', 'No amount yet')}</Text>}
          </Pressable>
          <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
            <Chip label={tr('删除', 'Delete')} onPress={()=>remove(item)} style={{minHeight:40}}/>
            <Chip label={tr('编辑', 'Edit')} onPress={edit} style={{minHeight:40}}/>
            <View style={{flex:1}}/>
            <Chip label={repair?tr('补充信息', 'Fix'):tr('记一笔', 'Use')} active onPress={repair?edit:()=>reveal(()=>apply(item))} style={{minHeight:40}}/>
          </View>
        </Card>;
      }}/>
    }
    {editor && <TemplateEditor ledgerId={ledgerId} {...editor} close={()=>setEditor(null)}/>}
    {draft && <AddTransactionSheet visible preset={draft} onClose={()=>setDraft(null)}
      onSaved={()=>setMessage(tr('已保存账单，模板保持原样', 'Entry saved. Template unchanged.'))}/>}
  </View>;
}
