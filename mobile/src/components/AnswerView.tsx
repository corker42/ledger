import { t, label, currencySign } from '../i18n';
import { monthAbbr, entryCount } from '../utils/askLabels';
import React, {useMemo, useState} from 'react';
import {Alert, Pressable, Text, View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import type {ElementNode} from '@openuidev/lang-core';
import {useApp} from '../store/AppContext';
import {childrenOf, compose, estimate, type AnswerData} from '../utils/answer';
import {formatMoney, shiftMonth} from '../utils/format';
import type {Selection} from '../utils/explore';
import {Button, Card, Chip, Icon, ProgressBar} from './ui';
import {MotionAmount} from './MotionAmount';
import SpendingAtlas from './SpendingAtlas';
import PlaceLens from './PlaceLens';
import {ReadAloud} from '../speech/ReadAloud';

const pct = (n:number,base:number) => base ? (n*100/base).toFixed(1)+'%' : '—';

export default function AnswerView({data,selection,select,demo,trial=false}:{
  data:AnswerData;selection:Selection;select:(next:Selection,period?:string)=>void;demo:boolean;trial?:boolean;
}) {
  const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {palette:p,hideAmount,setMonth}=useApp();
  const [limit,setLimit]=useState(5);
  const [visible,setVisible]=useState(5);
  const [reviewPrior,setReviewPrior]=useState(false);
  const [offset,setOffset]=useState(0);
  const view=useMemo(()=>{
    try {return compose(data,selection,limit);}
    catch (e) {return e instanceof Error ? e : new Error('请切换月份或重新提问。');}
  },[selection,data,limit]);
  if(view instanceof Error) return <Card><Text style={{color:p.warning}}>{t('无法显示分析。'+view.message,'Could not calculate this view. Check the entries or change months.')}</Text></Card>;
  const {rows,groups,blocks,by,previous,increase,decrease}=view;
  const {lens,place,category}=selection;
  const review=reviewPrior&&previous.length?previous:rows;
  const money=(amount:number)=>hideAmount?'••••':formatMoney(amount,{symbol:true,currency:data.displayCurrency});
  const signed=(amount:number)=>formatMoney(amount,{symbol:true,sign:true,currency:data.displayCurrency});
  const secondary={color:p.textSecondary,fontSize:13,lineHeight:20};
  const title={color:p.text,fontWeight:'700' as const,fontSize:17};
  const amountStyle={color:p.text,fontSize:15,fontWeight:'600' as const};
  const prev=shiftMonth(data.month,-1);
  const earlier=monthAbbr(Number(prev.slice(5)));
  const focusPlace=(placeName:string)=>select({...selection,lens:'category',place:placeName});
  const focusGroup=(name:string)=>by==='place'?focusPlace(name):select({lens:lens==='change'?'drivers':'place',category:name,place,exactCategory:true});
  function render(node:ElementNode){
    const attr=node.props;
    switch(node.typeName) {
      case 'Balance': {
        const n=Number(attr.spent), last=Number(attr.last), diff=n-last;
        const delta=diff===0?t('持平','No change'):(diff>0?t('多花 ','Up '):t('少花 ','Down '))+money(Math.abs(diff));
        const compare=!previous.length?t('上月没有同范围的支出记录','No matching expenses last month')
          :!rows.length?t('本月没有同范围的支出记录','No matching expenses this month'):hideAmount?t('与 '+earlier+' 对比','Compared to '+earlier):t('比 '+earlier+' '+delta,delta+' vs '+earlier);
        return <View style={{gap:5}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
            <Text style={{...secondary, flexShrink:1}}>{place||category||selection.coffee?t('筛选后支出','Filtered spend'):t('当月支出','Spending')} · {entryCount(Number(attr.entries))}</Text>
            <View style={{flex:1}}/>
            <ReadAloud fallback={<Text style={{...secondary,color:p.primary}}>{t('本机分析','On device')}</Text>}
              reading={{kind:'summary',metric:'expense',value:n,month:data.month,trial,demo,
              currency:data.displayCurrency,filtered:lens!=='budget'&&!!(category||place||selection.coffee),
              empty:!rows.length,comparison:previous.length?last:undefined}}/>
          </View>
          <MotionAmount value={money(n)} style={{fontSize:36,fontWeight:'700',color:p.text,letterSpacing:-0.5,fontVariant:['tabular-nums']}}/>
          <Text style={secondary}>{compare}</Text>
          {last>0 && increase && !hideAmount ? <Text style={{...secondary,color:p.expense}}>{t('增加最多','Biggest rise')} · {label(increase.name)}  {signed(increase.amount-increase.before)}</Text>:null}
          {last>0 && decrease && !hideAmount ? <Text style={{...secondary,color:p.income}}>{t('减少最多','Biggest drop')} · {label(decrease.name)}  {signed(decrease.amount-decrease.before)}</Text>:null}
        </View>;
      }
      case 'Drivers': {
        const count=Number(attr.count), before=Number(attr.beforeCount);
        const volume=Number(attr.countEffect), average=Number(attr.meanEffect);
        const comparable=count>0 && before>0;
        const headline=hideAmount || !comparable?t('笔数与单笔均额','Purchases and average spend')
          :volume+average===0?(volume===0?t('支出持平','Spending stayed flat'):t('两项变化相互抵消','The two effects cancel out'))
          :Math.abs(volume)===Math.abs(average)?t('两项影响相当','Both factors matter equally')
          :Math.abs(volume)>Math.abs(average)?t('笔数变化影响更大','Purchase count mattered more'):t('单笔均额变化影响更大','Average spend mattered more');
        const periods=[
          {label:earlier,entries:before,mean:Number(attr.beforeMean)},
          {label:monthAbbr(Number(data.month.slice(5))),entries:count,mean:Number(attr.mean)},
        ];
        return <Card style={{gap:9}}>
          <Text style={title}>{headline}</Text>
          <View style={{flexDirection:'row',gap:12}}>
            {periods.map(item=><View key={item.label} style={{flex:1,gap:4}}>
              <Text style={secondary}>{item.label} · {entryCount(item.entries)}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={amountStyle}>
                {item.entries?money(item.mean)+t(' / 笔',' each'):t('暂无均额','No average')}
              </Text>
            </View>)}
          </View>
          {!comparable?<Text style={secondary}>{t('两个月都要有支出记录才能拆分变化。','Add expenses in both months to compare them.')}</Text>
            :!hideAmount && <>
              <View style={{height:1,backgroundColor:p.divider}}/>
              {[{label:t('笔数变化','Purchase count'),value:volume},{label:t('单笔均额变化','Average spend'),value:average}].map(item=>
                <View key={item.label} style={{flexDirection:'row',gap:10,alignItems:'center'}}>
                  <Text style={secondary}>{item.label}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{...amountStyle,flex:1,textAlign:'right',
                    color:item.value>0?p.expense:item.value<0?p.income:p.text}}>{signed(item.value)}</Text>
                </View>)}
              <Text style={{...amountStyle,color:p.primary}}>{t('合计变化 ','Total change ')}{signed(volume+average)}</Text>
              <Text style={secondary}>{t('先按上月均额换算本月笔数，剩余差额计入均额变化。每笔购买内容可能不同。','We apply last month’s average to this month’s purchase count. The remaining change comes from the average per purchase. Items can vary.')}</Text>
            </>}
        </Card>;
      }
      case 'Nearby':return place?<PlaceLens place={place}/>:null;
      case 'MapPanel':return <SpendingAtlas demo={demo} money={money} select={focusPlace} pins={childrenOf(attr.pins).map(pin=>{
        const g=groups[Number(pin.props.index)];
        return {name:g.name,amount:Number(pin.props.amount),count:g.count};
      })}/>;
      case 'Forecast': {
        const cap=Number(attr.limit),spent=Number(attr.spent);
        const trial=estimate(cap,spent,offset);
        return <Card style={{gap:13}}>
          <Text style={title}>{cap?t('总预算还剩多少？','How much is left?'):t('试一个月度预算','Try a monthly budget')}</Text>
          <Text style={secondary}>{cap?t('可用总额 ','Budget ')+money(cap)+t('，含已结转金额',' including rollover'):t('当月没有总预算，先用已花金额作为起点。','No budget set. Starting with the amount spent.')}</Text>
          <ProgressBar value={hideAmount?0:Math.min(1,spent/Math.max(1,trial.cap))} height={9}
            color={spent>trial.cap?p.expense:p.primary}/>
          <View style={{flexDirection:'row',gap:12}}>
            <View style={{flex:1,gap:4}}><Text style={secondary}>{t('试算额度','Trial budget')}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={title}>{money(trial.cap)}</Text></View>
            <View style={{flex:1,gap:4}}><Text style={secondary}>{trial.left<0?t('超出','Over by'):t('可余','Left')}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{...title,color:trial.left<0?p.expense:p.primary}}>{money(Math.abs(trial.left))}</Text></View>
          </View>
          <View style={{flexDirection:'row',gap:7}}>
            {[-10000,0,10000].map(x=><Pressable accessibilityRole="button" key={x}
              onPress={()=>setOffset(x?Math.min(Number.MAX_SAFE_INTEGER-(cap||spent),Math.max(-(cap||spent),offset+x)):0)}
              style={{backgroundColor:p.primarySoft,paddingVertical:12,flex:1,borderRadius:14,alignItems:'center'}}>
              <Text style={{color:p.primary,fontWeight:'600'}}>{x===0?t('还原','Reset'):(x>0?'+':'−')+currencySign(data.displayCurrency)+'100'}</Text>
            </Pressable>)}
          </View>
          <Text style={secondary}>{t('试算不会改账。正式总预算由所有账本共用，可在预算页手动调整。','This estimate changes nothing. Set the shared monthly budget for all ledgers on the Budget page.')}</Text>
          {!demo&&<Button title={t('前往预算页','Open budget')} variant="soft" onPress={()=>{setMonth(data.month);nav.navigate('Budget');}}/>}
        </Card>;
      }
      case 'Changes':
      case 'Ranking': {
        const changes=node.typeName==='Changes';
        const bars=childrenOf(attr.rows);
        const top=Math.max(1,...bars.map(b=>Math.abs(Number(b.props.amount)-(changes?Number(b.props.prior):0))));
        const total=groups.reduce((a,g)=>a+g.amount,0);
        return <Card style={{gap:9}}>
          <Text style={title}>{changes?t('哪类支出变化最大？','What changed most?'):by==='place'?t('地点明细','Spending by place'):t('分类明细','Spending by category')}</Text>
          <Text style={secondary}>{changes?t('按变化金额绝对值排列，点选拆分笔数和均额。','Ranked by absolute change. Tap for count and average.'):by==='place'?t('含线上与未填地点，点选一行查看构成。','Includes online and unspecified places. Tap for details.'):t('点选分类，按地点继续追查。','Tap a category to see where you spent.')}</Text>
          {bars.map(b=>{
            const i=Number(b.props.index),now=Number(b.props.amount),before=Number(b.props.prior);
            const row=groups[i];
            const value=changes?now-before:now;
            const accent=changes?(value>0?p.expense:value<0?p.income:p.textSecondary):p.primary;
            return <Pressable accessibilityRole="button" key={row.name}
              onPress={()=>focusGroup(row.name)} style={({pressed})=>({opacity:pressed?0.6:1,gap:6,paddingVertical:6})}>
              <View style={{flexDirection:'row',alignItems:'center',gap:9}}>
                <Text style={{...amountStyle,flex:1}} numberOfLines={1}>{by==='place'&&!demo?row.name:label(row.name)}</Text>
                <Text style={{...amountStyle,color:accent}}>{hideAmount?'••••':changes?signed(value):money(value)}</Text>
                <Icon name="chevron-forward" size={14}/>
              </View>
              {!hideAmount && <ProgressBar height={5} value={Math.abs(value)/top} color={accent}/>}
              <Text style={secondary}>{changes?earlier+' '+money(before)+t('   →   本月 ','   →   '+monthAbbr(Number(data.month.slice(5)))+' ')+money(now):
                entryCount(row.count)+(hideAmount?'':t(' · 占 ',' · ')+pct(now,total))}</Text>
            </Pressable>;
          })}
          {bars.length<Math.min(60,groups.length)&&<Button variant="ghost" title={t('更多分组','Show more')} onPress={()=>setLimit(n=>n+10)}/>}
          {bars.length===60 && groups.length>60 && <Text style={secondary}>{t('显示前 60 组，可继续筛选。','Showing the first 60 groups. Filter for more.')}</Text>}
        </Card>;
      }
      case 'Originals':return <View style={{gap:10}}>
        <Text style={title}>{demo?t('核对示例明细','Review sample entries'):t('回看原账单','Review entries')}</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:9}}>
          <Chip label={data.month+' · '+entryCount(rows.length)} active={review===rows} onPress={()=>{setReviewPrior(false);setVisible(5);}}/>
          {!!previous.length&&<Chip label={prev+' · '+entryCount(previous.length)} active={review===previous} onPress={()=>{setReviewPrior(true);setVisible(5);}}/>}
        </View>
        {review.slice(0,visible).map(row=><Pressable key={row.id} accessibilityRole="button"
          onPress={()=>demo||row.id<1?Alert.alert(t('只读示例','Read-only example'),
            [row.date,label(row.category),label(row.place),label(row.note),money(row.amount)].join('\n')):nav.navigate('TxDetail',{txId:row.id})}
          style={({pressed})=>({flexDirection:'row',alignItems:'center',paddingVertical:9,
            borderBottomColor:p.divider,borderBottomWidth:1,gap:10,opacity:pressed?0.6:1})}>
          <View style={{flex:1,gap:4}}><Text style={amountStyle} numberOfLines={1}>{row.note?(demo?label(row.note):row.note):label(row.category)}</Text>
            <Text numberOfLines={1} style={secondary}>{row.date.slice(5)} · {demo||row.place==='未填地点'?label(row.place):row.place} · {label(row.category)}</Text></View>
          <Text style={amountStyle}>{money(row.amount)}</Text>
          <Icon name="chevron-forward" size={15}/>
        </Pressable>)}
        {visible<review.length&&<Button title={t('更多账单','More entries')} onPress={()=>setVisible(n=>n+20)} variant="soft"/>}
      </View>;
      case 'Empty':return <Card style={{gap:10}}>
        <Text style={title}>{t('本月没有匹配的支出','No matching expenses this month')}</Text>
        <Text style={secondary}>{t('可以换个月份、调整筛选，或试试示例账本。','Choose another month, adjust filters or try the sample.')}</Text>
        {!!previous.length && prev>='1900-01' && <Button variant="soft" title={t('回看 ','View ')+prev} onPress={()=>select(selection,prev)}/>}
        {!!(place||category) && <Button title={t('清除筛选','Clear filters')} variant="soft" onPress={()=>select({lens:'place'})}/>}
      </Card>;
      default:return null;
    }
  }
  return <View style={{gap:16}}>
    {blocks.map(node=><React.Fragment key={node.componentId}>{render(node)}</React.Fragment>)}
    <Text style={secondary}>{t('仅统计当前账本的已入账支出。转账和待确认不计入，退款及报销回款单列为收入。','Only posted expenses in this ledger count. Transfers and pending entries are excluded. Refunds and reimbursements count as income.')}</Text>
  </View>;
}
