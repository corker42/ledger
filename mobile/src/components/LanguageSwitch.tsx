import React, {useRef} from 'react';
import {Alert, Pressable, Text} from 'react-native';
import {useApp} from '../store/AppContext';
import {t} from '../i18n';

export function LanguageSwitch() {
  const {language, changeLanguage, palette:p} = useApp();
  const pending = useRef(false);
  const toggle = async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      await changeLanguage(language === 'en' ? 'zh' : 'en');
    } catch {
      Alert.alert(t('语言切换失败','Could not change language'),t('请稍后重试。','Please try again.'));
    } finally {
      pending.current = false;
    }
  };
  return <Pressable onPress={toggle} accessibilityRole="button" hitSlop={4}
    accessibilityLabel={t('切换到英文','Switch to Chinese')}
    style={({pressed})=>({borderRadius:12, paddingHorizontal:10, minHeight:36, justifyContent:'center',
      backgroundColor:p.primarySoft,opacity:pressed?0.7:1})}>
    <Text style={{color:p.primary, fontWeight:'700', fontSize:14}}>{t('English','中文')}</Text>
  </Pressable>;
}
