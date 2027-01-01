import { WidgetEntry } from './src/components/WidgetEntry';
import { TopUpResultProvider } from './src/components/TopUpResult';
import React from 'react';
import { ActivityIndicator, Modal, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/store/AppContext';
import AppNavigator from './src/navigation/AppNavigator';
import LockScreen, { useLockGate } from './src/pages/LockScreen';
import { t } from './src/i18n';

function Root() {
  const { ready, bootError, isDark, palette } = useApp();
  const { admitted, locked, active, unlock, error, canConsumeQuick } = useLockGate(ready);

  if (bootError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ fontSize: 16, fontWeight: '600', marginBottom: 8 }}>{t('启动失败','Could not start AskLedger')}</Text>
        <Text style={{ fontSize: 13, opacity: 0.7, textAlign: 'center' }}>{bootError}</Text>
      </View>
    );
  }

  if (!ready || (!admitted && !locked)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  const cover = <LockScreen onUnlock={unlock} active={active} error={error}/>;
  if (!admitted) return cover;

  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: palette.bg,
      card: palette.card,
      text: palette.text,
      border: palette.border,
      primary: palette.primary,
    },
  };

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={{flex:1}} pointerEvents={locked ? 'none' : 'auto'}
        accessibilityElementsHidden={locked} importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}>
        <NavigationContainer theme={navTheme}>
          <TopUpResultProvider>
            <AppNavigator />
            <WidgetEntry canConsume={canConsumeQuick}/>
          </TopUpResultProvider>
        </NavigationContainer>
      </View>
      {locked && <Modal visible transparent={false} animationType="none" presentationStyle="fullScreen"
        statusBarTranslucent navigationBarTranslucent onRequestClose={()=>{}}>
        {cover}
      </Modal>}
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Root />
      </AppProvider>
    </SafeAreaProvider>
  );
}
