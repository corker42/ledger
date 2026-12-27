import { t as tr } from '../i18n';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { getSettingSync, setSetting } from '../repo/settings';
import { useApp, usePalette } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';
import { Button, Card, Icon, Sheet } from './ui';

const labels = {
  shortcuts: () => tr("快捷记账", "Quick entry"),
  recent: () => tr("最近账单", "Recent entries"),
  assets: () => tr("净资产", "Net worth"),
  budget: () => tr("本月预算", "Monthly budget"),
  notices: () => tr("待确认与周期提醒", "Pending and recurring"),
  links: () => tr("周期、存钱罐与导入", "Recurring, savings and import"),
  chart: () => tr("支出构成", "Spending breakdown"),
  tools: () => tr("常用工具", "Tools"),
};
type Block = keyof typeof labels;
type Item = { id: Block; visible: boolean };
type Cards = Record<Exclude<Block, 'tools'>, React.ReactNode>;

function defaults(): Item[] {
  return (Object.keys(labels) as Block[]).map(id => ({ id, visible: id !== 'tools' }));
}

// 只解读已知卡片，跳过旧版本中已移除或重复的项，新增项接在末尾。
export function homeOrder(raw: string): Item[] {
  if (!raw) return defaults();
  let data: unknown;
  try { data = JSON.parse(raw); }
  catch { return defaults(); }
  if (!Array.isArray(data)) return defaults();
  const seen = new Set<Block>();
  const result: Item[] = [];
  for (const entry of data) {
    if (typeof entry?.id !== 'string' || !Object.prototype.hasOwnProperty.call(labels, entry.id)
        || typeof entry.visible !== 'boolean' || seen.has(entry.id)) continue;
    seen.add(entry.id);
    result.push({ id: entry.id, visible: entry.visible });
  }
  return result.concat(defaults().filter(item => !seen.has(item.id)));
}

function QuickTools() {
  const p = usePalette();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const shortcuts = [
    [tr("分期借还", "Loans"), 'calendar-outline', () => nav.navigate('Plans')],
    [tr("退款报销", "Refunds"), 'return-up-back-outline', () => nav.navigate('Claims')],
    [tr("购物清单", "Shopping"), 'bag-handle-outline', () => nav.navigate('Wishes')],
    [tr("生活回忆", "Memories"), 'images-outline', () => nav.navigate('Memories')],
    [tr("模板", "Templates"), 'copy-outline', () => nav.navigate('Templates')],
  ] as const;
  return <Card style={{ marginHorizontal: spacing.lg, marginVertical: spacing.md, padding: 8 }}>
    <View style={{ flexDirection: 'row' }}>
      {shortcuts.map(([title, icon, open]) => (
        <Pressable accessibilityRole="button" key={title} onPress={open}
          style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center',
            paddingVertical: 8, gap: 6, opacity: pressed ? 0.65 : 1 })}>
          <Icon name={icon} size={21} color={p.primary} />
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...typography.micro, color: p.text }}>{title}</Text>
        </Pressable>
      ))}
    </View>
  </Card>;
}

export default function HomeOrder({ cards, onOpenChange }: { cards: Cards; onOpenChange: (open: boolean) => void }) {
  const p = usePalette();
  const { refresh } = useApp();
  const raw = getSettingSync('home_order');
  const order = useMemo(() => homeOrder(raw), [raw]);
  const [draft, setDraft] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const saving = useRef(false);
  const close = () => {
    if (saving.current) return;
    setDraft(null);
    onOpenChange(false);
  };
  const save = async () => {
    if (!draft || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(false);
    try {
      await setSetting('home_order', JSON.stringify(draft));
      refresh();
      setDraft(null);
      onOpenChange(false);
    } catch {
      setError(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const move = (index: number, step: number) => {
    if (!draft || !draft[index + step]) return;
    const next = draft.slice();
    const item = next.splice(index, 1)[0];
    next.splice(index + step, 0, item);
    setDraft(next);
  };
  return <>
    {order.filter(item => item.visible).map(({ id }) => (
      <React.Fragment key={id}>{id === 'tools' ? <QuickTools /> : cards[id]}</React.Fragment>
    ))}
    <Pressable accessibilityRole="button" onPress={() => {
      setError(false);
      setDraft(order);
      onOpenChange(true);
    }} style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 16, minHeight: 48 }}>
      <Icon name="options-outline" size={17} color={p.textSecondary} />
      <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("自定义首页", "Customize Home")}</Text>
    </Pressable>
    {draft && <Sheet visible onClose={close} title={tr("自定义首页", "Customize Home")}
      right={<Pressable onPress={save} disabled={busy} hitSlop={10}>
        <Text style={{ ...typography.bodyStrong, color: p.primary }}>{busy ? tr("保存中", "Saving") : tr("保存", "Save")}</Text>
      </Pressable>}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: 8, gap: 5 }}>
        <Text style={{ ...typography.caption, color: p.textSecondary, lineHeight: 19, marginBottom: 6 }}>
          {tr("按箭头调整顺序，点名称显示或隐藏。账本、收支和「记一笔」始终保留。", "Use arrows to reorder. Tap a name to show or hide it. The ledger, totals and Add entry stay visible.")}
        </Text>
        {draft.map(({ id, visible }, i) => (
          <View key={id} style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: p.divider }}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: visible }} disabled={busy}
              onPress={() => setDraft(draft.map(item => item.id === id ? { ...item, visible: !visible } : item))}
              style={{ flex: 1, flexDirection: 'row', gap: 10, minHeight: 46, alignItems: 'center' }}>
              <Icon name={visible ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={visible ? p.primary : p.textTertiary} />
              <Text style={{ ...typography.body, flex: 1, color: visible ? p.text : p.textSecondary }}>{labels[id]()}</Text>
            </Pressable>
            {[-1, 1].map(step => {
              const disabled = !draft[i + step] || busy;
              return <Pressable key={step} accessibilityRole="button" accessibilityLabel={(step < 0 ? tr("上移", "Move up ") : tr("下移", "Move down ")) + labels[id]()}
                accessibilityState={{ disabled }} disabled={disabled} onPress={() => move(i, step)}
                style={{ alignItems: 'center', justifyContent: 'center', width: 44, height: 44, opacity: disabled ? 0.24 : 1 }}>
                <Icon name={step < 0 ? 'arrow-up' : 'arrow-down'} size={19} color={p.primary} />
              </Pressable>;
            })}
          </View>
        ))}
        {error && <Text accessibilityLiveRegion="polite" style={{ ...typography.caption, color: p.danger }}>{tr("保存失败，调整仍在，请重试。", "Could not save. Try again to keep these changes.")}</Text>}
        <Button variant="ghost" disabled={busy} title={tr("恢复默认布局", "Restore default layout")} onPress={() => setDraft(defaults())} />
      </View>
    </Sheet>}
  </>;
}

