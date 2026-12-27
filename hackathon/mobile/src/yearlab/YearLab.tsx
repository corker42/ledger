import { t as tr } from '../i18n';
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
        setMessage(tr("已切到 2025 年 12 月。去首页看看跨年夜的热可可。","December 2025 selected. Look for hot chocolate on New Year’s Eve."));
      } else {
        if (ledgerId === data?.ledger) {
          const other = ledgers.find(item => item.is_default && item.id !== ledgerId)
            ?? ledgers.find(item => item.id !== ledgerId);
          if (other) await setLedgerId(other.id);
          setMonth(currentMonthStr());
        }
        setMessage(tr("体验数据已清除，手记账单已保留。","Sample removed. Your own entries are intact."));
      }
    } catch (err) {
      Alert.alert(tr("操作未完成","Could not finish"), err instanceof Error ? err.message : tr("请稍后重试。","Please try again."));
    } finally {
      refresh();
      setWorking(false);
      busy.current = false;
    }
  }

  function confirm(kind: 'reset' | 'clear') {
    if (!data || busy.current) return;
    const verb = kind === 'clear' ? tr("清除","Clear") : tr("重置","Reset");
    Alert.alert(tr(verb + '全年示例？',verb + ' the sample year?'), tr('示例账单及对它们的修改将被' + verb + '。你另外记的账单会保留。','The sample entries and edits to them will be removed. Your own entries will stay.'), [
      { text: tr("取消","Cancel"), style: 'cancel' },
      { text: tr('确认'+verb,verb), style: 'destructive', onPress: () => apply({ kind, token: data.token }) },
    ]);
  }

  return <Card style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <IconCircle name="calendar" size={38} color={p.primary} />
      <View style={{ flex: 1 }}>
        <Text style={{ ...typography.heading, color: p.text }}>{tr("小禾的 2025","Xiaohe’s 2025")}</Text>
        <Text style={{ ...typography.caption, color: p.textSecondary, marginTop: 2 }}>
          {data ? tr('体验账本 · '+data.count+' 笔已入账示例','Sample ledger · '+data.count+' posted entries') : tr('全年体验版 · 与正式版分开存储','One year of sample data in a separate ledger')}
        </Text>
      </View>
    </View>
    {error ? <Button title={tr("重新读取体验数据","Reload sample")} onPress={reload} /> : data ? <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([[tr("实际收入","Net income"), data.earned - data.returned], [tr("个人自付","Out of pocket"), data.paid - data.returned]] as const).map(([label, value]) =>
          <View key={label} style={{ flex: 1, backgroundColor: p.cardAlt, padding: 10, borderRadius: 12 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{label}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ ...typography.bodyStrong, color: p.text, marginTop: 4 }}>
              {money(value)}
            </Text>
          </View>)}
      </View>
      <Text style={{ ...typography.caption, color: p.textSecondary, lineHeight: 20 }}>
        {tr('这里只算示例。已从收支两边各扣除关联回款 '+money(data.returned)+'，报表按实际收付显示。转账不计收支。','Sample only. Linked repayments of '+money(data.returned)+' are deducted from both totals here. Reports show the actual amounts. Transfers are excluded.')}
      </Text>
      <Button title={tr("回到 2025 年 12 月","Open December 2025")} disabled={working} onPress={async()=>{
        if(!ledgers.some(l=>l.id===data.ledger))return Alert.alert(tr("示例账本已移除","Sample removed"),tr("可重置示例再试。","Reset the sample and try again."));
        try{
          await setLedgerId(data.ledger);
          setMonth('2025-12');
          setMessage(tr("已选中 2025 年 12 月，点首页或报表查看。","December 2025 selected. Open Home or Reports."));
        }catch{Alert.alert(tr("切换账本失败","Could not switch ledgers"),tr("请稍后重试。","Please try again."));}
      }}/>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title={tr("重置示例","Reset sample")} variant="soft" style={{ flex: 1 }} disabled={working} onPress={() => confirm('reset')} />
        <Button title={tr("清除示例","Clear sample")} variant="ghost" danger style={{ flex: 1 }} disabled={working} onPress={() => confirm('clear')} />
      </View>
    </> : <>
      <Text style={{ ...typography.body, color: p.textSecondary, lineHeight: 22 }}>
        {tr("在杭州工作的第一年，她租了小屋，接下插画兼职，每月为应急金留一笔钱。试试搜索「风衣」，看看退货前后的两笔账。","Xiaohe works in Hangzhou, freelances as an illustrator and sets aside money each month. Try the sample to explore her year.")}
      </Text>
      <Button title={tr("生成全年示例","Create sample")} disabled={data === undefined} loading={working} onPress={() => apply({ kind: 'generate' })} />
    </>}
    {(working || message) ? <Text accessibilityLiveRegion="polite" style={{ ...typography.caption, color: p.primary, lineHeight: 20 }}>
      {working ? tr("正在整理体验账本…","Preparing the sample…") : message}
    </Text> : null}
  </Card>;
}
