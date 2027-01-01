import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { r, typography } from '../theme/tokens';
import { DayIcon, WorldBanner, ButtonFill, SymbolIcon, useButtonStyle } from './Look';
import { Action, s } from './Paper';
import { t } from '../i18n';
import { usePalette } from '../store/AppContext';
import { blindClue, buildPairs, previewClues, priceLines, type BlindDay, type DayPair } from './pairs';
import { share, type StageProps } from './types';

type Side = 'a' | 'b';
type TicketProps = Pick<StageProps, 'money' | 'motion' | 'title'> & {
  day: BlindDay;
  other: BlindDay;
  stacked: boolean;
  side: Side;
  choice: Side | null;
  pick: (side: Side) => void;
};

function Punch({ motion }: { motion: boolean }) {
  const p = usePalette();
  const [scale] = useState(() => new Animated.Value(motion ? 1.65 : 1));
  useEffect(() => {
    if (!motion) {
      scale.setValue(1);
      return;
    }
    const press = Animated.timing(scale, { toValue: 1, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    press.start();
    return () => press.stop();
  }, [motion, scale]);

  return <Animated.View style={{transform:[{scale}]}}>
    <SymbolIcon name="checkmark-circle" size={21} color={p.primary}/>
  </Animated.View>;
}

function Ticket({day,other,stacked,side,choice,motion,money,title,pick}:TicketProps) {
  const p=usePalette();
  const button=useButtonStyle();
  const {width}=useWindowDimensions();
  const small=width<367&&!stacked;
  const name=side.toUpperCase();
  const chosen=choice===side;
  const clues=previewClues(day,other);
  const action=t('我选 '+name,'Pick '+name);
  const n=day.entries.length;
  const count=t(n+' 笔',n===1?'1 entry':n+' entries');
  const box={borderRadius:r(p,17),paddingHorizontal:small?8:12,paddingBottom:12,
    backgroundColor:p.card,borderWidth:1,borderColor:chosen?p.primary:p.border};
  const content=<>
    <View style={[s.between,{height:46}]}>
      <View style={s.line}>
        <Text style={{fontSize:19,fontWeight:'700',color:p.text}}>{name}</Text>
        {chosen&&<Punch motion={motion}/>}
      </View>
      <Text style={[typography.caption,{color:p.textSecondary}]}>{count}</Text>
    </View>
    <View style={{flexGrow:1,marginBottom:10}}>
      {clues.map((clue,i)=>{
        const row=day.entries.find(entry=>blindClue(entry,title)===clue);
        const at=row?.time?.match(/^([0-2]\d:[0-5]\d)/)?.[1];
        return <View key={clue} style={[s.line,{gap:small?5:8,minHeight:choice?44:53}]}>
          <DayIcon row={row} size={small?26:31}/>
          <View style={{flex:1,justifyContent:'center',minHeight:choice?44:53,paddingVertical:5,
            borderTopWidth:i?StyleSheet.hairlineWidth:0,borderColor:p.divider}}>
            <Text numberOfLines={2} style={{fontSize:small?13:14,lineHeight:20,fontWeight:'600',color:p.text}}>{clue}</Text>
            {!choice&&at&&<Text style={{fontSize:12,color:p.textSecondary,fontVariant:['tabular-nums'],marginTop:1}}>{at}</Text>}
          </View>
        </View>;
      })}
      {day.clues.length>clues.length&&<Text style={[styles.caption,{color:p.textSecondary}]}>
        {t('另有 ','+')}{day.clues.length-clues.length}{t(' 个片段',' more')}
      </Text>}
    </View>
    {choice?<View style={{gap:3,paddingTop:10,borderTopWidth:StyleSheet.hairlineWidth,borderColor:p.divider}}>
      <Text style={[typography.caption,{color:p.textSecondary}]}>{day.date.replace(/-/g,'.')}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[s.digits,{color:chosen?p.primary:p.text,fontSize:money(day.net).length>9?16:22}]}>{money(day.net)}</Text>
    </View>:<View style={{minHeight:45,borderRadius:button.radius,alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
      <ButtonFill/>
      <Text style={{color:button.ink,fontSize:16,fontWeight:'700'}}>{action}</Text>
    </View>}
  </>;
  if(choice) return <View style={[stacked?styles.single:styles.double,box]}>{content}</View>;
  return <Pressable onPress={()=>pick(side)} accessibilityRole="button" accessibilityLabel={[action,count,...clues].join(' · ')}
      style={({pressed})=>[stacked?styles.single:styles.double,box,pressed&&{backgroundColor:p.primarySoft}]}>
    {content}
  </Pressable>;
}

function Breakdown({ pair, money, onEntry, title }: Pick<StageProps, 'money' | 'onEntry' | 'title'> & { pair: DayPair }) {
  const p = usePalette();
  const { fontScale, width } = useWindowDimensions();
  const [open, setOpen] = useState<number | null | undefined>(undefined);
  const [visible, setVisible] = useState(5);
  const [visibleRows, setVisibleRows] = useState(8);
  const lines = useMemo(() => priceLines(pair), [pair]);
  const shown = lines.slice(0, visible);
  const amount = (value: number | null) => value == null ? '—' : money(value);
  const longValues = fontScale > 1.25 || width < 310 || lines.some(l => Math.max(amount(l.a).length, amount(l.b).length) > 9);
  const values = (name: string, a: string, b: string, heading = false) => (
    longValues ? <View style={{ gap: 4, paddingVertical: 9 }}>
      <Text style={{ color: p.text, fontWeight: '600', fontSize: 14 }}>{name}</Text>
      {[a, b].map((value, i) =>
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ color: p.textSecondary }}>{i ? 'B' : 'A'}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { flexShrink: 1, fontSize: 14, color: p.text }]}>{value}</Text>
        </View>)}
    </View> : <View style={[styles.row, { minHeight: heading ? 34 : 44 }]}>
      <Text numberOfLines={2} style={{ color: heading ? p.textSecondary : p.text, flex: 1, fontSize: 14 }}>{name}</Text>
      {[a, b].map((value, i) =>
        <Text key={i} numberOfLines={1} adjustsFontSizeToFit
          style={[styles.value, { fontSize: heading ? 13 : 14, color: heading ? p.textSecondary : p.text, flex: 1.15, textAlign: 'right' }]}>
          {value}
        </Text>)}
    </View>
  );
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={{ color: p.text, fontWeight: '700', fontSize: 17 }}>{t('各自花在哪儿', 'Where it went')}</Text>
      <Text style={[styles.caption, { color: p.textSecondary, marginTop: 5 }]}>
        {t('按差额从大到小，点分类看原单', 'Largest differences first. Tap a row for entries.')}
      </Text>
      {!longValues && values(t('分类', 'Category'), 'A', 'B', true)}
      {shown.map(line => {
        const expanded = open === line.id;
        const entries = expanded ? (['a', 'b'] as const).flatMap(side =>
          pair[side].entries.filter(e => e.categoryId === line.id).map(entry => ({ side, entry }))) : [];
        return (
          <View key={String(line.id)} style={{ borderTopColor: p.border, borderTopWidth: StyleSheet.hairlineWidth }}>
            <Pressable onPress={() => { setOpen(expanded ? undefined : line.id); setVisibleRows(8); }}
              accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
              accessibilityLabel={line.name + ' · A ' + amount(line.a) + ' · B ' + amount(line.b)}>
              {values((expanded ? '−  ' : '+  ') + line.name, amount(line.a), amount(line.b))}
            </Pressable>
            {expanded && <View style={{ backgroundColor: p.card, paddingHorizontal: 9 }}>
              {entries.slice(0, visibleRows).map(({ side, entry }) => (
                <Pressable key={entry.id} accessibilityRole="button" onPress={() => onEntry(entry.id)}
                  style={[styles.row, longValues && styles.longRow]}>
                  <View style={longValues ? styles.line : [styles.line, { flex: 1 }]}>
                    <Text style={[styles.caption, { color: p.textSecondary }]}>{side.toUpperCase()} {entry.time ?? '—'}</Text>
                    <Text numberOfLines={2} style={{ flex: 1, fontSize: 14, color: p.text }}>{title(entry)}</Text>
                  </View>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: p.text, fontSize: 14, textAlign: 'right' }]}>{money(share(entry))} ›</Text>
                </Pressable>
              ))}
              {entries.length > visibleRows && <Pressable onPress={() => setVisibleRows(n => n + 8)} accessibilityRole="button" style={styles.link}>
                <Text style={{ color: p.primary }}>{t('更多原单', 'More entries')}</Text>
              </Pressable>}
            </View>}
          </View>
        );
      })}
      {lines.length > visible && <Pressable onPress={() => setVisible(n => n + 8)} accessibilityRole="button" style={styles.link}>
        <Text style={{ color: p.primary }}>{t('更多分类', 'More categories')}</Text>
      </Pressable>}
    </View>
  );
}

type PairProps=StageProps&{onCut:(a:string,b:string)=>void};

function Spread({ pair, next, motion, money, title, onEntry, onDay, onCut }: PairProps & { pair: DayPair; next?: () => void }) {
  const p = usePalette();
  const { fontScale, width } = useWindowDimensions();
  const [blind, pick] = useState<Side | null>(null);
  const [changed, setChanged] = useState(false);
  const choice = changed ? (blind === 'a' ? 'b' : 'a') : blind;
  const { a, b } = pair;
  const sign = choice === 'a' ? a.net - b.net : b.net - a.net;
  const name = choice?.toUpperCase();
  const stacked = width < 310 || fontScale > 1.3 || (!!choice && Math.max(money(a.net).length, money(b.net).length) > 11);
  const other = choice === 'a' ? 'B' : 'A';
  const result = !choice ? '' : sign === 0 ? t('两天花得一样多', 'Both days cost the same')
    : t('比 ' + other + (sign > 0 ? ' 多花了 ' : ' 少花了 '), sign > 0 ? 'Cost more by ' : 'Cost less by ') + money(Math.abs(sign));
  const returned = choice ? [a, b].map((day, i) => day.returned > 0 ?
    (i ? 'B' : 'A') + t(' 已收回 ', ' recovered ') + money(day.returned) : '').filter(Boolean) : [];
  return <View>
    <WorldBanner height={choice?136:162} petSize={choice?112:136}>
      <Text accessibilityRole="header" style={{fontSize:width<350?21:24,fontWeight:'700',color:p.text}}>
        {!choice?t('想再过哪一天？','Which day would you relive?'):(changed?t('改选了 ','Switched to '):t('你选了 ','You picked '))+name}
      </Text>
      <Text style={{color:choice?p.text:p.textSecondary,fontSize:choice?17:14,lineHeight:22,marginTop:6,fontVariant:['tabular-nums']}}
        accessibilityLiveRegion="polite">{choice?result:t('选好再看日期和花费','Pick to see the dates and costs')}</Text>
      {(next||choice)&&<Pressable onPress={next??(()=>{pick(null);setChanged(false);})} accessibilityRole="button"
        style={({pressed})=>[s.line,{alignSelf:'flex-start',minHeight:44,gap:5,opacity:pressed?0.65:1}]}>
        <SymbolIcon name="shuffle" size={18} color={p.primary}/>
        <Text style={{color:p.primary,fontSize:14,fontWeight:'600'}}>{next?t('换一对','New pair'):t('重新选','Pick again')}</Text>
      </Pressable>}
    </WorldBanner>
    <View style={{marginHorizontal:width<360?12:16}}>
      <View style={{flexDirection:stacked?'column':'row',gap:10}}>
        <Ticket side="a" day={a} other={b} stacked={stacked} choice={choice} motion={motion} pick={pick} money={money} title={title}/>
        <Ticket side="b" day={b} other={a} stacked={stacked} choice={choice} motion={motion} pick={pick} money={money} title={title}/>
      </View>
      {!choice&&<Text style={[styles.caption,{color:p.textSecondary,marginTop:17,textAlign:'center'}]}>
        {t('两天都喜欢？选完可以剪出第三天。','Like both? Pick one, then make a third day.')}
      </Text>}
      {!!choice&&<>
        <Text style={[styles.caption,{color:p.textSecondary,marginTop:12,marginBottom:12}]}>
          {t('按个人承担计算','Your share')}{returned.length?' · '+returned.join(' · '):''}
          {!pair.close&&t('。这组花费相差较大。','. These two costs are far apart.')}
        </Text>
        <Action text={t('剪出第三天','Cut a third day')} icon="cut-outline" variant="ink" onPress={()=>onCut(a.date,b.date)}/>
        <View style={[s.between,{marginTop:8,flexDirection:stacked?'column':'row'}]}>
          <Action text={t('给 '+name+' 做一张小票','Make a ticket for '+name)} variant="soft" onPress={()=>onDay(pair[choice].date)}
            style={stacked?{width:'100%'}:{flex:1}}/>
          <Action text={(changed?t('回到 ','Back to '):t('改选 ','Pick '))+other} onPress={()=>setChanged(v=>!v)}/>
        </View>
        <Breakdown pair={pair} money={money} title={title} onEntry={onEntry}/>
      </>}
    </View>
  </View>;
}

export default function TwoDays(props: PairProps) {
  const p = usePalette();
  const [index, setIndex] = useState(0);
  const deck = useMemo(() => buildPairs(props.rows, props.title), [props.rows, props.title]);
  const pair = deck.pairs[index % (deck.pairs.length || 1)];
  if (!pair) {
    const hint = deck.invalid
      ? t('金额或回款超出可核对范围，请先检查原单。', 'Review the amounts and receipts before comparing.')
      : deck.days < 2
        ? t('至少需要两天已入账的支出。可以先用示例试试。', 'Try the sample or choose two or more days with posted expenses.')
        : t('这段时间的线索太相似了，换个月试试。', 'These days look alike. Try a different month.');
    return (
      <View style={{ padding: 22, gap: 10 }}>
        <Text style={{ color: p.text, fontWeight: '700', fontSize: 20 }}>{t('还差一张不同的票', 'One more distinct day')}</Text>
        <Text style={{ color: p.textSecondary, fontSize: 15, lineHeight: 23 }}>{hint}</Text>
      </View>
    );
  }
  return <Spread key={pair.a.date + '/' + pair.b.date} pair={pair} {...props}
    next={deck.pairs.length > 1 ? () => setIndex(i => i + 1) : undefined}/>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  longRow: { flexDirection: 'column', alignItems: 'stretch', paddingVertical: 8, gap: 4 },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5 },
  single: { width: '100%' },
  double: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  caption: { fontSize: 13, lineHeight: 19 },
  value: { fontVariant: ['tabular-nums'], fontWeight: '600' },
});
