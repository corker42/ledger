import { label as displayName } from '../i18n';
import React, { useRef } from 'react';
import { ScrollView, View } from 'react-native';
import type { Category } from '../db/types';
import { Chip } from './ui';

interface Props {
  categories: Category[];
  value: number | null;
  onChange: (id: number | null) => void;
  resetLabel?: string;
}

function Level({ categories, value, onChange, resetLabel }: Props) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  return (
    <ScrollView horizontal ref={ref} showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
      {resetLabel && <Chip label={resetLabel} active={value == null} onPress={() => onChange(null)} />}
      {categories.map(c => (
        <View key={c.id} onLayout={e => {
          if (value === c.id) ref.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 48), animated: false });
        }}>
          <Chip label={displayName(c.name)} icon={c.icon} active={value === c.id} onPress={() => onChange(c.id)} style={{ minHeight: 38 }} />
        </View>
      ))}
    </ScrollView>
  );
}

// 点已选中的上级就回到这一层。每行以父 ID 为键，切换分支时横向滚动归零。
export function CategoryPathPicker({ categories, value, onChange, resetLabel }: Props) {
  const path: number[] = [];
  let node = categories.find(c => c.id === value);
  while (node && path.length < 3) {
    path.unshift(node.id);
    const parent = node.parent_id;
    node = categories.find(c => c.id === parent);
  }
  return (
    <View style={{ gap: 7 }}>
      {[null, ...path.slice(0, 2)].map((parent, i) => {
        const items = categories.filter(c => c.parent_id === parent);
        return items.length ? <Level key={parent ?? 'root'} categories={items} value={path[i] ?? null}
          onChange={onChange} resetLabel={i === 0 ? resetLabel : undefined} /> : null;
      })}
    </View>
  );
}
