import { t as tr, label as displayName } from '../i18n';
import React, { useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, Text, View } from 'react-native';
import { CATEGORY_COLORS } from '../db/seed';
import type { CategoryNode } from '../db/types';
import { createCategory, updateCategory } from '../repo/categories';
import { useApp, usePalette } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';
import { IconGallery } from './IconGallery';
import { Button, Icon, IconCircle, Input, Sheet } from './ui';

export interface CategoryDraft {
  parents: CategoryNode[];
  node?: CategoryNode;
}

interface Props extends CategoryDraft {
  type: CategoryNode['type'];
  roots: CategoryNode[];
  onClose: () => void;
  onSaved: (id: number) => void;
  onDelete?: (node: CategoryNode) => void;
  selectOnSave?: boolean;
}

// 编辑器按次挂载，新增分类默认沿用父分类的主题图标和报表颜色。
export function CategoryEditor({ parents, node, type, roots, onClose, onSaved, onDelete, selectOnSave }: Props) {
  const p = usePalette();
  const { refresh } = useApp();
  const parent = parents[parents.length - 1];
  const [name, setName] = useState(node?.name ?? '');
  const [icon, setIcon] = useState(node?.icon ?? parent?.icon ?? 'pricetag');
  const [color, setColor] = useState(node?.color ?? parent?.color ?? p.primary);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const level = ['一级', '二级', '三级'][parents.length];
  const title = tr((node ? '编辑' : '新增') + level + '分类', (node ? 'Edit ' : 'New ') + (parents.length ? 'subcategory' : 'category'));
  const save = async () => {
    if (writing.current) return;
    const clean = name.trim();
    if (!clean) return Alert.alert(tr('请输入分类名称', 'Enter a category name'));
    const siblings = parent?.children ?? roots;
    if (siblings.some(n => n.id !== node?.id && n.name.trim().toLowerCase() === clean.toLowerCase())) {
      return Alert.alert(tr('这里已有同名分类', 'Category already exists'), tr('请换一个名称，或返回选择已有分类。', 'Use a different name or choose the existing category.'));
    }
    writing.current = true;
    setBusy(true);
    Keyboard.dismiss();
    let id: number;
    try {
      const fields = { name: clean, icon, color };
      if (node) {
        await updateCategory(node.id, fields);
        id = node.id;
      } else {
        id = await createCategory({ ...fields, type, parent_id: parent?.id ?? null });
      }
    } catch (e) {
      writing.current = false;
      setBusy(false);
      Alert.alert(tr('分类保存失败', 'Could not save category'), e instanceof Error ? e.message : String(e));
      return;
    }
    refresh();
    onSaved(id);
  };

  return (
    <Sheet visible title={title} onClose={() => { if (!writing.current) onClose(); }}
      right={
        <Pressable onPress={save} disabled={busy || !name.trim()} accessibilityRole="button"
          style={{ paddingVertical: 6, opacity: busy || !name.trim() ? 0.5 : 1 }}>
          <Text style={{ ...typography.bodyStrong, color: p.primary }}>{tr('保存', 'Save')}</Text>
        </Pressable>
      }>
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.sm }}>
        <Text style={{ ...typography.caption, color: p.textSecondary }}>
          {[type === 'income' ? tr('收入', 'Income') : tr('支出', 'Expense'), ...parents.map(n => displayName(n.name))].join('  ›  ')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconCircle name={icon} color={color} size={42} />
          <Input style={{ flex: 1 }} autoFocus={!node} value={name} onChangeText={setName}
            placeholder={parent?.name === '水果' ? tr('例如：蓝莓', 'e.g. Blueberries') : tr('输入分类名称', 'Category name')}
            onSubmitEditing={save} returnKeyType="done" />
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
          onPress={() => { Keyboard.dismiss(); setExpanded(!expanded); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42 }}>
          <View style={{ backgroundColor: color, width: 14, height: 14, borderRadius: 7 }} />
          <Text style={{ ...typography.body, color: p.text, flex: 1 }}>{tr('图标与报表颜色', 'Icon and chart color')}</Text>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={p.textSecondary} />
        </Pressable>
        {expanded && <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {[...new Set([parent?.color ?? p.primary, node?.color ?? p.primary, ...CATEGORY_COLORS])].map(c => (
              <Pressable key={c} accessibilityRole="button" accessibilityLabel={tr('颜色 ', 'Color ') + c}
                accessibilityState={{ selected: c === color }} onPress={() => setColor(c)}
                style={{ padding: 3, borderRadius: 20, borderWidth: 2, borderColor: c === color ? p.text : 'transparent' }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c }} />
              </Pressable>
            ))}
          </View>
          <IconGallery value={icon} select={setIcon} />
        </>}
        <Button loading={busy} disabled={!name.trim()} title={selectOnSave ? tr('保存并选用', 'Save and use') : tr('保存分类', 'Save category')} onPress={save} />
        {node && onDelete && <Button title={tr('删除此分类', 'Delete category')} icon="trash-outline" variant="ghost" danger
          disabled={busy} onPress={() => { Keyboard.dismiss(); onDelete(node); }} />}
      </View>
    </Sheet>
  );
}
