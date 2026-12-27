import React, { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, IconCircle } from '../components/ui';
import { useQuery } from '../hooks/useQuery';
import { useApp } from '../store/AppContext';
import { typography } from '../theme/tokens';
import { currentMonthStr, formatMoney } from '../utils/format';
import { changeYear, readYear, type YearAction } from './repo';

export default function YearLab() {
  const { ledgerId, ledgers, setLedgerId, reloadLedgers, setMonth, refresh, palette: p, hideAmount } = useApp();
  const { data, error, reload } = useQuery(readYear);
  const busy = useRef(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const money = (value: number) => hideAmount ? '••••' : '¥' + formatMoney(value);

  async function apply(action: YearAction) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setMessage('');
    try {
      const id = await changeYear(action);
      await reloadLedgers();
      if (id != null) {
        await setLedgerId(id);
        setMonth('2025-12');
        setMessage('已切到 2025 年 12 月。去首页看看跨年夜的热可可。');
      } else {
        if (ledgerId === data?.ledger) {
          const other = ledgers.find(item => item.is_default && item.id !== ledgerId)
            ?? ledgers.find(item => item.id !== ledgerId);
          if (other) await setLedgerId(other.id);
          setMonth(currentMonthStr());
        }
        setMessage('体验数据已清除，手记账单已保留。');
      }
    } catch (err) {
      Alert.alert('操作未完成', err instanceof Error ? err.message : '请稍后重试。');
    } finally {
      refresh();
      setWorking(false);
      busy.current = false;
    }
  }

  function confirm(kind: 'reset' | 'clear') {
    if (!data || busy.current) return;
    const verb = kind === 'clear' ? '清除' : '重置';
    Alert.alert(verb + '全年示例？', '示例账单及对它们的修改将被' + verb + '。你另外记的账单会保留。', [
      { text: '取消', style: 'cancel' },
      { text: '确认' + verb, style: 'destructive', onPress: () => apply({ kind, token: data.token }) },
    ]);
  }

  return <Card style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <IconCircle name="calendar" size={38} color={p.primary} />
      <View style={{ flex: 1 }}>
        <Text style={{ ...typography.heading, color: p.text }}>小禾的 2025</Text>
        <Text style={{ ...typography.caption, color: p.textSecondary, marginTop: 2 }}>
          {data ? '体验账本 · ' + data.count + ' 笔已入账示例' : '全年体验版 · 与正式版分开存储'}
        </Text>
      </View>
    </View>
    {error ? <Button title="重新读取体验数据" onPress={reload} /> : data ? <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['实际收入', data.earned - data.returned], ['个人自付', data.paid - data.returned]] as const).map(([label, value]) =>
          <View key={label} style={{ flex: 1, backgroundColor: p.cardAlt, padding: 10, borderRadius: 12 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{label}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ ...typography.bodyStrong, color: p.text, marginTop: 4 }}>
              {money(value)}
            </Text>
          </View>)}
      </View>
      <Text style={{ ...typography.caption, color: p.textSecondary, lineHeight: 20 }}>
        这里只算示例。已从收支两边各扣除关联回款 {money(data.returned)}，报表按实际收付显示。转账不计收支。
      </Text>
      <Button title="回到 2025 年 12 月" disabled={working} onPress={async()=>{
        if(!ledgers.some(l=>l.id===data.ledger))return Alert.alert('示例账本已移除','可重置示例再试。');
        try{
          await setLedgerId(data.ledger);
          setMonth('2025-12');
          setMessage('已选中 2025 年 12 月，点首页或报表查看。');
        }catch{Alert.alert('切换账本失败','请稍后重试。');}
      }}/>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="重置示例" variant="soft" style={{ flex: 1 }} disabled={working} onPress={() => confirm('reset')} />
        <Button title="清除示例" variant="ghost" danger style={{ flex: 1 }} disabled={working} onPress={() => confirm('clear')} />
      </View>
    </> : <>
      <Text style={{ ...typography.body, color: p.textSecondary, lineHeight: 22 }}>
        在杭州工作的第一年，她租了小屋，接下插画兼职，每月为应急金留一笔钱。试试搜索「风衣」，看看退货前后的两笔账。
      </Text>
      <Button title="生成全年示例" disabled={data === undefined} loading={working} onPress={() => apply({ kind: 'generate' })} />
    </>}
    {(working || message) ? <Text accessibilityLiveRegion="polite" style={{ ...typography.caption, color: p.primary, lineHeight: 20 }}>
      {working ? '正在整理体验账本…' : message}
    </Text> : null}
  </Card>;
}
