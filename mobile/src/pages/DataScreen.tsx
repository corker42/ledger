import { t as tr, label as displayName } from '../i18n';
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
import {bookCurrency} from '../i18n';
import { loadSettings } from '../repo/settings';
import { importBills, listLatestImports, previewBills, undoImport, type LatestImport } from '../repo/importBills';
import ExportSheet from '../components/ExportSheet';
import { File,Paths } from 'expo-file-system';
import {WebImport} from '../components/WebImport';
import {WEB_LIMIT} from '../utils/webLedger';
import {previewWebImport,importWebBook,type WebPreview} from '../repo/webImport';
import { formatMoney } from '../utils/format';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
const busyLabels: Record<string,string> = {'解析中':'Reading','导入中':'Importing','导出中':'Exporting','备份中':'Backing up','恢复中':'Restoring','撤销中':'Undoing'};
const pageSize = 12;

export default function DataScreen() {
  const sourceNames = { wechat: tr('微信支付', 'WeChat Pay'), alipay: tr('支付宝', 'Alipay'), generic: tr('通用表格', 'Spreadsheet'), unknown: tr('表格', 'Table') };
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { ledgerId, ledgers, refresh, reloadLedgers, version, setLedgerId, setMonth } = useApp();
  const [web,setWeb]=useState<WebPreview|null>(null);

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
      Alert.alert(tr('操作失败', 'Operation failed'), e instanceof Error ? e.message : String(e));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  /* ---------- 导入 ---------- */
  const pickWeb = () => run('解析中',async()=>{
    const res=await DocumentPicker.getDocumentAsync({type:['application/json','text/plain','*/*'],multiple:false,copyToCacheDirectory:true});
    if(res.canceled||!res.assets?.[0])return;
    const file=new File(res.assets[0].uri);
    try {
      if(file.size>WEB_LIMIT)throw Error(tr('备份超过 48 MB。','Backup exceeds 48 MB.'));
      setWeb(await previewWebImport(await file.text()));
    }finally{
      if(file.uri.startsWith(Paths.cache.uri.replace(/\/$/,'')+'/')){
        try{if(file.exists)file.delete();}catch{console.warn('临时备份由系统清理');}
      }
    }
  });

  const transferWeb = (budget:boolean,assets:boolean) => run('导入中',async()=>{
    if(!web)return;
    const {ledgerId:created,addedBudgets}=await importWebBook(web,budget,assets);
    setWeb(null);
    refresh();
    try {
      await reloadLedgers();
    }catch{
      Alert.alert(tr('迁入已完成','Import saved'),tr('刷新账本列表失败，重新打开台账即可查看。','Reopen the app to refresh the ledger list.'));
      return;
    }
    Alert.alert(tr('迁入已完成','Import saved'),web.name+' · '+web.book.rows.length+tr(' 笔流水，新增 ',' entries · ')+addedBudgets+tr(' 个月预算',' monthly budgets'),[
      {text:tr('留在当前账本','Stay here'),style:'cancel'},
      {text:tr('查看新账本','Open ledger'),onPress:()=>run('打开中',async()=>{
        await setLedgerId(created);
        setMonth(web.totals.last.slice(0,7));
        nav.navigate('Tabs',{screen:'Transactions'});
      })},
    ]);
  });

  const pickBill = () => run('解析中', async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const src = new File(res.assets[0].uri);
    if (src.size > 12 * 1024 * 1024) throw new Error(tr('文件过大，请按月导出', 'File too large. Export one month at a time.'));
    const { parseBillFile } = await import('../utils/billFile');
    const parsed = parseBillFile(await src.bytes());
    if (parsed.drafts.length === 0) {
      Alert.alert(tr('没有可导入的记录', 'No entries to import'), parsed.errors.join('\n') || tr('文件内容无法识别', 'File format not recognized'));
      return;
    }
    if (parsed.currencies?.some(code => code !== bookCurrency())) {
      Alert.alert(tr('请核对账单币种', 'Check statement currency'), tr(
        '当前账本使用 ' + bookCurrency() + '。文件中含有其他币种，请按币种拆分后切换到对应的账本再导入。不会自动换算。',
        'This book uses ' + bookCurrency() + '. Split the file by currency and switch to the matching book first. No automatic conversion.'));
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
    if (!expTree.length || !incTree.length) throw Error(tr('请先准备收支分类', 'Set up expense and income categories first.'));
    const rows = preview.drafts.filter((_, i) =>
      check.states[i] === 'new' || (check.states[i] === 'unverified' && includeMissing));
    const { imported, duplicate } = await importBills(targetLedger, rows, expTree, incTree);
    setPreview(null);
    refresh();
    const skipped = check.inFile + check.inLedger + duplicate;
    const missing = !includeMissing && check.missing ? tr(`另有 ${check.missing} 笔无单号记录未导入。`, ' Another ' + check.missing + ' entries without IDs were skipped.') : '';
    Alert.alert(tr('导入完成', 'Import complete'), tr(`新增 ${imported} 笔，跳过重复 ${skipped} 笔。${missing}`, imported + ' added, ' + skipped + ' duplicates skipped.' + missing));
  });

  const confirmUndo = (batch: LatestImport) => {
    if (busy || !batch.eligible) return;
    Alert.alert(
      tr(`撤销「${batch.ledger_name}」的导入？`, 'Undo import to “' + displayName(batch.ledger_name) + '”?'),
      tr(`${batch.created_at} 从${sourceNames[batch.source]}导入了 ${batch.imported} 笔。\n\n将删除其中 ${batch.eligible} 笔未改动的流水，无法恢复。已编辑、加过附件或关联过 AA 的流水会保留。`, batch.created_at + ' · ' + sourceNames[batch.source] + ' · ' + batch.imported + ' imported.\n\nPermanently delete ' + batch.eligible + ' unchanged entries? Edited entries, entries with attachments and linked split bills will be kept.'),
      [
        { text: tr('取消', 'Cancel'), style: 'cancel' },
        {
          text: tr(`删除 ${batch.eligible} 笔`, 'Delete ' + batch.eligible), style: 'destructive',
          onPress: () => run('撤销中', async () => {
            try {
              const removed = await undoImport(batch);
              Alert.alert(tr('已撤销', 'Import undone'), tr(`已删除 ${removed} 笔流水。`, removed + ' entries deleted.'));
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
      tr('恢复备份', 'Restore backup'),
      bookCurrency()+tr(' 的所有账本、账户和预算将被同币种备份覆盖，无法撤销。其他币种保留。继续吗？',' books, accounts and budgets will be replaced by the matching backup. Other currencies are unchanged. Continue?'),
      [
        { text: tr('取消', 'Cancel'), style: 'cancel' },
        {
          text: tr('覆盖恢复', 'Replace data'),
          style: 'destructive',
          onPress: () =>
            run('恢复中', async () => {
              await restoreDatabase(res.assets[0].uri);
              await loadSettings();
              await reloadLedgers();
              refresh();
              Alert.alert(tr('恢复完成', 'Restore complete'), tr('数据已从备份恢复。建议重启应用以确保界面刷新。', 'Your data was restored. Restart the app to refresh all views.'));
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
        <Text style={{ ...typography.heading, color: p.text }}>{tr('数据', 'Data')}</Text>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40, gap: spacing.md }}>
        {busy ? (
          <Card style={{ backgroundColor: p.primarySoft, borderColor: p.primarySoft }}>
            <Text style={{ ...typography.caption, color: p.text }}>{tr(busy, busyLabels[busy] ?? 'Working')}…</Text>
          </Card>
        ) : null}

        <View>
          <SectionHeader title={tr('从网页版迁入','Move from the web app')} />
          <Card style={{marginTop:spacing.sm}} padded={false}>
            <Row title={tr('迁入问账网页版备份','Import AskLedger backup')}
              subtitle={tr('选择 AskLedger JSON，预览后新建账本','Review an AskLedger JSON file and create a new ledger')}
              left={<IconCircle name="globe-outline" color={p.primary} size={36}/>} chevron onPress={pickWeb}/>
          </Card>
        </View>
        <View>
          <SectionHeader title={tr('导入', 'Import')} />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            <Row
              title={tr('导入微信 / 支付宝账单', 'Import WeChat Pay / Alipay')}
              subtitle={tr('选择 CSV 或 XLSX，先预览再入账', 'Preview a CSV or XLSX file before saving')}
              left={<IconCircle name="download-outline" color={p.income} size={36} />}
              chevron
              onPress={pickBill}
            />
            {latestQ.error ? (
              <Row title={tr('读取导入记录失败，点此重试', 'Retry import history')} onPress={latestQ.reload} />
            ) : latestQ.data?.map((batch) => (
              <React.Fragment key={batch.token}>
                <Divider style={{ marginLeft: 62 }} />
                <Row
                  title={`${batch.eligible ? tr('撤销导入', 'Undo import') : tr('最近导入', 'Latest import')} · ${displayName(batch.ledger_name)}`}
                  subtitle={tr(`${batch.created_at.slice(0, 16)} · ${batch.eligible}/${batch.imported} 笔可撤销`, batch.created_at.slice(0, 16) + ' · ' + batch.eligible + '/' + batch.imported + ' removable')}
                  left={<IconCircle name="arrow-undo-outline" color={p.primary} size={36} />}
                  onPress={batch.eligible ? () => confirmUndo(batch) : undefined}
                  chevron={batch.eligible > 0}
                />
              </React.Fragment>
            ))}
          </Card>
          <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 8, lineHeight: 18 }}>
            {tr('请先解压账单。每个账本可撤销最近一次导入，改过的流水会保留。', 'Unzip your statement first. You can undo the last import in each ledger. Edited entries are kept.')}
          </Text>
        </View>

        <View>
          <SectionHeader title={tr('导出', 'Export')} />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            <Row
              title={tr('筛选导出 Excel / CSV', 'Export Excel / CSV')}
              subtitle={tr('按账本、日期、收支和金额预览导出', 'Filter by ledger, date, type and amount')}
              left={<IconCircle name="document-text-outline" color={p.primary} size={36} />}
              chevron
              onPress={() => { if (!running.current) setExportOpen(true); }}
            />
            <Divider style={{ marginLeft: 62 }} />
            <Row
              title={tr('导出账本数据 JSON', 'Export ledger JSON')}
              subtitle={tr('含流水和 AA 关联，不含附件原件', 'Includes entries and split bills. Excludes attachments.')}
              left={<IconCircle name="code-slash-outline" color={p.transfer} size={36} />}
              chevron
              onPress={() => run('导出中', exportJson)}
            />
          </Card>
        </View>

        <View>
          <SectionHeader title={tr('备份与恢复 · ', 'Backup and restore · ')+bookCurrency()} />
          <Card style={{ marginTop: spacing.sm }} padded={false}>
            <Row
              title={tr('备份当前币种的全部账本', 'Back up all ledgers in this currency')}
              subtitle={tr('.tzb 含数据库、照片和 PDF 原件', '.tzb includes database, photos and PDFs')}
              left={<IconCircle name="archive-outline" color={p.warning} size={36} />}
              chevron
              onPress={() => run('备份中', backupDatabase)}
            />
            <Divider style={{ marginLeft: 62 }} />
            <Row
              title={tr('从备份恢复', 'Restore backup')}
              subtitle={tr('支持 .tzb 与旧 .db，只能恢复同币种备份', '.tzb and legacy .db backups replace current data')}
              left={<IconCircle name="refresh-outline" color={p.danger} size={36} />}
              chevron
              onPress={pickBackup}
            />
          </Card>
          <Text style={{ ...typography.micro, color: p.textTertiary, marginTop: 8, lineHeight: 18 }}>
            {tr('每个币种独立存储。卸载会清除全部数据，换机前请逐个币种备份。', 'Books stay on this device. Back up each currency separately before changing phones or uninstalling.')}
          </Text>
        </View>
      </ScrollView>

      {web&&<WebImport data={web} busy={importing} close={()=>setWeb(null)} confirm={transferWeb}/>}
      {exportOpen && <ExportSheet onClose={()=>setExportOpen(false)}/>}
      {/* 导入预览 */}
      <Sheet
        visible={!!preview}
        onClose={() => { if(!importing)setPreview(null); }}
        title={tr('导入预览', 'Import preview')}
        height="90%"
      >
        {preview ? (
          <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 12 }}>
            <Card style={{ backgroundColor: p.cardAlt }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr('来源', 'Source')}</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.text, marginTop: 2 }}>
                    {sourceNames[preview.source]} · {bookCurrency()}
                  </Text>
                </View>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr('将新增', 'New')}</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.income, marginTop: 2 }}>
                    {check ? newCount + tr(' 笔','') : '…'}
                  </Text>
                </View>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr('重复', 'Duplicates')}</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.text, marginTop: 2 }}>
                    {check ? (check.inLedger + check.inFile) + tr(' 笔','') : '…'}
                  </Text>
                </View>
                <View>
                  <Text style={{ ...typography.micro, color: p.textTertiary }}>{tr('解析跳过', 'Skipped')}</Text>
                  <Text style={{ ...typography.bodyStrong, color: p.textTertiary, marginTop: 2 }}>
                    {preview.skipped}{tr(' 笔', '')}
                  </Text>
                </View>
              </View>
            </Card>

            {!preview.currencies?.length && <Text style={{color:p.textSecondary}}>{tr('文件未标注币种，请确认所有金额均为 ','Currency unspecified. Please confirm all amounts are in ')}{bookCurrency()}</Text>}
            <View style={{ gap: 8 }}>
              <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr('导入到账本', 'Destination ledger')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {ledgers.map((l) => (
                  <Chip
                    key={l.id}
                    label={displayName(l.name)}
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
              <Button title={tr('核对失败，点此重试', 'Retry check')} variant="soft" onPress={checkQ.reload} />
            ) : check ? (
              <View style={{ gap: spacing.sm }}>
                <Text style={{ ...typography.caption, color: p.textSecondary, lineHeight: 20 }}>
                  {tr('账本已有 '+check.inLedger+' 笔，文件内重复 '+check.inFile+' 笔。仅按同平台交易单号核对，手记流水请自行比对。', check.inLedger+' already in the ledger, '+check.inFile+' duplicates in this file. Only transaction IDs from the same platform are compared. Check manual entries separately.')}
                </Text>
                {check.missing > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...typography.bodyStrong, color: p.text }}>{tr('同时导入', 'Include')} {check.missing} {tr('笔无单号记录', 'entries with no ID')}</Text>
                      <Text style={{ ...typography.caption, color: p.textSecondary, marginTop: 3 }}>
                        {tr('无法自动去重，核对后再开启', 'Check manually. Duplicates cannot be detected.')}
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel={tr('导入无单号记录', 'Include entries without IDs')}
                      value={includeMissing}
                      disabled={importing}
                      onValueChange={setIncludeMissing}
                      trackColor={{ false: p.border, true: p.primary }}
                    />
                  </View>
                ) : null}
                {prior?.eligible && newCount > 0 ? (
                  <Text style={{ ...typography.caption, color: p.warning }}>
                    {tr('确认后，这个账本的上一批导入将无法再批量撤销。', 'After confirming, the previous import in this ledger can no longer be undone in bulk.')}
                  </Text>
                ) : null}
                <Button
                  title={importing ? tr('导入中…', 'Importing…') : newCount ? tr(`确认导入 ${newCount} 笔`, 'Import ' + newCount + ' entries') : tr('暂无可导入记录', 'No entries to import')}
                  loading={importing}
                  disabled={!newCount || (!!busy && !importing)}
                  onPress={doImport}
                />
              </View>
            ) : (
              <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr('正在核对交易单号…', 'Checking transaction IDs…')}</Text>
            )}
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ ...typography.caption, color: p.textSecondary }}>
                  {tr('流水预览 · 共', 'Preview ·')} {preview.drafts.length} {tr('笔', 'entries')}
                </Text>
                {preview.drafts.length > pageSize ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                    <Pressable accessibilityLabel={tr('上一页', 'Previous')} hitSlop={8} disabled={!page} onPress={() => setPage(page - 1)}>
                      <Icon name="chevron-back" size={20} color={page ? p.primary : p.border} />
                    </Pressable>
                    <Text style={{ ...typography.caption, color: p.textSecondary }}>
                      {page + 1}/{Math.ceil(preview.drafts.length / pageSize)}
                    </Text>
                    <Pressable
                      accessibilityLabel={tr('下一页', 'Next')}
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
                const label = state === 'existing' ? tr('已跳过 · 账本已有', 'Skipped · In ledger')
                  : state === 'repeated' ? tr('已跳过 · 文件重复', 'Skipped · In file')
                  : state === 'unverified' ? (includeMissing ? tr('将导入 · 无单号', 'Import · No ID') : tr('已跳过 · 无单号', 'Skipped · No ID'))
                  : displayName(guess ?? tr('其他', 'Other'));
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
                        {d.note || d.counterparty || tr('（无备注）', '(No note)')}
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
