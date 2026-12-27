// 账本管理：新建、编辑、设默认、合并、删除
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography } from '../theme/tokens';
import { Button, Card, Chip, Icon, IconCircle, Input, Sheet } from '../components/ui';
import {
  countLedgerTransactions,
  createLedger,
  deleteLedger,
  listLedgers,
  mergeLedger,
  setDefaultLedger,
  updateLedger,
} from '../repo/ledgers';
import { CATEGORY_COLORS } from '../db/seed';
import type { RootStackParamList } from '../navigation/types';
import type { Ledger } from '../db/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const LEDGER_ICONS = ['book', 'briefcase', 'home', 'airplane', 'heart', 'school', 'storefront', 'wallet'];

export default function LedgerManageScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { refresh, reloadLedgers, ledgerId, setLedgerId } = useApp();

  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('book');
  const [color, setColor] = useState('#2F6BFF');

  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeFrom, setMergeFrom] = useState<Ledger | null>(null);
  const [mergeTo, setMergeTo] = useState<number | null>(null);
  const [counts, setCounts] = useState<Record<number, number>>({});

  const ledgersQ = useQuery(async () => {
    const list = await listLedgers();
    const map: Record<number, number> = {};
    for (const l of list) map[l.id] = await countLedgerTransactions(l.id);
    setCounts(map);
    return list;
  }, []);
  const ledgers = ledgersQ.data ?? [];

  const openCreate = () => {
    setEditId(null);
    setName('');
    setIcon('book');
    setColor('#2F6BFF');
    setEditOpen(true);
  };

  const openEdit = (l: Ledger) => {
    setEditId(l.id);
    setName(l.name);
    setIcon(l.icon);
    setColor(l.color);
    setEditOpen(true);
  };

  const save = async () => {
    if (!name.trim()) {
      Alert.alert('请输入账本名称');
      return;
    }
    if (editId == null) await createLedger({ name, icon, color });
    else await updateLedger(editId, { name: name.trim(), icon, color });
    setEditOpen(false);
    await reloadLedgers();
    refresh();
  };

  const remove = (l: Ledger) => {
    if (ledgers.length <= 1) {
      Alert.alert('至少保留一个账本');
      return;
    }
    Alert.alert(
      `删除「${l.name}」`,
      `该账本下有 ${counts[l.id] ?? 0} 笔流水。模板、分期借还、订阅、购物清单和年度预算也会被删除，无法恢复。请先备份。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            try { await deleteLedger(l.id); } catch { Alert.alert('未能删除账本','请检查账户与关联记录，账本未被删除。');return; }
            await reloadLedgers();
            refresh();
          },
        },
      ],
    );
  };

  const doMerge = async () => {
    if (!mergeFrom || mergeTo == null) return;
    try { await mergeLedger(mergeFrom.id, mergeTo); }
    catch(e){
      const duplicate=String(e).includes('transactions.import_ref');
      Alert.alert('未能合并，两个账本已保留',duplicate?'发现相同的平台交易单号，请先核对两本的导入记录。':'请核对关联的流水和账户后重试。');
      return;
    }
    setMergeOpen(false);
    await reloadLedgers();
    refresh();
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
        }}
      >
        <Pressable onPress={() => nav.goBack()} hitSlop={10} style={{ padding: 6 }}>
          <Icon name="chevron-back" size={24} color={p.text} />
        </Pressable>
        <Text style={{ ...typography.heading, color: p.text }}>账本管理</Text>
        <Pressable onPress={openCreate} hitSlop={10} style={{ padding: 6 }}>
          <Icon name="add" size={24} color={p.primary} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}>
        <Text style={{ ...typography.caption, color: p.textTertiary }}>
          账本用来把不同用途的流水分开，比如「日常」「装修」「旅行」。每笔流水只属于一个账本。
        </Text>

        {ledgers.map((l) => (
          <Card key={l.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconCircle name={l.icon} color={l.color} size={44} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ ...typography.bodyStrong, color: p.text }}>{l.name}</Text>
                  {l.is_default ? (
                    <View
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 1,
                        borderRadius: 4,
                        backgroundColor: p.primarySoft,
                      }}
                    >
                      <Text style={{ ...typography.micro, color: p.primary }}>默认</Text>
                    </View>
                  ) : null}
                  {l.id === ledgerId ? (
                    <View
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 1,
                        borderRadius: 4,
                        backgroundColor: p.incomeSoft,
                      }}
                    >
                      <Text style={{ ...typography.micro, color: p.income }}>当前</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }}>
                  {counts[l.id] ?? 0} 笔流水
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md }}>
              {l.id !== ledgerId ? (
                <Chip
                  label="设为当前"
                  icon="checkmark-circle-outline"
                  onPress={() => {
                    setLedgerId(l.id);
                    refresh();
                  }}
                />
              ) : null}
              {!l.is_default ? (
                <Chip
                  label="设为默认"
                  icon="star-outline"
                  onPress={async () => {
                    await setDefaultLedger(l.id);
                    await reloadLedgers();
                    refresh();
                  }}
                />
              ) : null}
              <Chip label="编辑" icon="create-outline" onPress={() => openEdit(l)} />
              {ledgers.length > 1 ? (
                <Chip
                  label="合并到…"
                  icon="git-merge-outline"
                  onPress={() => {
                    setMergeFrom(l);
                    setMergeTo(null);
                    setMergeOpen(true);
                  }}
                />
              ) : null}
              {ledgers.length > 1 ? (
                <Chip label="删除" icon="trash-outline" onPress={() => remove(l)} />
              ) : null}
            </View>
          </Card>
        ))}

        <Button title="新建账本" variant="soft" icon="add" onPress={openCreate} />
      </ScrollView>

      <Sheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        title={editId == null ? '新建账本' : '编辑账本'}
      >
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 12 }}>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>名称</Text>
            <Input value={name} onChangeText={setName} placeholder="例如：装修账本" autoFocus />
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>颜色</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {CATEGORY_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: c,
                    borderWidth: color === c ? 3 : 0,
                    borderColor: p.text,
                  }}
                />
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>图标</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {LEDGER_ICONS.map((ic) => (
                <Pressable
                  key={ic}
                  onPress={() => setIcon(ic)}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: radius.md,
                    backgroundColor: icon === ic ? color : p.cardAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name={ic} size={20} color={icon === ic ? '#fff' : p.textSecondary} />
                </Pressable>
              ))}
            </View>
          </View>
          <Button title="保存" onPress={save} />
        </View>
      </Sheet>

      <Sheet visible={mergeOpen} onClose={() => setMergeOpen(false)} title="合并账本">
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 12 }}>
          <Text style={{ ...typography.caption, color: p.textTertiary }}>
            把「{mergeFrom?.name}」的 {counts[mergeFrom?.id ?? 0] ?? 0} 笔流水全部并入目标账本，然后删除原账本。
          </Text>
          <View style={{ gap: 8 }}>
            {ledgers
              .filter((l) => l.id !== mergeFrom?.id)
              .map((l) => (
                <Pressable
                  key={l.id}
                  onPress={() => setMergeTo(l.id)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    padding: 12,
                    borderRadius: radius.md,
                    backgroundColor: mergeTo === l.id ? p.primarySoft : p.cardAlt,
                  }}
                >
                  <IconCircle name={l.icon} color={l.color} size={32} iconSize={16} />
                  <Text style={{ ...typography.body, color: p.text, flex: 1 }}>{l.name}</Text>
                  {mergeTo === l.id ? <Icon name="checkmark" size={18} color={p.primary} /> : null}
                </Pressable>
              ))}
          </View>
          <Button title="确认合并" disabled={mergeTo == null} onPress={doMerge} />
        </View>
      </Sheet>
    </View>
  );
}
