import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { r, typography } from '../theme/tokens';
import { DayIcon, SymbolIcon } from './Look';
import { dateLabel } from './Paper';
import { label, t } from '../i18n';
import { usePalette } from '../store/AppContext';
import { share, type DayEntry, type StageProps } from './types';
import {
  compareDays, dayDetail, indexDays, nextDate, percent, pickTopic, suggestions,
  type Duo, type Side, type Topic,
} from './togetherModel';

const pageSize = 6;
const styles = StyleSheet.create({
  row: { flexDirection:'row', alignItems:'center', gap:8 },
  between: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:8 },
  link: { minHeight:44, justifyContent:'center' },
  label: typography.bodyStrong,
  note: typography.caption,
  total: { fontSize:22, fontWeight:'700', fontVariant:['tabular-nums'] },
  day: { alignItems:'center', justifyContent:'center', minHeight:55, gap:2, borderWidth:1 },
  action: { flex:1, minHeight:44, paddingVertical:7, paddingHorizontal:6, justifyContent:'center', alignItems:'center' },
});
const pressed = ({ pressed }: { pressed: boolean }) => ({ opacity: pressed ? 0.6 : 1 });

function topicNames(topics: Topic[]) {
  const names = new Map<number,string>();
  const count = new Map<string,number>();
  const seen = new Map<string,number>();
  for (const topic of topics) {
    const name = label(topic.name) || t('未命名','Unnamed');
    count.set(name, (count.get(name) ?? 0) + 1);
  }
  for (const topic of topics) {
    const name = label(topic.name) || t('未命名','Unnamed');
    const group = label(topic.group);
    const base = (count.get(name) ?? 0) > 1 && group && name !== group ? group + ' · ' + name : name;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base,n);
    names.set(topic.id,n > 1 ? base + ' (' + n + ')' : base);
  }
  return names;
}

function PresenceStrip({ dates, hasA, compare, example, first, second, hits, selected, onPick, motion }: {
  dates: string[]; hasA: boolean; compare: Topic; example: DayEntry; first: string; second: string; hits: number;
  selected: string; onPick: (date: string) => void; motion: boolean;
}) {
  const p = usePalette();
  const [width, setWidth] = useState(290);
  const [page, setPage] = useState(0);
  const active = dates.indexOf(selected);
  const columns = Math.max(4, Math.min(8, Math.floor(width / 46)));
  const capacity = columns * 2;
  const pages = Math.ceil(dates.length / capacity);
  const index = Math.max(0, Math.min(page, pages-1));
  const visible = dates.slice(index * capacity, (index+1) * capacity);
  const perRow = Math.max(3, visible.length <= columns ? visible.length : Math.ceil(visible.length / 2));
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (active >= 0) setPage(Math.floor(active / capacity));
  }, [active,capacity]);
  useEffect(() => {
    if (!motion || active < 0) { pulse.setValue(1); return; }
    pulse.setValue(0.85);
    const incoming = Animated.timing(pulse, {toValue:1,duration:175,useNativeDriver:Platform.OS !== 'web',isInteraction:false});
    incoming.start();
    return () => incoming.stop();
  }, [active, motion, pulse]);

  const heading = hasA ? t('记了' + first, 'With ' + first) : t('没记' + first, 'Without ' + first);
  return <View style={{ paddingVertical:10, gap:5 }}>
    <View style={styles.between}>
      <Text style={[styles.label, { color:p.text, flex:1 }]}>{heading}</Text>
      {!!dates.length && <Text style={[styles.note, {color:p.textSecondary,flexShrink:1,textAlign:'right',maxWidth:'48%'}]}>
        <Text style={{color:p.text,fontWeight:'600'}}>{hits} / {dates.length}</Text>
        {t(' 天记了' + second, ' days with ' + second)}
      </Text>}
      {!!dates.length && <Text style={[styles.total,{color:p.primary}]}>{percent(hits,dates.length)}</Text>}
    </View>
    {dates.length ? <View style={{flexDirection:'row',flexWrap:'wrap'}} onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
      {visible.map(date => {
        const chosen = date === selected;
        const hasB = compare.dates.has(date);
        const dayLabel = date + ' · ' + heading + ' · ' + (hasB ? t('记了','With ') : t('没记','Without ')) + second;
        return <Pressable key={date} accessibilityRole="button" accessibilityLabel={dayLabel}
          accessibilityState={{selected:chosen}} aria-pressed={chosen} onPress={()=>onPick(date)}
          style={s=>[{width:`${99.9/perRow}%`,paddingVertical:2},pressed(s)]}>
          <Animated.View style={[styles.day,{
            backgroundColor:chosen?p.primarySoft:p.card, borderRadius:r(p,12), borderColor:chosen?p.primary:p.card,
            transform:motion&&chosen?[{scale:pulse}]:undefined,
          }]}>
            <View style={{height:24,alignItems:'center',justifyContent:'center'}}>
              {hasB ? <DayIcon row={example} size={24}/> : <View style={{width:10,height:2,borderRadius:1,backgroundColor:p.textTertiary}}/>}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit
              style={{fontSize:12,color:chosen?p.primary:p.textSecondary,fontVariant:['tabular-nums'],fontWeight:chosen?'700':'400'}}>
              {date.slice(5).replace('-','/')}
            </Text>
          </Animated.View>
        </Pressable>;
      })}
    </View> : <Text style={[styles.note,{color:p.textSecondary}]}>
      {t('每个支出日都记了这一类，暂无对照。','This appears every day with expenses. No comparison yet.')}
    </Text>}
    {pages>1&&<View style={styles.between}>
      <Pressable accessibilityRole="button" onPress={()=>setPage((index+pages-1)%pages)} style={styles.link}>
        <Text style={{color:p.primary}}>{t('上一页','Prev')}</Text>
      </Pressable>
      <Text style={{color:p.textSecondary}}>{index+1} / {pages}</Text>
      <Pressable accessibilityRole="button" onPress={()=>setPage((index+1)%pages)} style={styles.link}>
        <Text style={{color:p.primary}}>{t('下一页','Next')}</Text>
      </Pressable>
    </View>}
  </View>;
}

function Picker({topics, examples, side, names, pair, onChoose}: {
  topics: Topic[]; examples:Map<number,DayEntry>; side: Side; names: Map<number,string>; pair: Duo; onChoose: (id: number) => void;
}) {
  const p = usePalette();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const shown = topics.filter(topic => names.get(topic.id)!.toLowerCase().includes(query.trim().toLowerCase()));
  const size = Math.ceil(shown.length / pageSize);
  const index = Math.max(0, Math.min(page, size-1));
  return <View style={{backgroundColor:p.card,borderRadius:r(p,16),padding:12,marginTop:8,gap:8}}>
    {topics.length>pageSize && <TextInput value={query} onChangeText={v=>{setPage(0);setQuery(v);}}
      maxLength={60} accessibilityLabel={t('搜索支出分类','Find an expense category')}
      placeholder={t('搜索支出分类','Find an expense category')} placeholderTextColor={p.textSecondary}
      style={{...typography.body,minHeight:44,color:p.text,backgroundColor:p.bg,borderRadius:r(p,12),paddingHorizontal:12}}/>}
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {shown.slice(index*pageSize,(index+1)*pageSize).map(topic=>{
        const current=topic.id===pair[side];
        const swap=topic.id===pair[1-side];
        return <Pressable key={topic.id} accessibilityRole="button" accessibilityState={{selected:current}} aria-pressed={current}
          onPress={()=>onChoose(topic.id)} style={s=>[styles.row,{
            width:'50%',padding:7,borderRadius:r(p,12),backgroundColor:current?p.primarySoft:p.card,
          },pressed(s)]}>
          <DayIcon row={examples.get(topic.id)!} size={32}/>
          <View style={{flex:1,gap:2}}>
            <Text numberOfLines={2} style={{color:current?p.primary:p.text,fontSize:14,fontWeight:'600'}}>{names.get(topic.id)}</Text>
            <Text style={{color:p.textSecondary,fontSize:12}}>
              {topic.dates.size}{t(' 天',' d')}{current?t(' · 已选',' · selected'):swap?t(' · 对调',' · swap'):''}
            </Text>
          </View>
        </Pressable>;
      })}
    </View>
    {!shown.length&&<Text style={{color:p.textSecondary,paddingVertical:12}}>{t('没有匹配的分类','No matching categories')}</Text>}
    {size>1&&<View style={styles.between}>
      <Pressable accessibilityRole="button" disabled={!index} onPress={()=>setPage(index-1)} style={styles.link}>
        <Text style={{color:index?p.primary:p.textTertiary}}>{t('上一页','Previous')}</Text>
      </Pressable>
      <Text style={{color:p.textSecondary}}>{index+1} / {size}</Text>
      <Pressable accessibilityRole="button" disabled={index+1>=size} onPress={()=>setPage(index+1)} style={styles.link}>
        <Text style={{color:index+1<size?p.primary:p.textTertiary}}>{t('下一页','Next')}</Text>
      </Pressable>
    </View>}
  </View>;
}

export default function Together({ rows, demo, motion, money, title, onDay, onEntry }: StageProps) {
  const p = usePalette();
  const index = useMemo(() => indexDays(rows), [rows]);
  // Use the same category illustration as the original expense, including custom categories.
  const examples = useMemo(() => {
    const result = new Map<number,DayEntry>();
    for (const row of rows) {
      if (row.categoryId != null && !result.has(row.categoryId)) result.set(row.categoryId,row);
    }
    return result;
  }, [rows]);
  const names = useMemo(() => topicNames(index.topics), [index]);
  const options = useMemo(() => suggestions(index), [index]);
  const [picked,setPicked] = useState<Duo>();
  const [date,setDate] = useState('');
  const [editing,setEditing] = useState<Side | null>(null);

  // The sample starts on the cinema / taxi story; all counts still come from its rows.
  const initial: Duo | undefined = demo && index.byId.has(4) && index.byId.has(8) ? [4,8] : options[0];
  const pair = picked && picked.every(id => index.byId.has(id)) ? picked : initial;
  const split = pair && compareDays(index, pair);
  if (!pair || !split) return <View style={{paddingVertical:18,gap:8}}>
    <Text style={[typography.heading,{color:p.text}]}>{t('找两个搭档','A pair of categories')}</Text>
    <Text style={{ color:p.textSecondary,lineHeight:21 }}>
      {t('这段时间还没凑齐两种支出分类。试试另一段时间，或先玩示例。','This period needs two expense categories. Try a different period or the sample.')}
    </Text>
  </View>;

  const { a,b,withA,withoutA,both,apart,bOnly } = split;
  const first = names.get(a.id)!, second = names.get(b.id)!;
  const selected = index.byDay.has(date) ? date : (both[0] ?? withA[0]);
  const detail = dayDetail(index,selected,pair);
  const hasA = a.dates.has(selected), hasB = b.dates.has(selected);
  const description = [hasA ? t('记了','With ') : t('没记','Without '), first,
    hasB ? t(hasA ? '，也记了' : '，记了',' · with ') : t('，没记',' · without '), second].join('');
  const change = (next: Duo) => {setPicked(next); setDate(''); setEditing(null);};
  const chooseAnother = () => {
    const current = options.findIndex(x => x.includes(a.id) && x.includes(b.id));
    change(options[(current+1) % options.length]);
  };
  const picker = (side: Side) => {
    const name = side === 0 ? first : second;
    const open = editing === side;
    return <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} aria-expanded={open}
      accessibilityLabel={t('换分类，当前为','Change category, currently ')+name}
      onPress={()=>setEditing(open?null:side)}
      style={s=>[styles.row,{
        flex:1,minHeight:58,backgroundColor:open?p.primarySoft:p.card,gap:5,paddingHorizontal:8,
        borderRadius:r(p,16),borderWidth:StyleSheet.hairlineWidth,borderColor:open?p.primary:p.border,
      },pressed(s)]}>
      <DayIcon row={examples.get(pair[side])!} size={31}/>
      <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}
        style={{color:p.text,fontWeight:'600',fontSize:name.length>5?15:16,flex:1}}>{name}</Text>
      <SymbolIcon name={open?'chevron-up':'chevron-down'} size={15} color={p.textSecondary}/>
    </Pressable>;
  };
  const jump = (days: string[], caption: string) => {
    const active = days.includes(selected);
    return <Pressable disabled={!days.length} accessibilityRole="button" accessibilityState={{selected:active,disabled:!days.length}} aria-pressed={active}
      accessibilityHint={days.length>1?t('再点一次翻下个日期','Tap again for another date'):undefined}
      onPress={()=>setDate(nextDate(days,selected))}
      style={({pressed})=>[styles.action,{
        backgroundColor:active?p.card:p.cardAlt,borderRadius:r(p,9),opacity:!days.length?0.55:pressed?0.65:1,
      }]}>
      <Text style={[styles.note,{textAlign:'center',color:active?p.primary:p.textSecondary,fontWeight:'600'}]}>
        {caption}  {days.length}
      </Text>
    </Pressable>;
  };
  const stripProps = { compare:b, example:examples.get(b.id)!, first,second,selected,onPick:setDate,motion };
  return <View>
    <View style={[styles.between,{gap:4}]}>
      {picker(0)}
      <Pressable accessibilityRole="button" accessibilityLabel={t('交换两个分类','Swap categories')}
        onPress={()=>change([b.id,a.id])} style={s=>[styles.link,{width:44,alignItems:'center'},pressed(s)]}>
        <SymbolIcon name="swap-horizontal" color={p.primary} size={22}/>
      </Pressable>
      {picker(1)}
    </View>
    {editing!==null&&<Picker key={editing} side={editing} topics={index.topics} examples={examples} pair={pair} names={names}
      onChoose={id=>change(pickTopic(pair,editing,id))}/>}
    <View style={[styles.between,{minHeight:44,paddingHorizontal:3}]}>
      <Text style={[styles.note,{color:p.textSecondary,flex:1}]}>
        {index.dates.length}{t(' 个有支出记录的日子',' days with recorded expenses')}
      </Text>
      {options.length>1&&<Pressable accessibilityRole="button" onPress={chooseAnother} style={s=>[styles.link,styles.row,{gap:4},pressed(s)]}>
        <SymbolIcon name="refresh" color={p.primary} size={15}/>
        <Text style={[styles.note,{fontWeight:'600',color:p.primary}]}>{t('换一对','New pair')}</Text>
      </Pressable>}
    </View>
    <View style={{backgroundColor:p.card,borderRadius:r(p,16),borderWidth:StyleSheet.hairlineWidth,
      borderColor:p.border,paddingHorizontal:14,paddingVertical:3}}>
      <PresenceStrip {...stripProps} key={'A:'+a.id+':'+b.id} dates={withA} hasA hits={both.length}/>
      <View style={{height:StyleSheet.hairlineWidth,backgroundColor:p.divider}}/>
      <PresenceStrip {...stripProps} key={'B:'+a.id+':'+b.id} dates={withoutA} hasA={false} hits={bOnly.length}/>
    </View>
    <View style={[styles.row,{padding:3,gap:3,marginTop:14,backgroundColor:p.cardAlt,borderRadius:r(p,12)}]}>
      {jump(both,t('同一天','Both'))}
      {jump(apart,t('有'+first+'没'+second,'First only'))}
    </View>
    <View style={{paddingHorizontal:4,paddingTop:16}}>
      <View style={[styles.row,{paddingBottom:3}]} accessibilityLiveRegion="polite">
        <View style={{flex:1,gap:3}}>
          <Text style={[typography.heading,{color:p.text}]}>{selected.slice(0,4)}{t('年',' · ')}{dateLabel(selected)}</Text>
          <Text style={[styles.note,{color:p.textSecondary}]}>{description}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={()=>onDay(selected)} style={s=>[styles.link,styles.row,{gap:3},pressed(s)]}>
          <Text style={[styles.note,{fontWeight:'600',color:p.primary}]}>{t('看当天小票','Day ticket')}</Text>
          <SymbolIcon name="chevron-forward" size={14} color={p.primary}/>
        </Pressable>
      </View>
      {detail.preview.map(row=><Pressable key={row.id} accessibilityRole="button" onPress={()=>onEntry(row.id)}
        style={s=>[styles.row,{gap:12},pressed(s)]}>
        <DayIcon row={row} size={39}/>
        <View style={[styles.between,{
          flex:1,minHeight:61,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:p.divider,
        }]}>
          <View style={{flex:1,gap:2}}>
            <Text numberOfLines={2} style={[styles.label,{color:p.text}]}>{title(row)}</Text>
            <Text numberOfLines={1} style={[styles.note,{color:p.textSecondary}]}>
              {[row.time?.slice(0,5),label(row.category)!==title(row)?label(row.category):''].filter(Boolean).join(' · ') || '—'}
            </Text>
          </View>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{maxWidth:'49%',fontVariant:['tabular-nums'],color:p.text,fontSize:16,fontWeight:'600'}}>
            {money(share(row))}
          </Text>
        </View>
      </Pressable>)}
      {detail.rows.length>detail.preview.length&&<Pressable accessibilityRole="button" onPress={()=>onDay(selected)} style={styles.link}>
        <Text style={{color:p.primary}}>{t('还有 '+(detail.rows.length-detail.preview.length)+' 笔，查看当天小票','See all '+detail.rows.length+' entries')}</Text>
      </Pressable>}
      <View style={[styles.between,{paddingTop:12}]}>
        <Text style={[styles.note,{color:p.textSecondary,flexShrink:1}]}>
          {t('当天共 '+detail.rows.length+' 笔 · 自己承担','Day total · '+detail.rows.length+' entries · my share')}
        </Text>
        <Text style={[styles.label,{color:p.text,fontVariant:['tabular-nums']}]}>
          {detail.total===null?t('超出计算范围','Total out of range'):money(detail.total)}
        </Text>
      </View>
      <Text style={[styles.note,{color:p.textSecondary,paddingVertical:12,lineHeight:19}]}>
        {t('同类一天只算一次。同日记过两类，不代表有关联。','Each category counts once per day. Two entries on one day need not be related.')}
      </Text>
    </View>
  </View>;
}
