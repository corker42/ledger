import { ToolBox } from '../components/ToolBox';
// 我的：账本/分类/预算/周期/存钱罐/数据管理 + 外观与安全
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as LocalAuthentication from 'expo-local-authentication';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography, THEMES, WORLDS } from '../theme/tokens';
import { Card, Chip, Divider, Icon, IconCircle, Row, Sheet } from '../components/ui';
import { countTransactions } from '../repo/transactions';
import { listAccounts } from '../repo/accounts';
import { lockEnabled, subscribeLock, setBool } from '../repo/settings';
import type { RootStackParamList } from '../navigation/types';
import YearLab from '../YearLab';
import { WorldPicker } from '../components/Worlds';
import type { ThemeMode } from '../store/AppContext';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function SettingsScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { themeMode, setThemeMode, themeId, hideAmount, setHideAmount, ledgers, ledgerId, refresh } =
    useApp();

  const [themeOpen, setThemeOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const biometric = React.useSyncExternalStore(subscribeLock,lockEnabled);
  const toggling = React.useRef(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const statQ = useQuery(async () => {
    const [tx, acc] = await Promise.all([countTransactions({}), listAccounts(true)]);
    return { tx, accounts: acc.length };
  }, []);

  const toggleBiometric = async () => {
    if (toggling.current) return;
    toggling.current = true;
    try {
      if (biometric) {
        await setBool('biometric', false);
        return;
      }
      const has = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!has || !enrolled) {
        Alert.alert('无法启用', '请先在系统设置里录入指纹或面容。');
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({ promptMessage:'验证以启用应用锁' });
      if (res.success) await setBool('biometric', true);
    } catch {
      Alert.alert('未能更改应用锁', '请检查系统身份验证设置后重试。');
    } finally {
      toggling.current = false;
    }
  };

  const themeLabel =
    themeMode === 'system' ? '跟随系统' : themeMode === 'light' ? '浅色' : '深色';

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <Text style={{ ...typography.title, color: p.text }}>我的</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 110, gap: spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        <YearLab/>
        <ToolBox />
        {/* 账本概览 */}
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconCircle name="book" color={p.primary} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ ...typography.heading, color: p.text }}>
                {ledgers.find((l) => l.id === ledgerId)?.name ?? '账本'}
              </Text>
              <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }}>
                共 {ledgers.length} 个账本 · {statQ.data?.tx ?? 0} 笔流水 ·{' '}
                {statQ.data?.accounts ?? 0} 个账户
              </Text>
            </View>
          </View>
        </Card>

        <Card padded={false}>
          <Row title="主题与宠物" subtitle={THEMES.find(t=>t.id===themeId)?.name}
            left={<IconCircle name="color-palette-outline" color={p.primary} size={36}/>}
            chevron onPress={()=>setThemeOpen(true)} />
          <Divider style={{marginLeft:62}}/>
          <Row title="陪伴纪念册" subtitle="记账天数、成长印记与收藏"
            left={<IconCircle name="paw-outline" color={p.primary} size={36}/>}
            chevron onPress={()=>nav.navigate('CompanionBook')} />
          <Divider style={{marginLeft:62}}/>
          <Row title="资产与账户" subtitle="净资产、转账、余额调节"
            left={<IconCircle name="wallet-outline" color={p.primary} size={36}/>}
            chevron onPress={()=>nav.navigate('Assets')} />
        </Card>
        {/* 记账设置 */}
        <Card padded={false}>
          <Row
            title="账本管理"
            subtitle="多账本分账、合并、切换默认"
            left={<IconCircle name="book-outline" color={p.primary} size={34} />}
            chevron
            onPress={() => nav.navigate('LedgerManage')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title="分类管理"
            subtitle="自定义三级分类、图标与配色"
            left={<IconCircle name="pricetags-outline" color={p.expense} size={34} />}
            chevron
            onPress={() => nav.navigate('CategoryManage')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title="预算"
            subtitle="总预算、分类预算、结余结转"
            left={<IconCircle name="pie-chart-outline" color={p.warning} size={34} />}
            chevron
            onPress={() => nav.navigate('Budget')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title="周期记账"
            subtitle="房租、订阅、工资等自动入账"
            left={<IconCircle name="repeat" color={p.transfer} size={34} />}
            chevron
            onPress={() => nav.navigate('Recurring')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title="存钱罐"
            subtitle="目标储蓄、四种存钱模式"
            left={<IconCircle name="flag-outline" color={p.income} size={34} />}
            chevron
            onPress={() => nav.navigate('Goals')}
          />
        </Card>

        {/* 数据 */}
        <Card padded={false}>
          <Row
            title="导入 / 导出 / 备份"
            subtitle="导入微信、支付宝明细，备份账单和附件"
            left={<IconCircle name="cloud-download-outline" color={p.primary} size={34} />}
            chevron
            onPress={() => nav.navigate('Data')}
          />
        </Card>

        {/* 外观与安全 */}
        <Card padded={false}>
          {!WORLDS.some(w=>w.id===themeId) && themeId!=='night' ? <>
          <Row
            title="外观"
            subtitle={themeLabel}
            left={<IconCircle name="contrast-outline" color={p.textSecondary} size={34} />}
            right={
              <Text style={{ ...typography.caption, color: p.textTertiary }}>{themeLabel}</Text>
            }
            chevron
            onPress={() => setModeOpen(true)}
          />
          <Divider style={{ marginLeft: 62 }} />
          </> : null}
          <Row
            title="隐藏金额"
            subtitle="在公共场合把金额显示为 ****"
            left={<IconCircle name="eye-off-outline" color={p.textSecondary} size={34} />}
            right={
              <Chip
                label={hideAmount ? '已开启' : '关闭'}
                active={hideAmount}
                onPress={() => setHideAmount(!hideAmount)}
              />
            }
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title="生物识别锁"
            subtitle="启动应用或从后台返回时验证身份"
            left={<IconCircle name="finger-print-outline" color={p.income} size={34} />}
            right={
              <Chip
                label={biometric ? '已开启' : '关闭'}
                active={biometric}
                onPress={toggleBiometric}
              />
            }
          />
        </Card>

        {/* 关于 */}
        <Card padded={false}>
          <Row
            title="关于"
            subtitle="本地优先 · 无账号 · 无广告 · 数据完全属于你"
            left={<IconCircle name="information-circle-outline" color={p.textSecondary} size={34} />}
            chevron
            onPress={() => setAboutOpen(true)}
          />
        </Card>
      </ScrollView>

      {/* 主题选择 */}
      <WorldPicker visible={themeOpen} onClose={() => setThemeOpen(false)} />

      <Sheet visible={modeOpen} onClose={() => setModeOpen(false)} title="外观">
        <View style={{ paddingHorizontal: spacing.lg, gap: 8, paddingBottom: 12 }}>
          {(
            [
              { v: 'system', l: '跟随系统' },
              { v: 'light', l: '浅色' },
              { v: 'dark', l: '深色' },
            ] as { v: ThemeMode; l: string }[]
          ).map((o) => (
            <Pressable
              key={o.v}
              onPress={() => {
                setThemeMode(o.v);
                setModeOpen(false);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 14,
                paddingHorizontal: 12,
                borderRadius: radius.md,
                backgroundColor: themeMode === o.v ? p.primarySoft : 'transparent',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ ...typography.body, color: p.text }}>{o.l}</Text>
              {themeMode === o.v ? <Icon name="checkmark" size={20} color={p.primary} /> : null}
            </Pressable>
          ))}
          {themeId === 'night' ? (
            <Text style={{ ...typography.micro, color: p.textTertiary, paddingHorizontal: 12 }}>
              「夜阑」主题只有深色外观，此设置对它无效。
            </Text>
          ) : null}
        </View>
      </Sheet>

      <Sheet visible={aboutOpen} onClose={() => setAboutOpen(false)} title="关于">
        <View style={{ paddingHorizontal: spacing.lg, gap: 12, paddingBottom: 12 }}>
          <Text style={{ ...typography.heading, color: p.text }}>台账 1.4.0 · 圣诞雪夜</Text>
          <Text style={{ ...typography.body, color: p.textSecondary, lineHeight: 22 }}>
            所有数据都存在这台手机的本地 SQLite 里，不上传服务器、不需要登录、没有会员墙。
            卸载应用前请先在「导入 / 导出 / 备份」里导出一份备份。
          </Text>
          <View style={{ gap: 6 }}>
            {[
              '金额以「分」为整数存储，无浮点误差',
              '余额由初始余额 + 流水实时计算，不存冗余',
              '备份时请确认文件已保存，换机后再核对附件',
            ].map((t) => (
              <View key={t} style={{ flexDirection: 'row', gap: 8 }}>
                <Icon name="checkmark-circle" size={16} color={p.success} style={{ marginTop: 3 }} />
                <Text style={{ ...typography.caption, color: p.textSecondary, flex: 1, lineHeight: 20 }}>
                  {t}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Sheet>
    </View>
  );
}
