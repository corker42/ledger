import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
import { ToolBox } from '../components/ToolBox';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { VoiceSettings } from '../speech/ReadAloud';
// 我的：账本/分类/预算/周期/存钱罐/数据管理 + 外观与安全
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as LocalAuthentication from 'expo-local-authentication';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography, THEMES, WORLDS } from '../theme/tokens';
import {bookCurrency} from '../i18n';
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
        Alert.alert(tr("无法启用","Unable to enable"), tr("请先在系统设置里录入指纹或面容。","Set up fingerprint or face unlock on your device first."));
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({ promptMessage:tr("验证以启用应用锁","Authenticate to enable app lock") });
      if (res.success) await setBool('biometric', true);
    } catch {
      Alert.alert(tr("未能更改应用锁","Could not change app lock"), tr("请检查系统身份验证设置后重试。","Check device authentication settings and try again."));
    } finally {
      toggling.current = false;
    }
  };

  const themeLabel =
    themeMode === 'system' ? tr("跟随系统","System") : themeMode === 'light' ? tr("浅色","Light") : tr("深色","Dark");

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ flexDirection:'row', alignItems:'center', justifyContent:'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <Text style={{ ...typography.title, color: p.text }}>{tr("我的","Settings")}</Text>
        <LanguageSwitch/>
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
                {displayLabel(ledgers.find((l) => l.id === ledgerId)?.name ?? '账本')}
              </Text>
              <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }}>
                {tr('账本','Ledgers')} {ledgers.length} · {tr('流水','Entries')} {statQ.data?.tx ?? 0} · {tr('账户','Accounts')} {statQ.data?.accounts ?? 0}
              </Text>
            </View>
          </View>
        </Card>

        <Card padded={false}>
          <Row title={tr("主题与宠物","Theme & pet")} subtitle={displayLabel(THEMES.find(t=>t.id===themeId)?.name ?? "")}
            left={<IconCircle name="color-palette-outline" color={p.primary} size={36}/>}
            chevron onPress={()=>setThemeOpen(true)} />
          <Divider style={{marginLeft:62}}/>
          <Row title={tr("陪伴纪念册","Pet journal")} subtitle={tr("记账天数、成长印记与收藏","Activity, milestones and badges")}
            left={<IconCircle name="paw-outline" color={p.primary} size={36}/>}
            chevron onPress={()=>nav.navigate('CompanionBook')} />
          <Divider style={{marginLeft:62}}/>
          <Row title={tr("资产与账户","Accounts")} subtitle={tr("净资产、转账、余额调节","Net worth, transfers and adjustments")}
            left={<IconCircle name="wallet-outline" color={p.primary} size={36}/>}
            chevron onPress={()=>nav.navigate('Assets')} />
        </Card>
        {/* 记账设置 */}
        <Card padded={false}>
          <Row
            title={tr("账本管理","Ledgers")}
            subtitle={bookCurrency()+tr(' · 切换币种、新建或合并账本',' · Change currency, create or merge ledgers')}
            left={<IconCircle name="book-outline" color={p.primary} size={34} />}
            chevron
            onPress={() => nav.navigate('LedgerManage')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title={tr("分类管理","Categories")}
            subtitle={tr("自定义三级分类、图标与配色","Customize groups, icons and colors")}
            left={<IconCircle name="pricetags-outline" color={p.expense} size={34} />}
            chevron
            onPress={() => nav.navigate('CategoryManage')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title={tr("预算","Budget")}
            subtitle={tr("总预算、分类预算、结余结转","Monthly limits and rollovers")}
            left={<IconCircle name="pie-chart-outline" color={p.warning} size={34} />}
            chevron
            onPress={() => nav.navigate('Budget')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title={tr("周期记账","Recurring entries")}
            subtitle={tr("房租、订阅、工资等自动入账","Schedule rent, subscriptions or pay")}
            left={<IconCircle name="repeat" color={p.transfer} size={34} />}
            chevron
            onPress={() => nav.navigate('Recurring')}
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title={tr("存钱罐","Savings")}
            subtitle={tr("目标储蓄、四种存钱模式","Goals and four saving plans")}
            left={<IconCircle name="flag-outline" color={p.income} size={34} />}
            chevron
            onPress={() => nav.navigate('Goals')}
          />
        </Card>

        {/* 数据 */}
        <Card padded={false}>
          <Row
            title={tr("导入 / 导出 / 备份","Import, export & backup")}
            subtitle={tr("导入微信、支付宝明细，备份账单和附件","Import WeChat or Alipay files. Back up entries and receipts.")}
            left={<IconCircle name="cloud-download-outline" color={p.primary} size={34} />}
            chevron
            onPress={() => nav.navigate('Data')}
          />
        </Card>

        {/* 外观与安全 */}
        <Card padded={false}>
          {!WORLDS.some(w=>w.id===themeId) && themeId!=='night' ? <>
          <Row
            title={tr("外观","Appearance")}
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
          <VoiceSettings/>
          <Row
            title={tr("隐藏金额","Hide amounts")}
            subtitle={tr("在公共场合把金额显示为 ****","Replace amounts with ****")}
            left={<IconCircle name="eye-off-outline" color={p.textSecondary} size={34} />}
            right={
              <Chip
                label={hideAmount ? tr("已开启","On") : tr("关闭","Off")}
                active={hideAmount}
                onPress={() => setHideAmount(!hideAmount)}
              />
            }
          />
          <Divider style={{ marginLeft: 62 }} />
          <Row
            title={tr("生物识别锁","App lock")}
            subtitle={tr("启动应用或从后台返回时验证身份","Authenticate on launch and return")}
            left={<IconCircle name="finger-print-outline" color={p.income} size={34} />}
            right={
              <Chip
                label={biometric ? tr("已开启","On") : tr("关闭","Off")}
                active={biometric}
                onPress={toggleBiometric}
              />
            }
          />
        </Card>

        {/* 关于 */}
        <Card padded={false}>
          <Row
            title={tr("关于","About")}
            subtitle={tr("本地优先 · 无账号 · 无广告 · 数据完全属于你","Local-first · No account or ads")}
            left={<IconCircle name="information-circle-outline" color={p.textSecondary} size={34} />}
            chevron
            onPress={() => setAboutOpen(true)}
          />
        </Card>
      </ScrollView>

      {/* 主题选择 */}
      <WorldPicker visible={themeOpen} onClose={() => setThemeOpen(false)} />

      <Sheet visible={modeOpen} onClose={() => setModeOpen(false)} title={tr("外观","Appearance")}>
        <View style={{ paddingHorizontal: spacing.lg, gap: 8, paddingBottom: 12 }}>
          {(
            [
              { v: 'system', l: tr("跟随系统","System") },
              { v: 'light', l: tr("浅色","Light") },
              { v: 'dark', l: tr("深色","Dark") },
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
              {tr("「夜阑」主题只有深色外观，此设置对它无效。","The Midnight theme always uses dark mode.")}
            </Text>
          ) : null}
        </View>
      </Sheet>

      <Sheet visible={aboutOpen} onClose={() => setAboutOpen(false)} title={tr("关于","About")}>
        <View style={{ paddingHorizontal: spacing.lg, gap: 12, paddingBottom: 12 }}>
          <Text style={{ ...typography.heading, color: p.text }}>{tr("台账 2.5.0 · 另一天","AskLedger 2.5.0 · Another Day")}</Text>
          <Text style={{ ...typography.body, color: p.textSecondary, lineHeight: 22 }}>
              {currencyLabel('账本按人民币在本机核算。主动查汇率只请求公开汇率表。选配的模型服务会收到问句、月份和视图。外部地图服务会收到确认发送的地点，语音输入、地名解析和系统备份也可能联网。点按朗读在本机完成。卸载前请先导出备份。','Entries use CNY and are calculated on your device. Rate lookup requests a public table. Optional model services receive the question, month and view. Map providers receive a location you confirm. Voice input, geocoding and system backups may use the network. Read-aloud stays on the device. Make a backup before uninstalling.')}
          </Text>
          <View style={{ gap: 6 }}>
            {[
              tr("金额以「分」为整数存储，无浮点误差","Amounts are stored as integer cents."),
              tr("余额由初始余额 + 流水实时计算，不存冗余","Balances use the initial amount and posted entries."),
              tr("备份时请确认文件已保存，换机后再核对附件","Check the backup and verify attachments after moving devices."),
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
