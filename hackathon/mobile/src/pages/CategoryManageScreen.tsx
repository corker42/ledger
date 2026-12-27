import { t as tr, label as displayName } from '../i18n';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography } from '../theme/tokens';
import { Button, Card, Chip, Icon, IconCircle, Input, Segmented, Sheet } from '../components/ui';
import { CategoryEditor, type CategoryDraft } from '../components/CategoryEditor';
import { countTransactionsInCategory, deleteCategory, listCategoryTree } from '../repo/categories';
import type { CategoryNode } from '../db/types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Strategy = 'cascade' | 'migrate' | 'reparent';

function destinations(nodes: CategoryNode[], skipId: number, prefix = ''): { id: number; label: string }[] {
  return nodes.flatMap(node => {
    if (node.id === skipId) return [];
    const label = prefix + displayName(node.name);
    return [{ id: node.id, label }, ...destinations(node.children, skipId, label + ' › ')];
  });
}

function DeleteCategorySheet({ target, tree, close }: {
  target: CategoryNode;
  tree: CategoryNode[];
  close: () => void;
}) {
  const p = usePalette();
  const { refresh } = useApp();
  const count = useQuery(() => countTransactionsInCategory(target.id), [target.id]);
  const [query, setQuery] = useState('');
  const [destination, setDestination] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const choices = destinations(tree, target.id);
  const selected = choices.find(item => item.id === destination);
  const matching = choices.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()));
  const hasChildren = target.children.length > 0;

  const remove = async (strategy: Strategy) => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      await deleteCategory(target.id, strategy, selected?.id);
      close();
      refresh();
    } catch (e) {
      writing.current = false;
      setBusy(false);
      Alert.alert(tr('删除失败', 'Could not delete'), e instanceof Error ? e.message : String(e));
    }
  };

  const ask = (strategy: Strategy) => {
    const scope = hasChildren ? tr('这个分类和全部下级分类', 'this category and all subcategories') : tr('这个分类', 'this category');
    const message = strategy === 'reparent'
      ? tr('下级分类会提升一级。直接记在这里的账单和周期规则会变为未分类。', 'Subcategories will move up one level. Direct entries and recurring rules here will become uncategorized.')
      : tr('将删除', 'Remove ') + scope + tr('，', '. ') + (strategy === 'migrate'
        ? tr('账单和周期规则会转入「', 'Entries and recurring rules will move to “') + selected?.label + tr('」。', '”.') : tr('账单和周期规则会变为未分类。', 'Entries and recurring rules will become uncategorized.'));
    Alert.alert(tr('删除「' + target.name + '」？', 'Delete “' + displayName(target.name) + '”?'), message + tr('已删除分类的预算也会移除。', ' Budgets for deleted categories will also be removed.'), [
      { text: tr('取消', 'Cancel'), style: 'cancel' },
      { text: tr('确认删除', 'Delete'), style: 'destructive', onPress: () => remove(strategy) },
    ]);
  };

  return (
    <Sheet visible onClose={() => { if (!writing.current) close(); }} title={tr('删除分类', 'Delete category')}>
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 12 }}>
        <Text style={{ ...typography.bodyStrong, color: p.text }}>{displayName(target.name)}</Text>
        {count.error ? <Button title={tr('读取账单失败，点此重试', 'Retry loading entries')} onPress={count.reload} /> :
          count.data == null ? <Text style={{ color: p.textSecondary }}>{tr('正在核对账单…', 'Checking entries…')}</Text> : <>
            <Text style={{ ...typography.caption, color: p.textSecondary }}>
              {hasChildren ? tr('含下级分类，共 ', 'Entries including subcategories · ') : tr('共 ', 'Entries · ')}{count.data}{tr(' 笔账单。删除分类会移除对应预算，保留账单。', '. Deleting categories removes their budgets but keeps the entries.')}
            </Text>
            {hasChildren && <Button title={tr('保留下级分类，提升一级', 'Keep and promote subcategories')} variant="soft" disabled={busy} onPress={() => ask('reparent')} />}
            {choices.length > 0 && <>
              <Input value={query} onChangeText={value => { setQuery(value); setDestination(null); }}
                placeholder={tr('搜索要转入的分类', 'Search destination categories')} />
              <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
                {matching.map(item => (
                  <Chip key={item.id} label={item.label} active={destination === item.id} onPress={() => setDestination(item.id)} />
                ))}
                {!matching.length && <Text style={{ color: p.textSecondary }}>{tr('没有找到可转入的分类', 'No matching categories')}</Text>}
              </ScrollView>
              <Button title={tr('迁移到所选分类后删除', 'Move entries and delete')} variant="soft" disabled={busy || !selected} onPress={() => ask('migrate')} />
            </>}
            <Button title={count.data ? tr('删除分类，账单改为未分类', 'Delete and unassign entries') : tr('删除分类', 'Delete category')} variant="soft" danger
              disabled={busy} onPress={() => ask('cascade')} />
          </>}
      </View>
    </Sheet>
  );
}

export default function CategoryManageScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const [type, setType] = useState<CategoryNode['type']>('expense');
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CategoryNode | null>(null);
  const [expanded, setExpanded] = useState<number | null | undefined>();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const revealNewRoot = useRef(false);
  const treeQ = useQuery(() => listCategoryTree(type), [type]);
  const tree = treeQ.data?.filter(node => node.type === type) ?? [];
  const openId = expanded === undefined ? tree[0]?.id : expanded;

  const addButton = (parents: CategoryNode[]) => {
    const level = parents.length === 1 ? '二级' : '三级';
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={tr('在' + parents[parents.length - 1].name + '下新增' + level + '分类', 'Add a subcategory to ' + displayName(parents[parents.length - 1].name))}
        onPress={() => setDraft({ parents })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingHorizontal: 6 }}>
        <Icon name="add" size={16} color={p.primary} />
        <Text style={{ ...typography.caption, color: p.primary }}>{tr(level, 'Sub')}</Text>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
        <Pressable accessibilityLabel={tr('返回', 'Back')} onPress={() => nav.goBack()} style={{ paddingVertical: 10, width: 64 }}>
          <Icon name="chevron-back" size={24} color={p.text} />
        </Pressable>
        <Text style={{ ...typography.heading, color: p.text }}>{tr('分类管理', 'Categories')}</Text>
        <Pressable accessibilityLabel={tr('新增一级分类', 'Add category')} onPress={() => setDraft({ parents: [] })}
          style={{ width: 64, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}>
          <Icon name="add" size={18} color={p.primary} />
          <Text style={{ ...typography.bodyStrong, color: p.primary }}>{tr('一级', 'New')}</Text>
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: spacing.lg, gap: 10, paddingBottom: 6 }}>
        <Segmented value={type} onChange={value => {
          setType(value);
          setExpanded(undefined);
          scroll.current?.scrollTo({ y: 0, animated: false });
        }} options={[{ value: 'expense', label: tr('支出', 'Expense') }, { value: 'income', label: tr('收入', 'Income') }]} />
        <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr('点名称或标签编辑，点右侧加号添加下级分类', 'Tap a name to edit, or + to add a subcategory.')}</Text>
      </View>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false}
        onContentSizeChange={() => {
          if (revealNewRoot.current && tree.some(node => node.id === openId)) {
            revealNewRoot.current = false;
            scroll.current?.scrollToEnd({ animated: true });
          }
        }}
        contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: 40, gap: spacing.md }}>
        {treeQ.error && <Button title={tr('分类读取失败，点此重试', 'Retry loading categories')} onPress={treeQ.reload} />}
        {tree.map(root => {
          const open = root.id === openId;
          return (
            <Card key={root.id} padded={false}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: spacing.sm }}>
                <Pressable accessibilityLabel={tr(root.name + '的二级分类', 'Subcategories of ' + displayName(root.name))} accessibilityState={{ expanded: open }}
                  onPress={() => setExpanded(open ? null : root.id)} style={{ width: 40, height: 44,
                    alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: open ? p.primarySoft : undefined }}>
                  <Icon name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={open ? p.primary : p.textSecondary} />
                </Pressable>
                <Pressable accessibilityLabel={tr('编辑', 'Edit ') + displayName(root.name)} onPress={() => setDraft({ parents: [], node: root })}
                  style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <IconCircle name={root.icon} color={root.color} size={34} />
                  <Text numberOfLines={2} style={{ ...typography.bodyStrong, color: p.text, flexShrink: 1 }}>{displayName(root.name)}</Text>
                  <Icon name="create-outline" size={15} color={p.textSecondary} />
                </Pressable>
                {addButton([root])}
              </View>
              {open && root.children.map(child => (
                <View key={child.id} style={{ borderTopWidth: 1, borderTopColor: p.divider, marginLeft: 26, marginRight: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 3, gap: 6 }}>
                    <Pressable accessibilityLabel={tr('编辑', 'Edit ') + displayName(child.name)} onPress={() => setDraft({ parents: [root], node: child })}
                      style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <IconCircle name={child.icon} color={child.color} size={30} />
                      <Text numberOfLines={2} style={{ ...typography.body, color: p.text, flexShrink: 1 }}>{displayName(child.name)}</Text>
                      <Icon name="create-outline" size={14} color={p.textSecondary} />
                    </Pressable>
                    {addButton([root, child])}
                  </View>
                  {child.children.length > 0 && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: 14, gap: 6, paddingBottom: 10 }}>
                      {child.children.map(leaf => (
                        <Chip key={leaf.id} label={displayName(leaf.name)} icon={leaf.icon} style={{ minHeight: 38, maxWidth: '100%' }}
                          onPress={() => setDraft({ parents: [root, child], node: leaf })} />
                      ))}
                    </View>
                  )}
                </View>
              ))}
              {open && !root.children.length && <Text style={{ color: p.textSecondary, ...typography.caption,
                paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>{tr('可直接记在这里，也可添加二级分类', 'Use this category or add subcategories.')}</Text>}
            </Card>
          );
        })}
        <Button title={tr('新增一级分类', 'Add category')} variant="soft" icon="add" onPress={() => setDraft({ parents: [] })} />
      </ScrollView>
      {draft && <CategoryEditor {...draft} type={type} roots={tree} onClose={() => setDraft(null)}
        onDelete={node => { setDraft(null); setDeleteTarget(node); }}
        onSaved={id => {
          if (!draft.node) {
            revealNewRoot.current = !draft.parents.length;
            setExpanded(draft.parents[0]?.id ?? id);
          }
          setDraft(null);
        }} />}
      {deleteTarget && <DeleteCategorySheet target={deleteTarget} tree={tree} close={() => setDeleteTarget(null)} />}
    </View>
  );
}
