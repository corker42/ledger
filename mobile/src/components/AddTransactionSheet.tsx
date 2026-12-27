import { finishWish } from '../repo/wishes';
import { MotionAmount } from './MotionAmount';
// 记一笔：全屏面板 + 自带数字键盘。目标是 3 次点击内完成一笔记账。
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  useWindowDimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useApp, usePalette } from '../store/AppContext';
import { radius, spacing, typography } from '../theme/tokens';
import { Icon, IconCircle, Sheet, Chip, Segmented, Money } from './ui';
import { categoryPath, TransactionCategories } from './TransactionCategories';
import { CalendarGrid } from './Calendar';
import { AttachmentStrip, AttachmentSourcePicker } from './Attachments';
import { listCategoryTree } from '../repo/categories';
import { listAccounts } from '../repo/accounts';
import { createTransaction, recentTemplates, updateTransaction } from '../repo/transactions';
import { draftFromText, guessCategory } from '../utils/quickDraft';
import { paymentDraft } from '../utils/capture';
import { ReadReceipt } from './ReadReceipt';
import { TimePlaceSheet } from './TimePlaceSheet';
import { pickImages, parseAttachments, deleteAttachmentFiles } from '../utils/attachments';
import type { AccountWithPending } from '../repo/accounts';
import type { CategoryNode, TxType, TxView } from '../db/types';
import { cnDateWithWeek, todayStr, addDaysStr, nowTimeStr, yuanToCents } from '../utils/format';
import { CATEGORY_COLORS } from '../db/seed';

export interface AddTxPreset {
  wishId?: number;
  type?: TxType;
  category_id?: number | null;
  parent_id?: number | null;
  amount?: number; // 分
  note?: string;
  date?: string;
  account_id?: number | null;
  to_account_id?: number | null;
  ledger_id?: number;
  place?: string;
  tags?: string[];
  pending?: boolean;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved?: () => void;
  edit?: TxView | null;
  preset?: AddTxPreset | null;
}

const KEYS = [
  ['1', '2', '3', 'del'],
  ['4', '5', '6', '+'],
  ['7', '8', '9', '-'],
  ['.', '0', '00', 'ok'],
];

export default function AddTransactionSheet({ visible, onClose, onSaved, edit, preset }: Props) {
  const p = usePalette();
  const { ledgers, ledgerId: globalLedgerId, refresh, themeId, hideAmount } = useApp();
  const winter = themeId === 'christmas';

  const [type, setType] = useState<TxType>('expense');
  const [amountText, setAmountText] = useState('');
  const [expr, setExpr] = useState<string>(''); // 已累加的部分
  const [op, setOp] = useState<'+' | '-' | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [toAccountId, setToAccountId] = useState<number | null>(null);
  const [ledgerId, setLedgerId] = useState<number | null>(globalLedgerId);
  const [date, setDate] = useState(todayStr());
  const [place,setPlace]=useState('');
  const [time,setTime]=useState('');
  const [detail,setDetail]=useState(false);
  const [typing,setTyping]=useState(false);
  const {height: screen} = useWindowDimensions();
  const [noteInset,setNoteInset]=useState(0);
  const noteFocused=useRef(false);
  const scroll=useRef<React.ElementRef<typeof ScrollView>>(null);
  const viewport = useRef({ top: 0, height: 0 });
  const savingNow = useRef(false);
  useEffect(() => {
    if (!visible) return;
    setTyping(false);
    setNoteInset(0);
    const show=Keyboard.addListener('keyboardDidShow',ev=>{
      if (!noteFocused.current) return;
      setTyping(true);
      setNoteInset(Math.max(0,screen-ev.endCoordinates.screenY));
    });
    const hide=Keyboard.addListener('keyboardDidHide',()=>{setNoteInset(0);setTyping(false);});
    return () => { show.remove(); hide.remove(); };
  }, [visible,screen]);
  const [paste,setPaste]=useState(false);
  const [receipt,setReceipt]=useState<{text:string|null; fromImage:boolean}>({text:'', fromImage:false});
  const reading = receipt.text === null;
  const raw = receipt.text ?? '';
  const parsed = useMemo(() => receipt.fromImage ? paymentDraft(raw, 'image') : draftFromText(raw),
    [raw, receipt.fromImage]);
  const closeReceipt = () => {
    setPaste(false);
    setReceipt({text:'', fromImage:false});
  };
  const [picking,setPicking]=useState(false);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  // 附件：已存进沙盒的文件名。added 记录本次新增，取消编辑时要清理掉。
  const [attachments, setAttachments] = useState<string[]>([]);
  const [addedAttachments, setAddedAttachments] = useState<string[]>([]);
  const [showAttachPicker, setShowAttachPicker] = useState(false);

  const [trees, setTrees] = useState<{ expense: CategoryNode[]; income: CategoryNode[] }>({
    expense: [],
    income: [],
  });
  const [accounts, setAccounts] = useState<AccountWithPending[]>([]);
  const [templates, setTemplates] = useState<TxView[]>([]);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showAccountPicker, setShowAccountPicker] = useState(false);
  const [showLedgerPicker, setShowLedgerPicker] = useState(false);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 打开时的初始值用 ref 读取，避免 edit/preset 对象身份变化导致表单被反复重置
  const editRef = useRef(edit);
  editRef.current = edit;
  const presetRef = useRef(preset);
  presetRef.current = preset;
  const globalLedgerRef = useRef(globalLedgerId);
  globalLedgerRef.current = globalLedgerId;

  const [treesReady, setTreesReady] = useState(false);

  /* ---------- 初始化 ---------- */
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setTreesReady(false);
    (async () => {
      const [exp, inc, accs] = await Promise.all([
        listCategoryTree('expense'),
        listCategoryTree('income'),
        listAccounts(false, editRef.current?.id),
      ]);
      if (cancelled) return;
      setTrees({ expense: exp, income: inc });
      setAccounts(accs);
      setTreesReady(true);
    })().catch(() => { if (!cancelled) setError('分类或账户加载失败，请重新打开记账页'); });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    setTemplates([]);
    if (!visible || ledgerId == null || edit) return;
    let cancelled = false;
    recentTemplates(ledgerId, 6)
      .then(rows => { if (!cancelled) setTemplates(rows); })
      .catch(() => { if (!cancelled) setError('暂时无法加载常用账单，可继续手动记账'); });
    return () => { cancelled = true; };
  }, [visible, ledgerId, edit]);

  useEffect(() => {
    if (!visible) return;
    const ed = editRef.current;
    const ps = presetRef.current;
    // 每次打开都重置
    setTime(ed ? (ed.time??'').slice(0,5) : nowTimeStr());
    setPlace(ed?.place ?? ps?.place ?? '');
    setReceipt({text:'', fromImage:false});
    setDetail(false);
    setPaste(false);
    setError(null);
    setSaving(false);
    setShowDatePicker(false);
    setShowAccountPicker(false);
    setShowLedgerPicker(false);
    setShowTagPicker(false);
    setExpr('');
    setOp(null);

    if (ed) {
      setType(ed.type);
      setAmountText((ed.amount / 100).toString());
      setCategoryId(ed.category_id);
      setAccountId(ed.account_id);
      setToAccountId(ed.to_account_id);
      setLedgerId(ed.ledger_id);
      setDate(ed.date);
      setNote(ed.note);
      setPending(ed.status === 'pending');
      try {
        setTags(JSON.parse(ed.tags || '[]'));
      } catch {
        setTags([]);
      }
      setAttachments(parseAttachments(ed.attachments));
      setAddedAttachments([]);
      return;
    }

    setType(ps?.type ?? 'expense');
    setAmountText(ps?.amount != null ? (ps.amount / 100).toString() : '');
    setCategoryId(ps?.category_id ?? null);
    setAccountId(ps?.account_id ?? null);
    setToAccountId(ps?.to_account_id ?? null);
    setLedgerId(ps?.ledger_id ?? globalLedgerRef.current);
    setDate(ps?.date ?? todayStr());
    setNote(ps?.note ?? '');
    setPending(ps?.pending ?? false);
    setTags(ps?.tags ?? []);
    setTagInput('');
    setAttachments([]);
    setAddedAttachments([]);
  }, [visible]);

  /* ---------- 分类联动 ---------- */
  const activeTree = type === 'income' ? trees.income : trees.expense;
  const path = useMemo(() => categoryPath(activeTree, categoryId), [activeTree, categoryId]);
  const selectedCategory = path[path.length - 1];
  const matched = useMemo(() => type !== 'transfer' && !categoryId && raw.trim()
    ? guessCategory(parsed.merchant || raw, activeTree) : undefined, [raw, activeTree, type, categoryId, parsed.merchant]);
  const chooseCategory = (id: number) => {
    Haptics.selectionAsync().catch(() => {});
    setCategoryId(id);
    setError(null);
  };
  const categoryCreated = async (id: number) => {
    if (type === 'transfer') return;
    try {
      const next = await listCategoryTree(type);
      setTrees(previous => ({ ...previous, [type]: next }));
      chooseCategory(id);
    } catch {
      setCategoryId(null);
      Alert.alert('分类已保存', '分类列表暂时无法刷新，请重新打开记账页。');
    }
  };
  // 小屏上仅在点开细分类、标签确实被数字键盘遮住时滚动。
  const revealCategory = (bottom: number) => {
    const { top, height } = viewport.current;
    if (typing || !height || bottom <= top + height) return;
    const shift = Math.min(bottom - top - height + 8, height / 2);
    scroll.current?.scrollTo({ y: top + shift, animated: true });
  };

  /* ---------- 键盘 ---------- */
  // 注意：这里不能用 useCallback 缓存 —— handleSave 依赖分类/账户/账本等状态，
  // 若只把金额相关的值放进依赖数组，点「完成」时会拿到过期的 handleSave。
  const tap = (key: string) => {
    Haptics.selectionAsync().catch(() => {});
    setError(null);
    if (key === 'del') {
      setAmountText((t) => t.slice(0, -1));
      return;
    }
    if (key === 'ok') {
      handleSave();
      return;
    }
    if (key === '+' || key === '-') {
      if (!amountText) return;
      const cur = yuanToCents(amountText);
      const acc = yuanToCents(expr);
      const next = op === '-' ? acc - cur : acc + cur;
      setExpr((next / 100).toString());
      setOp(key as '+' | '-');
      setAmountText('');
      return;
    }
    setAmountText((t) => {
      if (key === '.') {
        if (t.includes('.')) return t;
        return t === '' ? '0.' : `${t}.`;
      }
      if (key === '00') {
        if (t === '' || t === '0') return t;
        if (t.includes('.')) return t;
        return `${t}00`;
      }
      if (t.includes('.')) {
        const [, frac = ''] = t.split('.');
        if (frac.length >= 2) return t;
      }
      if (t === '0') return key;
      if (t.replace('.', '').length >= 11) return t;
      return t + key;
    });
  };

  const totalCents = useMemo(() => {
    const cur = yuanToCents(amountText);
    if (!expr) return cur;
    const acc = yuanToCents(expr);
    return op === '-' ? acc - cur : acc + cur;
  }, [amountText, expr, op]);

  const displayAmount = useMemo(() => {
    if (!expr && amountText) return amountText;
    const v = totalCents / 100;
    return v.toFixed(2).replace(/\.00$/, '');
  }, [totalCents, amountText, expr]);

  /* ---------- 附件 ---------- */
  const addAttachments = async (source: 'camera' | 'library'|'pdf') => {
    if(picking||saving)return;
    setPicking(true);
    try {
    const remain = 6 - attachments.length;
    if (remain <= 0) {
      Alert.alert('最多添加 6 个附件');
      return;
    }
    const r = await pickImages(source, remain);
    if (!r.ok) {
      Alert.alert(r.message ?? '无法读取文件');
      return;
    }
    if (!r.files.length) return;
    setAttachments((prev) => [...prev, ...r.files]);
    setAddedAttachments((prev) => [...prev, ...r.files]);
    setError(null);
    }catch(e){Alert.alert('添加失败',e instanceof Error?e.message:'无法保存附件');}
    finally{setPicking(false);}
  };

  const removeAttachment = (name: string) => {
    if(saving)return;
    if(addedAttachments.includes(name))deleteAttachmentFiles([name]);
    setAttachments((prev) => prev.filter((n) => n !== name));
    setAddedAttachments((prev) => prev.filter((n) => n !== name));
  };

  /**
   * 取消关闭面板。
   * 只清理「本次新增但未保存」的附件文件。
   * 绝不能删被移除的旧附件 —— 数据库里还引用着它们，删了详情页会破图。
   */
  const handleClose = () => {
    if(picking||saving)return;
    if (addedAttachments.length) deleteAttachmentFiles(addedAttachments);
    setAddedAttachments([]);
    onClose();
  };

  /* ---------- 保存 ---------- */
  async function handleSave() {
    if (savingNow.current||saving||picking) return;
    if(time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){
      setDetail(true); Alert.alert('请填写有效时间','例如 09:30');return;
    }
    if (totalCents <= 0) {
      setError('请输入金额');
      return;
    }
    if (type === 'transfer') {
      if (!accountId || !toAccountId) {
        setError('请选择转出与转入账户');
        return;
      }
      if (accountId === toAccountId) {
        setError('转出与转入账户不能相同');
        return;
      }
    }
    if (type !== 'transfer' && (!treesReady || !selectedCategory)) {
      setError('请选择分类');
      return;
    }
    if (!ledgerId) {
      setError('请选择账本');
      return;
    }

    savingNow.current=true;
    setSaving(true);
    try {
      const payload = {
        type,
        amount: totalCents,
        category_id: type === 'transfer' ? null : categoryId,
        account_id: accountId,
        to_account_id: type === 'transfer' ? toAccountId : null,
        ledger_id: ledgerId,
        date,
        time: editRef.current?.time?.slice(0,5) === time ? editRef.current.time : time || null,
        place: place.trim(),
        note: note.trim(),
        status: pending ? ('pending' as const) : ('done' as const),
        tags,
        attachments,
      };
      // 用 ref 而非 prop：edit 的对象身份会随 useQuery 刷新而变化，
      // 用 prop 会让保存逻辑和初始化逻辑读到不一致的快照。
      const ed = editRef.current;
      if (ed) {
        await updateTransaction(ed.id, payload);
        // 编辑时被移除的旧附件，现在库已经不引用了，可以删文件
        const original = parseAttachments(ed.attachments);
        const kept = new Set(attachments);
        const orphaned = original.filter((n) => !kept.has(n));
        if (orphaned.length) deleteAttachmentFiles(orphaned);
      } else if (presetRef.current?.wishId) {
        await finishWish(presetRef.current.wishId,payload);
      } else {
        await createTransaction(payload);
      }
      setAddedAttachments([]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      refresh();
      onSaved?.();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      savingNow.current=false;
      setSaving(false);
    }
  }

  /* ---------- 渲染 ---------- */
  const renderKey = (k: string) => {
    const isOk = k === 'ok';
    const isOp = k === '+' || k === '-';
    return (
      <Pressable
        key={k}
        accessibilityRole="button"
        accessibilityLabel={isOk ? '完成' : k === 'del' ? '退格' : k}
        onPress={() => tap(k)}
        style={({ pressed }) => ({
          flex: 1,
          height: 56,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: winter ? 16 : radius.md,
          backgroundColor: isOk ? p.primary : pressed ? p.cardAlt : winter ? p.bg : 'transparent',
          opacity: pressed ? 0.75 : 1,
          flexDirection: 'row',
          gap: 4,
        })}
      >
        {k === 'del' ? (
          <Icon name="backspace-outline" size={22} color={p.text} />
        ) : isOk ? (
          <>{winter && <Icon name="star" size={14} color={p.onPrimary}/>}<Text style={{ ...typography.bodyStrong, color: p.onPrimary }}>完成</Text></>
        ) : (
          <Text
            style={{
              fontSize: isOp ? 24 : 22,
              fontWeight: isOp ? '400' : '500',
              color: isOp ? p.primary : p.text,
            }}
          >
            {k}
          </Text>
        )}
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
        {/* 顶栏 */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          }}
        >
          <Pressable onPress={handleClose} hitSlop={10} style={{ padding: 6 }}>
            <Icon name="close" size={24} color={p.textSecondary} />
          </Pressable>
          <View style={{ width: 200 }}>
            <Segmented<TxType>
              value={type}
              onChange={value => { if (type !== value) { setType(value); setCategoryId(null); setError(null); } }}
              options={[
                { value: 'expense', label: '支出' },
                { value: 'income', label: '收入' },
                { value: 'transfer', label: '转账' },
              ]}
            />
          </View>
          <Pressable
            onPress={() => setPending((v) => !v)}
            hitSlop={10}
            style={{ padding: 6, opacity: pending ? 1 : 0.4 }}
          >
            <Icon name="time-outline" size={22} color={pending ? p.warning : p.textSecondary} />
          </Pressable>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 8 }}
          ref={scroll}
          onLayout={event => {
            viewport.current.height = event.nativeEvent.layout.height;
            if (typing) scroll.current?.scrollToEnd({ animated: false });
          }}
          onScroll={event => { viewport.current.top = event.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={32}
          keyboardShouldPersistTaps="handled"
        >
          {/* 金额 */}
          <View
            style={{
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.sm,
              paddingBottom: spacing.md,
              flexDirection: 'row',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {type === 'transfer' ? (
                <IconCircle name="swap-horizontal" color={p.transfer} size={36} />
              ) : selectedCategory ? (
                <IconCircle
                  name={selectedCategory.icon}
                  color={selectedCategory.color}
                  size={36}
                />
              ) : (
                <IconCircle name="pricetag-outline" color={p.textTertiary} size={36} />
              )}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={2} ellipsizeMode="head" style={{ ...typography.caption, color: p.textSecondary }}>
                  {type === 'transfer'
                    ? '转账'
                    : selectedCategory
                      ? path.map(n => n.name).join(' · ')
                      : '选择分类'}
                </Text>
                {pending ? (
                  <Text style={{ ...typography.micro, color: p.warning, marginTop: 2 }}>
                    待确认 · 暂不计入余额
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={{ alignItems: 'flex-end', maxWidth: '64%' }}>
              {expr ? (
                <Text style={{ ...typography.caption, color: p.textTertiary }}>
                  {expr} {op}
                </Text>
              ) : null}
              <MotionAmount prefix="¥" value={displayAmount}
                style={{
                  fontSize: 40,
                  fontWeight: '700',
                  color: totalCents > 0 ? p.text : p.textTertiary,
                  fontVariant: ['tabular-nums'],
                }} />
            </View>
          </View>

          {/* 最近常用 */}
          {!edit && templates.length > 0 && type !== 'transfer' ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: 8, paddingBottom: 10 }}
            >
              {templates.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    setType(t.type === 'income' ? 'income' : 'expense');
                    setCategoryId(t.category_id);
                    setError(null);
                    setExpr('');
                    setOp(null);
                    setAmountText((t.amount / 100).toString());
                    if (t.note) setNote(t.note);
                    if (t.account_id) setAccountId(t.account_id);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: radius.pill,
                    backgroundColor: p.card,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: p.border,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <IconCircle
                    name={t.category_icon ?? 'pricetag'}
                    size={14}
                    color={t.category_color ?? p.textSecondary}
                  />
                  <Text style={{ ...typography.caption, color: p.textSecondary }}>
                    {t.category_name ?? '未分类'}
                  </Text>
                  <Text style={{ ...typography.caption, color: p.textTertiary }}>
                    {hideAmount ? '****' : '¥' + (t.amount / 100).toFixed(2)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {/* 分类 / 账户 */}
          {type === 'transfer' ? (
            <View style={{ paddingHorizontal: spacing.lg, gap: 10 }}>
              <Pressable
                onPress={() => setShowAccountPicker(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: p.card,
                  borderRadius: radius.lg,
                  padding: spacing.lg,
                }}
              >
                <Text style={{ ...typography.body, color: p.textSecondary }}>转出账户</Text>
                <Text style={{ ...typography.bodyStrong, color: p.text }}>
                  {accounts.find((a) => a.id === accountId)?.name ?? '请选择'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setShowAccountPicker(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: p.card,
                  borderRadius: radius.lg,
                  padding: spacing.lg,
                }}
              >
                <Text style={{ ...typography.body, color: p.textSecondary }}>转入账户</Text>
                <Text style={{ ...typography.bodyStrong, color: p.text }}>
                  {accounts.find((a) => a.id === toAccountId)?.name ?? '请选择'}
                </Text>
              </Pressable>
            </View>
          ) : (
            treesReady && <TransactionCategories key={type} roots={activeTree} path={path} type={type}
              choose={chooseCategory} created={categoryCreated} reveal={revealCategory} />
          )}

          {/* 备注 */}
          <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.md }}>
            <TextInput
              value={note}
              onFocus={()=>{noteFocused.current=true;setTyping(true);requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:false}));}}
              onBlur={()=>{noteFocused.current=false;setTyping(false);}}
              onChangeText={setNote}
              placeholder="写点什么？比如和室友吃火锅" multiline maxLength={600}
              placeholderTextColor={p.textTertiary}
              style={{
                backgroundColor: p.card,
                borderRadius: radius.md,
                paddingHorizontal: 14,
                minHeight: 44,
                maxHeight:100,
                color: p.text,
                ...typography.body,
              }}
            />
          </View>

          <View style={{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:spacing.lg,marginTop:8,flexWrap:'wrap'}}>
            <Chip icon="attach" label={attachments.length?('附件 '+attachments.length):'照片 / 发票'} onPress={()=>setShowAttachPicker(true)}/>
            <Chip icon="location-outline" label={place ? '已填地点' : '时间地点'} active={!!place || detail} onPress={()=>setDetail(true)}/>
            {!edit?<Chip icon="scan-outline" label="识账单" onPress={()=>setPaste(true)}/>:null}
          </View>
          {place ? <Pressable accessibilityRole="button" onPress={()=>setDetail(true)}
            style={{marginHorizontal:spacing.lg, marginTop:8, paddingVertical:9, flexDirection:'row', gap:6, alignItems:'center'}}>
            <Icon name="location-outline" size={16} color={p.primary}/>
            <Text style={{flex:1,color:p.textSecondary,fontSize:13}} numberOfLines={1}>{time}  {place}</Text>
            <Icon name="chevron-forward" size={15} color={p.textTertiary}/>
          </Pressable> : null}
          {detail && <TimePlaceSheet time={time} place={place} onCancel={()=>setDetail(false)}
            onSave={(t, label)=>{setTime(t);setPlace(label);setDetail(false);}}/>}

          {/* 元信息 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: 8, paddingVertical: spacing.md }}
          >
            <Chip icon="calendar-outline" label={cnDateWithWeek(date)} onPress={() => setShowDatePicker(true)} />
            <Chip
              icon="wallet-outline"
              label={accounts.find((a) => a.id === accountId)?.name ?? '账户'}
              onPress={() => setShowAccountPicker(true)}
            />
            <Chip
              icon="book-outline"
              label={ledgers.find((l) => l.id === ledgerId)?.name ?? '账本'}
              onPress={() => setShowLedgerPicker(true)}
            />
            <Chip
              icon="pricetags-outline"
              label={tags.length ? `${tags.length} 个标签` : '标签'}
              onPress={() => setShowTagPicker(true)}
            />
          </ScrollView>

          {/* 附件缩略图 */}
          {attachments.length ? (
            <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
              <AttachmentStrip
                raw={JSON.stringify(attachments)}
                editable
                onAdd={() => setShowAttachPicker(true)}
                onRemove={removeAttachment}
              />
            </View>
          ) : null}

          {error ? (
            <Text
              style={{
                ...typography.caption,
                color: p.danger,
                textAlign: 'center',
                paddingBottom: 6,
              }}
            >
              {error}
            </Text>
          ) : null}
        </ScrollView>

        {typing && <View style={{paddingBottom:noteInset,backgroundColor:p.bg}}>
          <Pressable accessibilityRole="button" onPress={()=>{Keyboard.dismiss();setTyping(false);}}
            style={{alignSelf:'flex-end',paddingHorizontal:18,paddingVertical:12}}>
            <Text style={{color:p.primary,fontWeight:'600'}}>完成备注</Text>
          </Pressable>
        </View>}
        {!typing && <View
          style={{
            backgroundColor: p.card,
            paddingHorizontal: spacing.sm,
            paddingTop: spacing.sm,
            paddingBottom: spacing.sm,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: p.border,
          }}
        >
          {KEYS.map((row, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 4, marginBottom: 4 }}>
              {row.map(renderKey)}
            </View>
          ))}
        </View>}
      </SafeAreaView>

      {/* 日期选择 */}
      <Sheet visible={showDatePicker} onClose={() => setShowDatePicker(false)} title="选择日期">
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {[
              { label: '今天', d: todayStr() },
              { label: '昨天', d: addDaysStr(todayStr(), -1) },
              { label: '前天', d: addDaysStr(todayStr(), -2) },
            ].map((x) => (
              <Chip
                key={x.label}
                label={x.label}
                active={date === x.d}
                onPress={() => {
                  setDate(x.d);
                  setShowDatePicker(false);
                }}
              />
            ))}
          </View>
          <CalendarGrid
            month={date.slice(0, 7)}
            selected={date}
            showAmounts={false}
            onSelect={(d) => {
              setDate(d);
              setShowDatePicker(false);
            }}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
            <Chip
              icon="chevron-back"
              label="上个月"
              onPress={() => setDate(addDaysStr(`${date.slice(0, 7)}-01`, -1))}
            />
            <Chip
              icon="chevron-forward"
              label="下个月"
              onPress={() => setDate(addDaysStr(`${date.slice(0, 7)}-28`, 8))}
            />
          </View>
        </View>
      </Sheet>

      {/* 账户选择 */}
      <Sheet visible={showAccountPicker} onClose={() => setShowAccountPicker(false)} title="选择账户">
        <View style={{ paddingHorizontal: spacing.lg }}>
          {type === 'transfer' ? (
            <Text style={{ ...typography.caption, color: p.textTertiary, paddingBottom: 8 }}>
              先点转出账户，再点转入账户
            </Text>
          ) : null}
          {accounts.map((a) => {
            const isFrom = accountId === a.id;
            const isTo = toAccountId === a.id;
            return (
              <Pressable
                key={a.id}
                onPress={() => {
                  if (type === 'transfer') {
                    if (!accountId || (accountId && toAccountId)) {
                      setAccountId(a.id);
                      setToAccountId(null);
                    } else if (a.id !== accountId) {
                      setToAccountId(a.id);
                      setShowAccountPicker(false);
                    }
                  } else {
                    setAccountId(a.id);
                    setShowAccountPicker(false);
                  }
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 12,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <IconCircle name={a.icon} color={a.color} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={{ ...typography.body, color: p.text }}>{a.name}</Text>
                </View>
                {type === 'transfer' ? (
                  <Text style={{ ...typography.caption, color: isFrom ? p.expense : isTo ? p.income : p.textTertiary }}>
                    {isFrom ? '转出' : isTo ? '转入' : ''}
                  </Text>
                ) : null}
                <Money cents={a.balance} type="plain" />
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => {
              setAccountId(null);
              if (type !== 'transfer') setShowAccountPicker(false);
            }}
            style={{ paddingVertical: 14, alignItems: 'center' }}
          >
            <Text style={{ ...typography.caption, color: p.textTertiary }}>不指定账户</Text>
          </Pressable>
        </View>
      </Sheet>

      {/* 账本选择 */}
      <Sheet visible={showLedgerPicker} onClose={() => setShowLedgerPicker(false)} title="选择账本">
        <View style={{ paddingHorizontal: spacing.lg }}>
          {ledgers.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => {
                setLedgerId(l.id);
                setShowLedgerPicker(false);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 12,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <IconCircle name={l.icon} color={l.color} size={36} />
              <Text style={{ ...typography.body, color: p.text, flex: 1 }}>{l.name}</Text>
              {ledgerId === l.id ? <Icon name="checkmark" size={20} color={p.primary} /> : null}
            </Pressable>
          ))}
        </View>
      </Sheet>

      {/* 标签 */}
      <Sheet visible={showTagPicker} onClose={() => setShowTagPicker(false)} title="标签">
        <View style={{ paddingHorizontal: spacing.lg, gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={tagInput}
              onChangeText={setTagInput}
              placeholder="新标签，回车添加"
              placeholderTextColor={p.textTertiary}
              onSubmitEditing={() => {
                const t = tagInput.trim();
                if (t && !tags.includes(t)) setTags([...tags, t]);
                setTagInput('');
              }}
              returnKeyType="done"
              style={{
                flex: 1,
                backgroundColor: p.cardAlt,
                borderRadius: radius.md,
                paddingHorizontal: 14,
                minHeight: 44,
                maxHeight:100,
                color: p.text,
                ...typography.body,
              }}
            />
            <Pressable
              onPress={() => {
                const t = tagInput.trim();
                if (t && !tags.includes(t)) setTags([...tags, t]);
                setTagInput('');
              }}
              style={{
                paddingHorizontal: 16,
                height: 44,
                borderRadius: radius.md,
                backgroundColor: p.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ ...typography.bodyStrong, color: p.onPrimary }}>添加</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {tags.map((t) => (
              <Chip
                key={t}
                label={t}
                active
                icon="close"
                onPress={() => setTags(tags.filter((x) => x !== t))}
              />
            ))}
            {!tags.length ? (
              <Text style={{ ...typography.caption, color: p.textTertiary }}>
                还没有标签。标签可以跨分类做统计，比如「出差」「报销」。
              </Text>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
            {['报销', '出差', '必要', '冲动', '固定支出', 'AA'].map((t) => (
              <Chip
                key={t}
                label={t}
                onPress={() => {
                  if (!tags.includes(t)) setTags([...tags, t]);
                }}
              />
            ))}
          </View>
        </View>
      </Sheet>

      <Sheet visible={paste} title="识别账单" onClose={closeReceipt}>
        <View style={{padding:18,gap:12}}>
          <Text style={{fontSize:13,color:p.textSecondary,lineHeight:20}}>照片在本机识别，也可粘贴凭证或输入「昨天午餐花了32元」。</Text>
          {paste && <ReadReceipt onText={(text, fromImage)=>setReceipt({text, fromImage:fromImage && !!text})}/> }
          <TextInput value={raw} editable={!reading} multiline maxLength={4096}
            onChangeText={text=>setReceipt(prev=>prev.text===null ? prev : {text, fromImage:prev.fromImage && !!text})}
            style={{height:112,padding:12,textAlignVertical:'top',backgroundColor:p.bg,color:p.text,borderRadius:16}}
            placeholder={'商户名称：校园咖啡店\n实付金额：18.50'} placeholderTextColor={p.textTertiary}/>
          <Text style={{color:p.text,fontSize:17,fontWeight:'600'}}>{parsed.amount?'¥'+(parsed.amount/100).toFixed(2):'金额待核对'}  {parsed.merchant}</Text>
          {!!raw.trim() && !parsed.amount && <Text style={{color:p.textSecondary}}>
            无法确认实付金额，请核对原文或手动填写。可输入「实付金额：18.50」。
          </Text>}
          {matched && <Text style={{color:p.primary}}>建议分类 · {matched.name}</Text>}
          {parsed.when?<Text style={{color:p.textSecondary}}>{parsed.when.date} {parsed.when.time}</Text>:null}
          <Pressable disabled={!raw.trim()} onPress={()=>{
            if (!raw.trim()) return;
            if(!parsed.amount&&!parsed.when&&!parsed.merchant){Alert.alert('未找到可填字段','请核对金额、商户和日期，或直接手动填写。');return;}
            const apply = () => {
              if(matched)setCategoryId(matched.id);
              if(parsed.amount){setAmountText(String(parsed.amount/100));setExpr('');setOp(null);}
              if(parsed.merchant)setNote(prev=>[prev,parsed.merchant].filter(Boolean).join(' · '));
              if(parsed.when){setDate(parsed.when.date);setTime(parsed.when.time??'');}
              closeReceipt();
            };
            if (!parsed.amount) {
              Alert.alert('实付金额待核对', totalCents > 0
                ? '只填入其他字段，保留草稿原有金额。请确认原有金额适用于这张票。'
                : '只填入其他字段，金额需手动填写。', [
                {text:'返回核对',style:'cancel'}, {text:'只填其他字段',onPress:apply},
              ]);
            } else if (totalCents > 0 && totalCents !== parsed.amount) {
              Alert.alert('替换已有金额？','继续会用识别出的金额覆盖当前输入。', [
                {text:'保留原输入',style:'cancel'}, {text:'替换',onPress:apply},
              ]);
            } else apply();
          }} style={{backgroundColor:p.primary,borderRadius:16,padding:14,alignItems:'center',opacity:raw.trim()?1:0.5}}>
            <Text style={{color:p.onPrimary,fontWeight:'600'}}>{reading?'识别中…':'填入草稿'}</Text>
          </Pressable>
        </View>
      </Sheet>
      {/* 附件来源：拍照 / 相册 */}
      <AttachmentSourcePicker
        visible={showAttachPicker}
        onClose={() => setShowAttachPicker(false)}
        onPick={addAttachments}
      />
    </Modal>
  );
}

export { CATEGORY_COLORS };
