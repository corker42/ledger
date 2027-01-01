import { t as tr, label as displayName } from '../i18n';
import { finishWish } from '../repo/wishes';
import { MotionAmount } from './MotionAmount';
import { TopUpAmounts } from './TopUp';
import { useTopUpResult } from './TopUpResult';
import { postTopUp, SimilarTopUp } from '../repo/topups';
import { parseCents, topUpMath, decimal } from '../utils/money';
import {bookCurrency,currencySign,currencyLabel} from '../i18n';
import {readFx,currencies,type Conversion} from '../utils/exchange';
import {moneyUnits} from '../utils/importer';
import {ExchangeSheet,FxSummary} from './ExchangeSheet';
import { enterAmountKey } from './txActionsModel';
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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useApp, usePalette } from '../store/AppContext';
import { useSheetAnimation } from '../hooks/useMotion';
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

const suggestedTags = ['报销', '出差', '必要', '冲动', '固定支出', 'AA'];

export interface AddTxPreset {
  wishId?: number;
  type?: TxType;
  category_id?: number | null;
  parent_id?: number | null;
  amount?: number; // 分
  credited?: number;
  fx_json?: string;
  fromPractice?: boolean;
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
  const animation = useSheetAnimation(visible);

  const [type, setType] = useState<TxType>('expense');
  const [amountText, setAmountText] = useState('');
  const showTopUp = useTopUpResult();
  const [topUp,setTopUp] = useState(false);
  const [fxJson,setFxJson]=useState<string|null>(null);
  const [converting,setConverting]=useState<boolean|Conversion>(false);
  const [creditText,setCreditText] = useState('');
  const [creditFocus,setCreditFocus] = useState(false);
  const [newCard,setNewCard] = useState(false);
  const [cardName,setCardName] = useState('');
  const [choosingTo,setChoosingTo] = useState(false);
  const [replaceField,setReplaceField] = useState(false);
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
  const safe=useSafeAreaInsets();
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
  const units = useMemo(() => moneyUnits(raw), [raw]);
  const singleUnit = units.length===1 ? currencies.find(unit=>unit===units[0]) : undefined;
  const unclearUnit = units.length>0 && !singleUnit;
  const foreign = singleUnit && singleUnit!==bookCurrency() ? singleUnit : null;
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
    })().catch(() => { if (!cancelled) setError(tr('分类或账户加载失败，请重新打开记账页', 'Could not load categories or accounts. Reopen this form.')); });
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
      .catch(() => { if (!cancelled) setError(tr('暂时无法加载常用账单，可继续手动记账', 'Recent entries are unavailable. You can still enter one manually.')); });
    return () => { cancelled = true; };
  }, [visible, ledgerId, edit]);

  useEffect(() => {
    if (!visible) return;
    const ed = editRef.current;
    const ps = presetRef.current;
    const credit = ed ? ed.credited : ps?.credited;
    setFxJson((ed ? ed.fx_json : ps?.fx_json)??null);
    setConverting(false);
    setTopUp(credit != null);
    setCreditText(credit != null ? decimal(credit) : '');
    setCreditFocus(false);
    setReplaceField(credit != null);
    setNewCard(false);
    setCardName(tr('储值卡','Prepaid card'));
    setChoosingTo(false);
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
      setAmountText(ed.credited!=null ? decimal(ed.amount) : (ed.amount / 100).toString());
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
    setAmountText(ps?.amount != null ? (credit!=null?decimal(ps.amount):(ps.amount / 100).toString()) : '');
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
  const isTopUp = type==='transfer' && topUp;
  // No account is created while previewing. Show the proposed card in the draft.
  useEffect(()=>{
    if(!visible || !treesReady || !isTopUp || editRef.current || presetRef.current?.to_account_id) return;
    const card=accounts.find(a=>a.type==='other'&&['储值卡','Prepaid card'].includes(a.name));
    const payer=accounts.find(a=>a.type==='bank');
    setAccountId(current=>current??payer?.id??null);
    setToAccountId(current=>current??card?.id??null);
    setNewCard(!card&&!toAccountId);
  },[visible,treesReady,isTopUp,accounts]);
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
      Alert.alert(tr('分类已保存', 'Category saved'), tr('分类列表暂时无法刷新，请重新打开记账页。', 'Reopen this form to reload the categories.'));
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
    if(fxJson&&key!=='ok') {
      setError(tr('请先点「修改汇率」或「移除原币」再改金额。','Edit the rate or remove the conversion before changing the amount.'));
      return;
    }
    if (isTopUp) {
      if (key === 'ok') {
        if (creditFocus && !amountText) {setCreditFocus(false);setReplaceField(true);return;}
        void handleSave(); return;
      }
      if (key==='+' || key==='-') {
        setCreditFocus(key==='+');setReplaceField(true);return;
      }
      const update=creditFocus?setCreditText:setAmountText;
      update(value=>{
        const original=replaceField && key!=='del'?'':value;
        if(key==='00')return enterAmountKey(enterAmountKey(original,'0'),'0');
        return enterAmountKey(original,key);
      });
      setReplaceField(false);
      return;
    }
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
    if (isTopUp) return parseCents(amountText)??0;
    const cur = yuanToCents(amountText);
    if (!expr) return cur;
    const acc = yuanToCents(expr);
    return op === '-' ? acc - cur : acc + cur;
  }, [amountText, expr, op, isTopUp]);

  const fx=readFx(fxJson,totalCents,bookCurrency());
  function applyReceiptFields() {
    if(matched)setCategoryId(matched.id);
    if(parsed.merchant)setNote(prev=>[prev,parsed.merchant].filter(Boolean).join(' · '));
    if(parsed.when){setDate(parsed.when.date);setTime(parsed.when.time??'');}
    closeReceipt();
  }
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
      Alert.alert(tr('最多添加 6 个附件', 'You can add up to 6 attachments.'));
      return;
    }
    const r = await pickImages(source, remain);
    if (!r.ok) {
      Alert.alert(r.message ?? tr('无法读取文件', 'Could not read the file'));
      return;
    }
    if (!r.files.length) return;
    setAttachments((prev) => [...prev, ...r.files]);
    setAddedAttachments((prev) => [...prev, ...r.files]);
    setError(null);
    }catch(e){Alert.alert(tr('添加失败', 'Could not add attachment'),e instanceof Error?e.message:tr('无法保存附件', 'The file could not be saved.'));}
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
  async function handleSave(allowRepeat=false) {
    if (savingNow.current||saving||picking) return;
    if(time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){
      setDetail(true); Alert.alert(tr('请填写有效时间', 'Enter a valid time'),tr('例如 09:30', 'For example, 09:30'));return;
    }
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0 || totalCents>9999999999999) {
      setError(tr('请输入金额', 'Enter an amount'));
      return;
    }
    if (fxJson && (!fx||isTopUp)) {
      setError(tr('原币与入账金额不一致，请重新换算或移除原币。','Review or remove the currency conversion.'));return;
    }
    const credited = isTopUp ? parseCents(creditText) : null;
    if (isTopUp && (!credited || !topUpMath(credited,totalCents))) {
      setError(tr('请填写到账金额，不能低于实付。','Credit must be at least the amount paid.'));return;
    }
    const createCard = isTopUp && newCard && !editRef.current;
    if (createCard && !cardName.trim()) {setError(tr('请填写储值卡名称','Enter a card name'));return;}
    if (type === 'transfer') {
      if (!accountId || (!toAccountId && !createCard)) {
        setError(tr('请选择转出与转入账户', 'Choose both accounts for this transfer'));
        return;
      }
      if (!createCard && accountId === toAccountId) {
        setError(tr('转出与转入账户不能相同', 'Choose two different accounts'));
        return;
      }
    }
    if (type !== 'transfer' && (!treesReady || !selectedCategory)) {
      setError(tr('请选择分类', 'Choose a category'));
      return;
    }
    if (accountId&&!editRef.current&&!accounts.some(a=>a.id===accountId)) {
      setError(tr('请选择可用的账户。','Select an available account.'));return;
    }
    if (!ledgerId) {
      setError(tr('请选择账本', 'Choose a ledger'));
      return;
    }

    savingNow.current=true;
    setSaving(true);
    try {
      const payload = {
        type,
        amount: totalCents,
        credited,
        fx_json:fx?JSON.stringify(fx):null,
        category_id: type === 'transfer' ? null : categoryId,
        account_id: accountId,
        to_account_id: type === 'transfer' && !createCard ? toAccountId : null,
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
      } else if (isTopUp) {
        const receipt=await postTopUp(payload,createCard?{name:cardName.trim(),color:p.primary}:null,allowRepeat);
        showTopUp?.(receipt);
      } else {
        await createTransaction(payload);
      }
      setAddedAttachments([]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      refresh();
      onSaved?.();
      onClose();
    } catch (e) {
      if (e instanceof SimilarTopUp) {
        Alert.alert(tr('当天已有相同充值','Similar top-up found'),tr('付款账户、储值卡、实付和到账金额都相同。确认是另一笔交易吗？','Same day, accounts and amounts. Is this a separate top-up?'),[
          {text:tr('返回核对','Review'),style:'cancel'},
          {text:tr('仍然记一笔','Save another'),onPress:()=>void handleSave(true)},
        ]);
      } else setError(e instanceof Error ? e.message : String(e));
    } finally {
      savingNow.current=false;
      setSaving(false);
    }
  }

  /* ---------- 渲染 ---------- */
  const renderKey = (k: string) => {
    const isOk = k === 'ok';
    const isOp = k === '+' || k === '-';
    const keyLabel = isTopUp&&isOp ? (k==='+'?tr('到账','Credit'):tr('实付','Paid')) :
      isTopUp&&isOk ? (creditFocus&&!amountText?tr('下一步','Next'):tr('保存','Save')) : null;
    return (
      <Pressable
        key={k}
        accessibilityRole="button"
        accessibilityLabel={keyLabel ?? (isOk ? tr('完成', 'Done') : k === 'del' ? tr('退格', 'Backspace') : k)}
        disabled={saving||picking}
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
        {keyLabel ? <Text adjustsFontSizeToFit numberOfLines={1} style={{fontSize:16,fontWeight:'700',color:isOk?p.onPrimary:p.primary}}>{keyLabel}</Text> : k === 'del' ? (
          <Icon name="backspace-outline" size={22} color={p.text} />
        ) : isOk ? (
          <>{winter && <Icon name="star" size={14} color={p.onPrimary}/>}<Text style={{ ...typography.bodyStrong, color: p.onPrimary }}>{tr('完成', 'Done')}</Text></>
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
    <Modal visible={visible} animationType={animation} onRequestClose={handleClose}>
      <SafeAreaView edges={['top','left','right']} style={{ flex: 1, backgroundColor: p.bg, paddingBottom:safe.bottom }}>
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
          <View style={{ flex: 1, maxWidth: 420 }}>
            <Segmented<TxType|'topup'>
              value={isTopUp?'topup':type}
              onChange={value => {
                if ((isTopUp?'topup':type)===value) return;
                if (value==='topup'&&fxJson) {setError(tr('请先移除原币，再切换到充值。','Remove the currency conversion before switching to top-up.'));return;}
                setType(value==='topup'?'transfer':value);
                setTopUp(value==='topup');setCreditFocus(value==='topup'&&!creditText);
                setReplaceField(true);setNewCard(false);
                setCategoryId(null);setError(null);setExpr('');setOp(null);
              }}
              options={[
                { value: 'expense', label: tr('支出', 'Expense') },
                { value: 'income', label: tr('收入', 'Income') },
                { value: 'transfer', label: tr('转账', 'Transfer') },
                ...(!preset?.wishId?[{value:'topup' as const,label:tr('充值','Top up')}]:[]),
              ]}
            />
          </View>
          <Pressable
            accessibilityRole="switch" accessibilityState={{checked:pending}} accessibilityLabel={tr('待确认','Pending')}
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
          {isTopUp ? <>
            <View style={{paddingHorizontal:18,paddingBottom:9,flexDirection:'row',alignItems:'center',gap:8}}>
              <Pressable style={{flex:1}} accessibilityRole="button" onPress={()=>setShowLedgerPicker(true)}>
                <Text style={{color:p.primary,fontWeight:'600'}} numberOfLines={1}>{displayName(ledgers.find(l=>l.id===ledgerId)?.name??tr('选择账本','Ledger'))}  ▾</Text>
              </Pressable>
              <Chip label={date} icon="calendar-outline" onPress={()=>setShowDatePicker(true)}/>
            </View>
            {preset?.fromPractice&&<Text style={{paddingHorizontal:18,color:p.textSecondary,paddingBottom:8,fontSize:13}}>
              {tr('练习金额已带入，核对后点「保存」才会记账。','Draft only. Review both accounts and tap Save to record it.')}
            </Text>}
            {pending&&<Text style={{paddingHorizontal:18,color:p.warning,paddingBottom:7}}>{tr('待确认 · 暂不计入余额','Pending · Excluded from balances')}</Text>}
            <TopUpAmounts credit={creditText} paid={amountText} editingCredit={creditFocus}
              focus={v=>{setCreditFocus(v);setReplaceField(true);setError(null);}}
              pick={s=>{setCreditFocus(false);setReplaceField(true);setAmountText(s);setError(null);}}/>
          </> : <View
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
                    ? tr('转账', 'Transfer')
                    : selectedCategory
                      ? path.map(n => displayName(n.name)).join(' · ')
                      : tr('选择分类', 'Choose a category')}
                </Text>
                {pending ? (
                  <Text style={{ ...typography.micro, color: p.warning, marginTop: 2 }}>
                    {tr('待确认 · 暂不计入余额', 'Pending · Excluded from balance')}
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
              <MotionAmount prefix={currencySign()} value={displayAmount}
                style={{
                  fontSize: 40,
                  fontWeight: '700',
                  color: totalCents > 0 ? p.text : p.textTertiary,
                  fontVariant: ['tabular-nums'],
                }} />
            </View>
          </View>}

          {fxJson&&<View style={{marginHorizontal:spacing.lg,marginBottom:10,borderRadius:15,gap:9,padding:12,backgroundColor:p.primarySoft}}>
            {fx?<FxSummary fx={fx}/>:<Text style={{color:p.warning}}>{tr('需要核对原币信息','Review the currency conversion')}</Text>}
            <View style={{flexDirection:'row',flexWrap:'wrap',gap:9}}>
              <Chip label={tr('修改汇率','Edit rate')} onPress={()=>setConverting(true)}/>
              <Chip label={tr('移除原币','Remove conversion')} onPress={()=>{setFxJson(null);setError(null);}}/>
            </View>
          </View>}
          {/* 最近常用 */}
          {!fxJson && !edit && templates.length > 0 && type !== 'transfer' ? (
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
                    if (t.account_id && !preset?.account_id) setAccountId(t.account_id);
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
                    {displayName(t.category_name ?? tr('未分类', 'Uncategorized'))}
                  </Text>
                  <Text style={{ ...typography.caption, color: p.textTertiary }}>
                    {hideAmount ? '****' : currencySign() + (t.amount / 100).toFixed(2)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {/* 分类 / 账户 */}
          {type === 'transfer' ? (
            <View style={{ paddingHorizontal: spacing.lg, gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {setChoosingTo(false);setShowAccountPicker(true);}}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: p.card,
                  borderRadius: radius.lg,
                  padding: spacing.lg,
                }}
              >
                <Text style={{ ...typography.body, color: p.textSecondary }}>{isTopUp?tr('付款账户', 'Paid from'):tr('转出账户', 'From')}</Text>
                <Text numberOfLines={1} style={{ ...typography.bodyStrong, color: p.text,flexShrink:1 }}>
                  {displayName(accounts.find((a) => a.id === accountId)?.name ?? tr('请选择', 'Select'))}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {setChoosingTo(true);setShowAccountPicker(true);}}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: p.card,
                  borderRadius: radius.lg,
                  padding: spacing.lg,
                }}
              >
                <Text style={{ ...typography.body, color: p.textSecondary }}>{isTopUp?tr('到账账户', 'Credited to'):tr('转入账户', 'To')}</Text>
                <Text numberOfLines={1} style={{ ...typography.bodyStrong, color: p.text,flexShrink:1 }}>
                  {isTopUp&&newCard?tr('新建 · ','New · ')+cardName:displayName(accounts.find((a) => a.id === toAccountId)?.name ?? tr('请选择', 'Select'))}
                </Text>
              </Pressable>
              {isTopUp && newCard && <TextInput accessibilityLabel={tr('储值卡名称','Card name')} value={cardName}
                onChangeText={setCardName} maxLength={30} placeholder={tr('储值卡名称','Card name')}
                placeholderTextColor={p.textTertiary} style={{fontSize:15,padding:10,color:p.text,backgroundColor:p.card,borderRadius:12}}/>}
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
              placeholder={tr('写点什么？比如和室友吃火锅', 'Add a note, e.g. dinner with friends')} multiline maxLength={600}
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
            <Chip icon="attach" label={attachments.length?(tr('附件 ', 'Files · ')+attachments.length):tr('照片 / 发票', 'Photo / PDF')} onPress={()=>setShowAttachPicker(true)}/>
            <Chip icon="location-outline" label={place ? tr('已填地点', 'Place set') : tr('时间地点', 'Time & place')} active={!!place || detail} onPress={()=>setDetail(true)}/>
            {!fxJson&&!isTopUp&&!edit?<Chip icon="scan-outline" label={tr('识账单', 'Scan')} onPress={()=>setPaste(true)}/>:null}
            {!isTopUp&&!fxJson&&!preset?.wishId&&<Chip icon="globe-outline" label={tr('外币','FX')} onPress={()=>setConverting(true)}/>}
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
            <Chip icon="calendar-outline" label={tr(cnDateWithWeek(date), date)} onPress={() => setShowDatePicker(true)} />
            <Chip
              icon="wallet-outline"
              label={displayName(accounts.find((a) => a.id === accountId)?.name ?? tr('账户', 'Account'))}
              onPress={() => {setChoosingTo(false);setShowAccountPicker(true);}}
            />
            <Chip
              icon="book-outline"
              label={displayName(ledgers.find((l) => l.id === ledgerId)?.name ?? tr('账本', 'Ledger'))}
              onPress={() => setShowLedgerPicker(true)}
            />
            <Chip
              icon="pricetags-outline"
              label={tags.length ? tr(tags.length+' 个标签', tags.length+(tags.length===1?' tag':' tags')) : tr('标签', 'Tags')}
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

          {error && !isTopUp && !fxJson ? (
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

        {(isTopUp||!!fxJson) && error && <Text accessibilityLiveRegion="polite" style={{color:p.danger,paddingHorizontal:18,paddingVertical:5}}>{error}</Text>}
        {typing && <View style={{paddingBottom:noteInset,backgroundColor:p.bg}}>
          <Pressable accessibilityRole="button" onPress={()=>{Keyboard.dismiss();setTyping(false);}}
            style={{alignSelf:'flex-end',paddingHorizontal:18,paddingVertical:12}}>
            <Text style={{color:p.primary,fontWeight:'600'}}>{tr('完成备注', 'Done')}</Text>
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
      <Sheet visible={showDatePicker} onClose={() => setShowDatePicker(false)} title={tr('选择日期', 'Choose a date')}>
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {[
              { label: tr('今天', 'Today'), d: todayStr() },
              { label: tr('昨天', 'Yesterday'), d: addDaysStr(todayStr(), -1) },
              { label: tr('前天', '2 days ago'), d: addDaysStr(todayStr(), -2) },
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
              label={tr('上个月', 'Previous month')}
              onPress={() => setDate(addDaysStr(`${date.slice(0, 7)}-01`, -1))}
            />
            <Chip
              icon="chevron-forward"
              label={tr('下个月', 'Next month')}
              onPress={() => setDate(addDaysStr(`${date.slice(0, 7)}-28`, 8))}
            />
          </View>
        </View>
      </Sheet>

      {/* 账户选择 */}
      <Sheet visible={showAccountPicker} onClose={() => setShowAccountPicker(false)} title={tr('选择账户', 'Choose an account')}>
        <View style={{ paddingHorizontal: spacing.lg }}>
          {type === 'transfer' ? (
            <Text style={{ ...typography.caption, color: p.textTertiary, paddingBottom: 8 }}>
              {isTopUp ? choosingTo ? tr('选择到账账户','Choose the receiving account') : tr('选择付款账户','Choose the payment account') :
                tr('先点转出账户，再点转入账户', 'Choose the source account, then the destination.')}
            </Text>
          ) : null}
          {isTopUp && choosingTo && !edit && <Pressable accessibilityRole="button" onPress={()=>{
            setNewCard(true);setToAccountId(null);setShowAccountPicker(false);setError(null);
          }} style={{paddingVertical:14,flexDirection:'row',gap:9,alignItems:'center'}}>
            <Icon name="add-circle-outline" color={p.primary} size={23}/>
            <Text style={{color:p.primary,fontSize:15,fontWeight:'600'}}>{tr('新建储值卡 · 保存时创建','New card · created on save')}</Text>
          </Pressable>}
          {accounts.map((a) => {
            const isFrom = accountId === a.id;
            const isTo = toAccountId === a.id;
            return (
              <Pressable
                key={a.id}
                onPress={() => {
                  if (isTopUp) {
                    if(a.id===(choosingTo ? accountId : toAccountId)){
                      Alert.alert(tr('请选择不同的账户','Choose different accounts'));return;
                    }
                    if (choosingTo){setNewCard(false);setToAccountId(a.id);}
                    else setAccountId(a.id);
                    setShowAccountPicker(false);setError(null);
                  } else if (type === 'transfer') {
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
                  <Text style={{ ...typography.body, color: p.text }}>{displayName(a.name)}</Text>
                </View>
                {type === 'transfer' ? (
                  <Text style={{ ...typography.caption, color: isFrom ? p.expense : isTo ? p.income : p.textTertiary }}>
                    {isFrom ? tr('转出', 'From') : isTo ? tr('转入', 'To') : ''}
                  </Text>
                ) : null}
                <Money cents={a.balance} type="plain" />
              </Pressable>
            );
          })}
          {!isTopUp && <Pressable
            onPress={() => {
              setAccountId(null);
              if (type !== 'transfer') setShowAccountPicker(false);
            }}
            style={{ paddingVertical: 14, alignItems: 'center' }}
          >
            <Text style={{ ...typography.caption, color: p.textTertiary }}>{tr('不指定账户', 'No account')}</Text>
          </Pressable>}
        </View>
      </Sheet>

      {/* 账本选择 */}
      <Sheet visible={showLedgerPicker} onClose={() => setShowLedgerPicker(false)} title={tr('选择账本', 'Choose a ledger')}>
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
              <Text style={{ ...typography.body, color: p.text, flex: 1 }}>{displayName(l.name)}</Text>
              {ledgerId === l.id ? <Icon name="checkmark" size={20} color={p.primary} /> : null}
            </Pressable>
          ))}
        </View>
      </Sheet>

      {/* 标签 */}
      <Sheet visible={showTagPicker} onClose={() => setShowTagPicker(false)} title={tr('标签', 'Tags')}>
        <View style={{ paddingHorizontal: spacing.lg, gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={tagInput}
              onChangeText={setTagInput}
              placeholder={tr('新标签，回车添加', 'New tag, press enter to add')}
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
              <Text style={{ ...typography.bodyStrong, color: p.onPrimary }}>{tr('添加', 'Add')}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {tags.map((t) => (
              <Chip
                key={t}
                label={suggestedTags.includes(t) ? displayName(t) : t}
                active
                icon="close"
                onPress={() => setTags(tags.filter((x) => x !== t))}
              />
            ))}
            {!tags.length ? (
              <Text style={{ ...typography.caption, color: p.textTertiary }}>
                {tr('还没有标签。标签可以跨分类做统计，比如「出差」「报销」。', 'Group expenses across categories with tags like Travel or Reimbursable.')}
              </Text>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
            {suggestedTags.map((t) => (
              <Chip
                key={t}
                label={displayName(t)}
                onPress={() => {
                  if (!tags.includes(t)) setTags([...tags, t]);
                }}
              />
            ))}
          </View>
        </View>
      </Sheet>

      {converting&&<ExchangeSheet ledgerId={ledgerId} date={typeof converting==='object' ? parsed.when?.date??date : date} record={fx}
        initial={typeof converting==='object'?converting:undefined}
        close={()=>{if(typeof converting==='object')setPaste(true);setConverting(false);}} useAmount={(value,record)=>{
        if(typeof converting==='object')applyReceiptFields();
        setExpr('');setOp(null);setAmountText(decimal(value));setFxJson(JSON.stringify(record));setError(null);
        setConverting(false);scroll.current?.scrollTo({y:0,animated:false});
      }}/>}
      <Sheet visible={paste} title={tr('识别账单', 'Scan receipt')} onClose={closeReceipt}>
        <View style={{padding:18,gap:12}}>
          <Text style={{fontSize:13,color:p.textSecondary,lineHeight:20}}>{tr('照片在本机识别，也可粘贴凭证或输入「昨天午餐花了32元」。', 'Receipt photos are processed on your device. You can also paste receipt text. Recognition works best in Chinese.')}</Text>
          {paste && <ReadReceipt onText={(text, fromImage)=>setReceipt({text, fromImage:fromImage && !!text})}/> }
          <TextInput value={raw} editable={!reading} multiline maxLength={4096}
            onChangeText={text=>setReceipt(prev=>prev.text===null ? prev : {text, fromImage:prev.fromImage && !!text})}
            style={{height:112,padding:12,textAlignVertical:'top',backgroundColor:p.bg,color:p.text,borderRadius:16}}
            placeholder={currencyLabel('商户名称：校园咖啡店\n实付金额：18.50', 'Café\nCNY 18.50')} placeholderTextColor={p.textTertiary}/>
          <Text style={{color:p.text,fontSize:17,fontWeight:'600'}}>{parsed.amount && !unclearUnit ? (singleUnit??bookCurrency())+' '+decimal(parsed.amount):tr('金额待核对', 'Check amount')}  {parsed.merchant}</Text>
          {!!parsed.amount && unclearUnit && <Text style={{color:p.danger}}>{tr('有多种币种或暂不支持的货币，请只保留一项实付金额和币种。','Mixed or unsupported currencies. Keep one supported payment and its currency.')}</Text>}
          {!!parsed.amount && !!foreign && <Text style={{color:p.primary}}>{tr('账本使用 ','Your book uses ')}{bookCurrency()}{tr('，请先核对汇率。',' · check the rate before filling.')}</Text>}
          {!!parsed.amount && units.length===0 && <Text style={{color:p.textSecondary}}>{tr('未标注币种，将按账本币种填入。','No currency detected. Review the book currency before filling.')}</Text>}
          {!!raw.trim() && !parsed.amount && <Text style={{color:p.textSecondary}}>{tr('无法确认实付金额，请核对原文或手动填写。可输入「实付金额：18.50」。','No clear payment. Check the receipt or enter the paid amount manually.')}</Text>}
          {matched && <Text style={{color:p.primary}}>{tr('建议分类 ·', 'Suggested category ·')} {displayName(matched.name)}</Text>}
          {parsed.when?<Text style={{color:p.textSecondary}}>{parsed.when.date} {parsed.when.time}</Text>:null}
          <Pressable disabled={!raw.trim() || (!!parsed.amount && unclearUnit)} onPress={()=>{
            if (!raw.trim() || (parsed.amount && unclearUnit)) return;
            if(!parsed.amount&&!parsed.when&&!parsed.merchant){Alert.alert(tr('未找到可填字段', 'No details found'),tr('请核对金额、商户和日期，或直接手动填写。', 'Check the amount, merchant and date or enter them manually.'));return;}
            const apply = () => {
              if(parsed.amount && foreign) {
                setPaste(false);
                setConverting({from:foreign,to:bookCurrency(),amount:decimal(parsed.amount)});
                return;
              }
              if(parsed.amount){setAmountText(decimal(parsed.amount));setExpr('');setOp(null);}
              applyReceiptFields();
            };
            if (!parsed.amount) {
              Alert.alert(tr('实付金额待核对','Check the payment'), totalCents > 0
                ? tr('只填入其他字段，保留草稿原有金额。请确认原有金额适用于这张票。','Keep the draft amount and fill only other fields. Check this amount against the receipt.')
                : tr('只填入其他字段，金额需手动填写。','Fill other fields only. Enter the amount manually.'), [
                {text:tr('返回核对','Review'),style:'cancel'}, {text:tr('只填其他字段','Fill other fields'),onPress:apply},
              ]);
            } else if (totalCents > 0 && (totalCents !== parsed.amount || !!foreign)) {
              Alert.alert(tr('替换已有金额？', 'Replace the amount?'),tr('继续会用识别出的金额覆盖当前输入。', 'The scanned amount will replace your current entry.'), [
                {text:tr('保留原输入', 'Keep mine'),style:'cancel'}, {text:tr('替换', 'Replace'),onPress:apply},
              ]);
            } else apply();
          }} style={{backgroundColor:p.primary,borderRadius:16,padding:14,alignItems:'center'}}>
            <Text style={{color:p.onPrimary,fontWeight:'600'}}>{reading?tr('识别中…','Scanning…'):unclearUnit&&parsed.amount?tr('请核对币种','Check currency'):foreign&&parsed.amount?tr('先换算为 ','Convert to ')+bookCurrency():parsed.amount&&!units.length?tr('按 ','Fill as ')+bookCurrency()+tr(' 填入草稿',''):tr('填入草稿', 'Fill draft')}</Text>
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
