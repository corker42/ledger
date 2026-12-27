import { t as tr, label as displayName } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, View } from 'react-native';
import type { CategoryNode } from '../db/types';
import { usePalette } from '../store/AppContext';
import { radius, spacing, typography } from '../theme/tokens';
import { CategoryEditor } from './CategoryEditor';
import { Chip, Icon, IconCircle } from './ui';

// 账单只保存最终分类。编辑、复制、常用模板都从同一棵树还原路径。
export function categoryPath(nodes: CategoryNode[], id: number | null): CategoryNode[] {
  if (id == null) return [];
  for (const node of nodes) {
    if (node.id === id) return [node];
    const rest = categoryPath(node.children, id);
    if (rest.length) return [node, ...rest];
  }
  return [];
}

interface Props {
  type: CategoryNode['type'];
  roots: CategoryNode[];
  path: CategoryNode[];
  choose: (id: number) => void;
  created: (id: number) => Promise<void>;
  reveal: (bottom: number) => void;
}

export function TransactionCategories({ type, roots, path, choose, created, reveal }: Props) {
  const p = usePalette();
  const [parents, setParents] = useState<CategoryNode[] | null>(null);
  const [root = roots[0], second, third] = path;
  const expandedByTap = useRef<number | null>(null);
  const tabs = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offsets = useRef(new Map<number, { x: number; width: number }>());
  const position = useRef({ left: 0, width: 0 });
  const focusTab = (id: number, animated: boolean) => {
    const tab = offsets.current.get(id);
    const { left, width } = position.current;
    if (!tab || !width) return;
    if (tab.x < left || tab.x + tab.width > left + width) {
      tabs.current?.scrollTo({ x: Math.max(0, tab.x - (width - tab.width) / 2), animated });
    }
  };
  useEffect(() => {
    if (root) focusTab(root.id, true);
  }, [root?.id]);
  const add = (ancestors: CategoryNode[]) => {
    Keyboard.dismiss();
    setParents(ancestors);
  };

  return (
    <View onLayout={event => {
      const { y, height } = event.nativeEvent.layout;
      if (second?.children.length && expandedByTap.current === second.id) {
        expandedByTap.current = null;
        reveal(y + height);
      }
    }} style={{ backgroundColor: p.card, marginHorizontal: spacing.lg, borderRadius: radius.lg, padding: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <ScrollView horizontal ref={tabs} showsHorizontalScrollIndicator={false}
          onLayout={event => {
            position.current.width = event.nativeEvent.layout.width;
            if (root) focusTab(root.id, false);
          }}
          onScroll={event => { position.current.left = event.nativeEvent.contentOffset.x; }}
          scrollEventThrottle={32}
          keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 4 }}>
          {roots.map(n => (
            <View key={n.id} onLayout={event => {
              offsets.current.set(n.id, event.nativeEvent.layout);
              if (n.id === root?.id) focusTab(n.id, false);
            }}>
              <Chip label={displayName(n.name)} icon={n.icon} active={path[0]?.id === n.id}
                style={[{ minHeight: 38 }, !path.length && root === n && { borderWidth: 1, borderColor: p.primary }]}
                onPress={() => choose(n.id)} />
            </View>
          ))}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('新增一级分类', 'Add category')} onPress={() => add([])}
          style={{ minWidth: 40, height: 40, borderRadius: 20, backgroundColor: p.primarySoft,
            alignItems: 'center', justifyContent: 'center', flexDirection: 'row' }}>
          <Icon name="add" size={21} color={p.primary} />
          {!root && <Text style={{ color: p.primary, marginRight: 12 }}>{tr('新增一级分类', 'Add category')}</Text>}
        </Pressable>
      </View>
      {root && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingTop: spacing.sm }}>
          {(root.children.length ? root.children : [root]).map(n => {
            const active = n.id === (second ?? path[0])?.id;
            return (
              <Pressable key={n.id} accessibilityRole="button" accessibilityState={{ selected: active }}
                onPress={() => {
                  expandedByTap.current = n.id;
                  choose(n.id);
                }} style={({ pressed }) => ({
                  width: '25%', alignItems: 'center', paddingVertical: 6, opacity: pressed ? 0.65 : 1,
                })}>
                <IconCircle name={n.icon} size={40} color={active ? p.onPrimary : n.color} bg={active ? p.primary : undefined} />
                <Text numberOfLines={2} style={{ textAlign:'center', ...typography.caption, marginTop: 4,
                  color: active ? p.text : p.textSecondary, fontWeight: active ? '700' : '400' }}>{displayName(n.name)}</Text>
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" accessibilityLabel={tr('在' + root.name + '下新增二级分类', 'Add a subcategory to ' + displayName(root.name))}
            onPress={() => add([root])} style={{ width: '25%', alignItems: 'center', paddingVertical: 6 }}>
            <View style={{ height: 40, width: 40, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed',
              borderColor: p.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="add" size={22} color={p.primary} />
            </View>
            <Text style={{ ...typography.caption, color: p.textSecondary, marginTop: 4 }}>{tr('自定义', 'Custom')}</Text>
          </Pressable>
        </View>
      )}
      {second && (
        <View style={{ marginHorizontal: 4, borderTopWidth: 1, borderTopColor: p.divider, marginTop: 4,
          paddingTop: spacing.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          {second.children.length > 0 && <>
            <Chip label={tr('通用', 'General')} active={!third} onPress={() => choose(second.id)} style={{ minHeight: 36 }} />
            {second.children.map(n => (
              <Chip key={n.id} label={displayName(n.name)} icon={n.icon === second.icon ? undefined : n.icon}
                active={n.id === third?.id} onPress={() => choose(n.id)}
                style={{ minHeight: 36, paddingHorizontal: 10, maxWidth: '100%' }} />
            ))}
          </>}
          <Pressable accessibilityLabel={tr('在' + second.name + '下新增三级分类', 'Add a subcategory to ' + displayName(second.name))} accessibilityRole="button"
            onPress={() => add([root, second])}
            style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 36, gap: 3 }}>
            <Icon name="add-circle-outline" size={16} color={p.primary} />
            <Text style={{ ...typography.caption, color: p.primary }}>{second.children.length ? tr('自定义', 'Custom') : tr('新增三级分类', 'Add subcategory')}</Text>
          </Pressable>
        </View>
      )}
      {parents && <CategoryEditor parents={parents} type={type} roots={roots} selectOnSave
        onClose={() => setParents(null)} onSaved={async id => { await created(id); setParents(null); }} />}
    </View>
  );
}
