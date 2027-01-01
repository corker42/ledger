import { t as tr } from '../i18n';
// 附件照片条：缩略图网格 + 添加/删除 + 大图预览
import React, { useState } from 'react';
import * as Sharing from 'expo-sharing';
import { Alert, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { usePalette } from '../store/AppContext';
import { useSheetAnimation } from '../hooks/useMotion';
import { radius, spacing, typography } from '../theme/tokens';
import { Icon } from './ui';
import { attachmentUri, parseAttachments } from '../utils/attachments';

const THUMB = 76;

export function AttachmentStrip({
  raw,
  onAdd,
  onRemove,
  editable = false,
}: {
  /** transactions.attachments 的原始 JSON */
  raw: string | null | undefined;
  onAdd?: () => void;
  onRemove?: (name: string) => void;
  editable?: boolean;
}) {
  const p = usePalette();
  const [preview, setPreview] = useState<string | null>(null);
  const animation = useSheetAnimation(!!preview, true);
  const names = parseAttachments(raw);

  if (!names.length && !editable) return null;

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {names.map((n) => (
          <Pressable
            key={n}
            onPress={async ()=>{
              if(!n.endsWith('.pdf')){setPreview(n);return;}
              try{
                await Sharing.shareAsync(attachmentUri(n),{mimeType:'application/pdf',dialogTitle:tr('选择应用处理发票', 'Open invoice with')});
              }catch{Alert.alert(tr('无法打开附件', 'Could not open attachment'),tr('请确认发票文件仍保存在本机', 'Check that the invoice is still on this device.'));}
            }}
            style={({ pressed }) => ({
              width: THUMB,
              height: THUMB,
              borderRadius: radius.md,
              overflow: 'hidden',
              backgroundColor: p.cardAlt,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            {n.endsWith('.pdf')?<View style={{flex:1,alignItems:'center',justifyContent:'center',gap:5}}>
              <Icon name="document-text" color={p.primary} size={31}/>
              <Text style={{fontSize:11,color:p.text}}>{tr('PDF 发票', 'PDF invoice')}</Text>
            </View>:<Image
              source={{ uri: attachmentUri(n) }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />}
            {editable && onRemove ? (
              <Pressable
                onPress={e=>{e.stopPropagation();onRemove(n);}}
                hitSlop={6}
                style={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: 'rgba(0,0,0,0.6)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="close" size={14} color="#fff" />
              </Pressable>
            ) : null}
          </Pressable>
        ))}

        {editable && onAdd ? (
          <Pressable
            onPress={onAdd}
            style={({ pressed }) => ({
              width: THUMB,
              height: THUMB,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: p.border,
              borderStyle: 'dashed',
              backgroundColor: p.cardAlt,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Icon name="camera-outline" size={22} color={p.textTertiary} />
            <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr('添加', 'Add')}</Text>
          </Pressable>
        ) : null}
      </View>

      <Modal visible={!!preview} transparent animationType={animation} onRequestClose={() => setPreview(null)}>
        <Pressable
          onPress={() => setPreview(null)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}
        >
          {preview ? (
            <ScrollView
              maximumZoomScale={4}
              minimumZoomScale={1}
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
            >
              <Image
                source={{ uri: attachmentUri(preview) }}
                style={{ width: '100%', height: 420 }}
                resizeMode="contain"
              />
            </ScrollView>
          ) : null}
          <Pressable
            onPress={() => setPreview(null)}
            hitSlop={12}
            style={{ position: 'absolute', top: 56, right: spacing.lg, padding: 8 }}
          >
            <Icon name="close" size={28} color="#fff" />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** 选择「拍照」还是「相册」的底部动作条 */
export function AttachmentSourcePicker({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (source: 'camera' | 'library' | 'pdf') => void;
}) {
  const p = usePalette();
  const animation = useSheetAnimation(visible);
  const item = (icon: string, label: string, source: 'camera' | 'library' | 'pdf') => (
    <Pressable
      onPress={() => {
        onClose();
        onPick(source);
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 16,
        paddingHorizontal: spacing.lg,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon name={icon} size={22} color={p.text} />
      <Text style={{ ...typography.body, color: p.text }}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType={animation} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: p.card,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          paddingBottom: 28,
        }}
      >
        <View style={{ alignItems: 'center', paddingVertical: 12 }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: p.border }} />
        </View>
        {item('camera-outline', tr('拍照或拍小票', 'Take a photo'), 'camera')}
        {item('document-text-outline', tr('添加 PDF 电子发票', 'Attach a PDF invoice'), 'pdf')}
        {item('images-outline', tr('从相册选择', 'Choose a photo'), 'library')}
        <Pressable
          onPress={onClose}
          style={{ alignItems: 'center', paddingVertical: 16, marginTop: 4 }}
        >
          <Text style={{ ...typography.body, color: p.textTertiary }}>{tr('取消', 'Cancel')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
