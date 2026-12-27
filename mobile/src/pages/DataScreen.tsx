// 数据：导入微信/支付宝账单、导出 CSV/JSON、整库备份与恢复
import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as DocumentPicker from 'expo-document-picker';
import { useApp, usePalette } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { radius, spacing, typography } from '../theme/tokens';
import {
  Button,
  Card,
  Chip,
  Divider,
  Icon,
  IconCircle,
  Money,
  Row,
  SectionHeader,
  Sheet,
} from '../components/ui';
import {
  backupDatabase,
  exportJson,
  restoreDatabase,
} from '../utils/exporter';
import { guessCategoryName, type ImportParseResult } from '../utils/importer';
import { listCategoryTree } from '../repo/categories';
import { loadSettings } from '../repo/settings';
import { importBills, listLatestImports, previewBills, undoImport, type LatestImport } from '../repo/importBills';
import ExportSheet from '../components/ExportSheet';
import { File } from 'expo-file-system';
import { formatMoney } from '../utils/format';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
const sourceNames = { wechat: '微信支付', alipay: '支付宝', generic: '通用表格', unknown: '表格' };
const pageSize = 12;

export default function DataScreen() {
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { ledgerId, ledgers, refresh, reloadLedgers, version } = useApp();

  const [exportOpen, setExportOpen] = useState(false);
  const running = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportParseResult | null>(null);
  const [targetLedger, setTargetLedger] = useState<number | null>(ledgerId);
  const [includeMissing, setIncludeMissing] = useState(false);
  const [page, setPage] = useState(0);
  const importing = busy === '导入中';

  const catQ = useQuery(() => listCategoryTree('expense'), []);
  const incCatQ = useQuery(() => listCategoryTree('income'), []);
  const latestQ = useQuery(listLatestImports);
  const checkQ = useQuery(async () => {
    if (!preview || !targetLedger) return null;
    const result = await previewBills(targetLedger, preview.drafts);
    return { preview, targetLedger, version, result };
  }, [preview, targetLedger]);
  // useQuery 会保留上次查询结果。换文件、换账本或刷新期间不能沿用旧的去重结果。
  const checked = checkQ.data;
  const check = checked && !checkQ.error && checked.preview === preview &&
    checked.targetLedger === targetLedger && checked.version === version ? checked.result : null;
  const newCount = check
    ? check.states.length - check.inLedger - check.inFile - (includeMissing ? 0 : check.missing)
    : 0;
  const prior = latestQ.data?.find((item) => item.ledger_id === targetLedger);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    try {
      setBusy(label);
      await fn();
    } catch (e) {
      Alert.alert('操作失败', e instanceof Error ? e.message : String(e));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  /* ---------- 导入 ---------- */
  const pickBill = () => run('解析中', async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const src = new File(res.assets[0].uri);
    if (src.size > 12 * 1024 * 1024) throw new Error('文件过大，请按月导出');
    const { parseBillFile } = await import('../utils/billFile');
    const parsed = parseBillFile(await src.bytes());
    if (parsed.drafts.length === 0) {
      Alert.alert('没有可导入的记录', parsed.errors.join('\n') || '文件内容无法识别');
      return;
    }
    setIncludeMissing(false);
    setPage(0);
    setTargetLedger(ledgerId ?? ledgers[0]?.id ?? null);
    setPreview(parsed);
  });

  const doImport = () => run('导入中', async () => {
    if (!preview || !targetLedger || !check || !newCount) return;
    const expTree = catQ.data ?? [];
    const incTree = incCatQ.data ?? [];
    if (!expTree.length || !incTree.length) throw Error('请先准备收支分类');
    const rows = preview.drafts.filter((_, i) =>
      check.states[i] === 'new' || (check.states[i] === 'unverified' && includeMissing));
    const { imported, duplicate } = await importBills(targetLedger, rows, expTree, incTree);
    setPreview(null);
    refresh();
    const skipped = check.inFile + check.inLedger + duplicate;
    const missing = !includeMissing && check.missing ? `另有 ${check.missing} 笔无单号记录未导入。` : '';
    Alert.alert('导入完成', `新增 ${imported} 笔，跳过重复 ${skipped} 笔。${missing}`);
  });

  const confirmUndo = (batch: LatestImport) => {
    if (busy || !batch.eligible) return;
    Alert.alert(
      `撤销「${batch.ledger_name}」的导入？`,
      `${batch.created_at} 从${sourceNames[batch.source]}导入了 ${batch.imported} 笔。\n\n将删除其中 ${batch.eligible} 笔未改动的流水，无法恢复。已编辑、加过附件或关联过 AA 的流水会保留。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: `删除 ${batch.eligible} 笔`, style: 'destructive',
          onPress: () => run('撤销中', async () => {
            try {
              const removed = await undoImport(batch);
              Alert.alert('已撤销', `已删除 ${removed} 笔流水。`);
            } finally {
              refresh();
            }
          }),
        },
      ],
    );
  };

  /* ---------- 恢复 ---------- */
  const pickBackup = async () => {
    if (running.current) return;
    const res = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    Alert.alert(
      '恢复备份',
      '当前设备上的全部数据会被备份文件覆盖，且无法撤销。确定继续？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '覆盖恢复',
          style: 'destructive',
          onPress: () =>
            run('恢复中', async () => {
              await restoreDatabase(res.assets[0].uri);
              await loadSettings();
              await reloadLedgers();
              refresh();
              Alert.alert('恢复完成', '数据已从备份恢复。建议重启应用以确保界面刷新。');
            }),
        },
      ],
    );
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
        <Text style={{ ...typography.heading, color: p.text }}>数据</Text>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}>
        {busy ? (
          <Card style={{ backgroundColor: p.primarySoft, borderColor: p.primarySoft }}>
            <Text style={{ ...typography.caption, color: p.text }}>{busy}…</Text>
          </Card>
        ) : null}

        <View>
          <SectionHeader title="导入" />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            <Row
              title="导入微信 / 支付宝账单"
              subtitle="选择 CSV 或 XLSX，先预览再入账"
              left={<IconCircle name="download-outline" color={p.income} size={36} />}
              chevron
              onPress={pickBill}
            />
            {latestQ.error ? (
              <Row title="读取导入记录失败，点此重试" onPress={latestQ.reload} />
            ) : latestQ.data?.map((batch) => (
              <React.Fragment key={batch.token}>
                <Divider style={{ marginLeft: 62 }} />
                <Row
                  title={`${batch.eligible ? '撤销导入' : '最近导入'} · ${batch.ledger_name}`}
                  subtitle={`${batch.created_at.slice(0, 16)} · ${batch.eligible}/${batch.imported} 笔可撤销`}
                  left={<IconCircle name="arrow-undo-outline" color={p.primary} size={36} />}
                  onPress={batch.eligible ? () => confirmUndo(batch) : undefined}
                  chevron={batch.eligible > 0}
                />
              </React.Fragment>
            ))}
          </Card>
          <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 8, lineHeight: 18 }}>
            请先解压账单。每个账本可撤销最近一次导入，改过的流水会保留。
          </Text>
        </View>

        <View>
          <SectionHeader title="导出" />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            <Row
              title="筛选导出 Excel / CSV"
              subtitle="按账本、日期、收支和金额预览导出"
              left={<IconCircle name="document-text-outline" color={p.primary} size={36} />}
              chevron
              onPress={() => { if (!running.current) setExportOpen(true); }}
            />
            <Divider style={{ marginLeft: 62 }} />
            <Row
              title="导出账本数据 JSON"
              subtitle="含流水和 AA 关联，不含附件原件"
              left={<IconCircle name="code-slash-outline" color={p.transfer} size={36} />}
              chevron
              onPress={() => run('导出中', exportJson)}
            />
          </Card>
        </View>

        <View>
          <SectionHeader title="备份与恢复" />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            <Row
              title="备份整库"
              subtitle=".tzb 含数据库、照片和 PDF 原件"
              left={<IconCircle name="archive-outline" color={p.warning} size={36} />}
              chevron
              onPress={() => run('备份中', backupDatabase)}
            />
            <Divider style={{ marginLeft: 62 }} />
            <Row
              title="从备份恢复"
              subtitle="支持 .tzb 附件备份与旧 .db，恢复会覆盖当前数据"
              left={<IconCircle name="refresh-outline" color={p.danger} size={36} />}
              chevron
              onPress={pickBackup}
            />
          </Card>
          <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 8, lineHeight: 18 }}>
            数据只存在这台手机上。卸载应用会连同数据一起删除，换机前请先备份。
          </Text>
        </View>
      </ScrollView>

      {exportOpen && <ExportSheet onClose={()=>setExportOpen(false)}/>}
      {/* 导入预览 */}
      <Sheet
        visible={!!preview}
        onClose={() => { if(!importing)setPreview(null); }}
        title="导入预览"
        height="90%"
      >
        {preview ? (
          <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 12 }}>
            <Card style={{ backgroundColor: p.cardAlt }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>来源</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.text, marginTop: 2 }}>
                    {sourceNames[preview.source]}
                  </Text>
                </View>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>将新增</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.income, marginTop: 2 }}>
                    {check ? `${newCount} 笔` : '…'}
                  </Text>
                </View>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>重复</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.text, marginTop: 2 }}>
                    {check ? `${check.inLedger + check.inFile} 笔` : '…'}
                  </Text>
                </View>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>解析跳过</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.textTertiary, marginTop: 2 }}>
                    {preview.skipped} 笔
                  </Text>
                </View>
              </View>
            </Card>

            <View style={{ gap: 8 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>导入到账本</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {ledgers.map((l) => (
                  <Chip
                    key={l.id}
                    label={l.name}
                    icon={l.icon}
                    active={targetLedger === l.id}
                    onPress={importing || targetLedger === l.id ? undefined : () => {
                      setIncludeMissing(false);
                      setPage(0);
                      setTargetLedger(l.id);
                    }}
                  />
                ))}
              </View>
            </View>

            {checkQ.error ? (
              <Button title="核对失败，点此重试" variant="soft" onPress={checkQ.reload} />
            ) : check ? (
              <View style={{ gap: spacing.sm }}>
                <Text style={{ ...typography.caption, color: p.textSecondary, lineHeight: 20 }}>
                  账本已有 {check.inLedger} 笔，文件内重复 {check.inFile} 笔。仅按同平台交易单号核对，手记流水请自行比对。
                </Text>
                {check.missing > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...typography.bodyStrong, color: p.text }}>同时导入 {check.missing} 笔无单号记录</Text>
                      <Text style={{ ...typography.caption, color: p.textSecondary, marginTop: 3 }}>
                        无法自动去重，核对后再开启
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel="导入无单号记录"
                      value={includeMissing}
                      disabled={importing}
                      onValueChange={setIncludeMissing}
                      trackColor={{ false: p.border, true: p.primary }}
                    />
                  </View>
                ) : null}
                {prior?.eligible && newCount > 0 ? (
                  <Text style={{ ...typography.caption, color: p.warning }}>
                    确认后，这个账本的上一批导入将无法再批量撤销。
                  </Text>
                ) : null}
                <Button
                  title={importing ? '导入中…' : newCount ? `确认导入 ${newCount} 笔` : '暂无可导入记录'}
                  loading={importing}
                  disabled={!newCount || (!!busy && !importing)}
                  onPress={doImport}
                />
              </View>
            ) : (
              <Text style={{ ...typography.caption, color: p.textSecondary }}>正在核对交易单号…</Text>
            )}
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>
                  流水预览 · 共 {preview.drafts.length} 笔
                </Text>
                {preview.drafts.length > pageSize ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                    <Pressable accessibilityLabel="上一页" hitSlop={8} disabled={!page} onPress={() => setPage(page - 1)}>
                      <Icon name="chevron-back" size={20} color={page ? p.primary : p.border} />
                    </Pressable>
                    <Text style={{ ...typography.caption, color: p.textSecondary }}>
                      {page + 1}/{Math.ceil(preview.drafts.length / pageSize)}
                    </Text>
                    <Pressable
                      accessibilityLabel="下一页"
                      hitSlop={8}
                      disabled={(page + 1) * pageSize >= preview.drafts.length}
                      onPress={() => setPage(page + 1)}
                    >
                      <Icon name="chevron-forward" size={20} color={(page + 1) * pageSize < preview.drafts.length ? p.primary : p.border} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
              {preview.drafts.slice(page * pageSize, (page + 1) * pageSize).map((d, i) => {
                const guess = guessCategoryName(d);
                const state = check?.states[page * pageSize + i];
                const skipped = state === 'existing' || state === 'repeated' || (state === 'unverified' && !includeMissing);
                const label = state === 'existing' ? '已跳过 · 账本已有'
                  : state === 'repeated' ? '已跳过 · 文件重复'
                  : state === 'unverified' ? (includeMissing ? '将导入 · 无单号' : '已跳过 · 无单号')
                  : guess ?? '其他';
                return (
                  <View
                    key={i}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ ...typography.micro, color: p.textTertiary, width: 78 }}>
                      {d.date}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...typography.caption, color: p.text }} numberOfLines={1}>
                        {d.note || d.counterparty || '（无备注）'}
                      </Text>
                      <Text style={{ ...typography.micro, color: skipped ? p.textTertiary : p.primary }}>
                        {label}
                      </Text>
                    </View>
                    <Money cents={d.amount} type={d.type} showSign size={14} />
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

export { formatMoney, radius };
