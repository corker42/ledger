import { t as tr, label as displayLabel } from '../i18n';
import { sampleText } from '../utils/sampleText';
// 交易列表行 + 按日分组的虚拟化列表
import React, { useCallback } from 'react';
import { useMotion } from '../hooks/useMotion';
import { Animated, StyleSheet, ActivityIndicator, FlatList, Pressable, Text, View, type ListRenderItemInfo } from 'react-native';
import { usePalette, useApp } from '../store/AppContext';
import { typography } from '../theme/tokens';
import { Icon, IconCircle, Money } from './ui';
import type { TxView } from '../db/types';
import { cnDateWithWeek, formatMoney, relativeDay } from '../utils/format';
import { TxSwipe } from './TxSwipe';
import { txTags } from './txActionsModel';
import { useChangedTxId, useTxActions } from './TxActions';
import type { useTxPages } from './useTxPages';

function RowFlash() {
  const p = usePalette();
  const motion = useMotion();
  const [opacity] = React.useState(() => new Animated.Value(0.9));
  React.useEffect(() => {
    if (!motion) return;
    const fade = Animated.timing(opacity, { toValue: 0, delay: 340, duration: 630, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [opacity, motion]);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
    opacity: motion ? opacity : 0.8, backgroundColor: p.primarySoft, borderRadius: 12 * p.radiusScale,
  }]} />;
}

function TxRowInner({
  tx,
  onPress,
  showDate = false,
  background,
}: {
  tx: TxView;
  onPress?: (tx: TxView) => void;
  showDate?: boolean;
  background?: string;
}) {
  const p = usePalette();

  const changed = useChangedTxId() === tx.id;
  const isTransfer = tx.type === 'transfer';
  const third = tx.parent_category_id != null && tx.root_category_id !== tx.parent_category_id;
  const title = tx.credited!=null ? tr('充值 · ','Top up · ')+displayLabel(tx.to_account_name??'') : isTransfer
    ? `${displayLabel(tx.account_name ?? tr("未指定", "Not set"))} → ${displayLabel(tx.to_account_name ?? tr("未指定", "Not set"))}`
    : third ? displayLabel(tx.parent_category_name ?? '') + ' · ' + displayLabel(tx.category_name ?? '') : displayLabel(tx.category_name ?? tr("未分类", "Uncategorized"));
  const sub = [
    showDate ? relativeDay(tx.date) : null,
    !tx.account_name && !isTransfer && tx.parent_category_id ? displayLabel(tx.root_category_name ?? '') : null,
    !isTransfer && tx.account_name ? displayLabel(tx.account_name) : null,
    tx.time?.slice(0,5) || null,
    sampleText(tx, tx.place ?? '') || null,
    sampleText(tx, tx.note ?? '') || null,
  ]
    .filter(Boolean)
    .join(' · ');

  const icon = isTransfer ? 'swap-horizontal' : tx.category_icon ?? 'help-circle';
  const color = isTransfer ? p.transfer : tx.category_color ?? p.textTertiary;

  const tags = txTags(tx.tags);

  return (
    <TxSwipe tx={tx} onPress={() => onPress?.(tx)} background={background}>
      <View style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 11,
        paddingLeft: 16,
        paddingRight: 2,
      }}
    >
      {changed && <RowFlash key={tx.amount}/>}
      <IconCircle name={icon} color={color} size={41} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ ...typography.bodyStrong, color: p.text, flexShrink:1 }} numberOfLines={1}>
            {title}
          </Text>
          {tx.status === 'pending' ? (
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 4,
                backgroundColor: p.warningSoft,
              }}
            >
              <Text style={{ ...typography.micro, color: p.warning }}>{tr("待确认", "Pending")}</Text>
            </View>
          ) : null}
          {tx.attachments && tx.attachments!=='[]'? <Icon name="attach" size={15} color={p.primary}/> :null}
          {tx.recurring_id ? <Icon name="repeat" size={12} color={p.textTertiary} /> : null}
        </View>
        {sub ? (
          <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
        {tags.length ? (
          <View style={{ flexDirection: 'row', gap: 4, marginTop: 3, overflow: 'hidden' }}>
            {tags.slice(0, 3).map((t) => (
              <View
                key={t}
                style={{
                  flexShrink: 1,
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  borderRadius: 7 * p.radiusScale,
                  backgroundColor: p.primarySoft,
                }}
              >
                <Text numberOfLines={1} style={{ ...typography.micro, color: p.primary }}>#{sampleText(tx,t)}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <View style={{alignItems:'flex-end',maxWidth:'49%',gap:2}}>
      {tx.credited!=null&&<View style={{flexDirection:'row',alignItems:'center',gap:4}}>
        <Text style={{...typography.micro,color:p.textSecondary}}>{tr('到账','Credit')}</Text>
        <Money cents={tx.credited} type="plain" size={14}/>
      </View>}
      <View style={{flexDirection:'row',alignItems:'center',gap:4}}>
      {tx.credited!=null&&<Text style={{...typography.micro,color:p.textSecondary}}>{tr('实付','Paid')}</Text>}
      <Money
        cents={tx.amount}
        type={tx.type}
        showSign
        size={16}
        style={{ fontWeight: '600' }}
      />
      </View>
      </View>
      </View>
    </TxSwipe>
  );
}

/** 单行交易。数据对象不变就不重渲染（主题变化仍会通过 context 透传）。 */
export const TxRow = React.memo(TxRowInner);

interface DayTotals {income:number;expense:number}
type Pages = ReturnType<typeof useTxPages>;

export function PageFooter({ page }: { page: Pages }) {
  const p = usePalette();
  if (page.error) return (
    <Pressable accessibilityRole="button" onPress={page.retry} style={{ padding: 16, alignItems: 'center' }}>
      <Text style={{ color: p.primary }}>{tr("读取账单失败，点此重试", "Could not load entries. Tap to retry.")}</Text>
    </Pressable>
  );
  if (page.loading || page.hasMore) return <ActivityIndicator color={p.primary} style={{ margin: 16 }}/>;
  return null;
}

/** 一笔交易一个虚拟列表项。日期标题并入当天首行，避免大批导入后渲染整天。 */
export function TxDayList({
  page,
  totals,
  onPress,
  calendar,
  showYear = false,
  empty,
}: {
  page: Pages;
  totals: Record<string, DayTotals>;
  onPress?: (tx: TxView) => void;
  calendar?: React.ReactElement;
  showYear?: boolean;
  empty?: React.ReactElement;
}) {
  const {hideAmount,palette:p}=useApp();
  const actions = useTxActions();
  const { items } = page;
  const renderItem=useCallback(({item,index}:ListRenderItemInfo<TxView>)=>{
    const first=items[index-1]?.date!==item.date;
    const last=items[index+1]?.date!==item.date;
    const day=totals[item.date];
    return <View>
      {first&&!calendar?<View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:16,paddingTop:16,paddingBottom:6}}>
        <Text style={{...typography.caption,color:p.textSecondary}}>{showYear ? item.date.slice(0,4)+tr("年", " ") : ''}{cnDateWithWeek(item.date)}</Text>
        {day&&!hideAmount?<Text numberOfLines={1} style={{flexShrink:1,...typography.micro,color:p.textTertiary}}>
          {day.income>0?tr("收 ", "In ")+formatMoney(day.income)+'  ':''}{day.expense>0?tr("支 ", "Out ")+formatMoney(day.expense):''}
        </Text>:null}
      </View>:null}
      <View style={{backgroundColor:p.card,marginHorizontal:12,overflow:'hidden',
        borderTopLeftRadius:first?16:0,borderTopRightRadius:first?16:0,borderBottomLeftRadius:last?16:0,borderBottomRightRadius:last?16:0}}>
        {!first?<View style={{height:1,backgroundColor:p.divider,marginLeft:68}}/>:null}
        <TxRow tx={item} onPress={onPress}/>
      </View>
    </View>;
  },[items,totals,onPress,calendar,showYear,hideAmount,p]);
  return <FlatList data={items} keyExtractor={tx=>String(tx.id)} renderItem={renderItem}
    style={{flex:1}} contentContainerStyle={{paddingBottom:70}}
    ListHeaderComponent={calendar}
    ListEmptyComponent={page.loading||page.error ? undefined : empty}
    ListFooterComponent={<PageFooter page={page}/>}
    onEndReached={page.loadMore} onEndReachedThreshold={0.6}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    onScrollBeginDrag={() => actions?.dismiss()}
    showsVerticalScrollIndicator={false} initialNumToRender={12} maxToRenderPerBatch={8} windowSize={5} removeClippedSubviews/>;
}
