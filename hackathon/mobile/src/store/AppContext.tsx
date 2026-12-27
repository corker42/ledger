// 全局状态：数据库就绪、主题、当前账本、当前月份、全局刷新版本号
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { readAppearance, colorsFor, resolveDark, type Appearance } from '../theme/appearance';
import { Alert, useColorScheme } from 'react-native';
import { getDb } from '../db';
import type { Ledger } from '../db/types';
import { listLedgers } from '../repo/ledgers';
import { getSetting, loadSettings, setSetting, saveAppearance } from '../repo/settings';
import { runDueOncePerDay } from '../repo/recurring';
import { currentMonthStr } from '../utils/format';
import type { Palette } from '../theme/tokens';
import { initialMonth } from '../initialMonth';
import { changeYear } from '../yearlab/repo';
import { initialLanguage, setDisplayLanguage, t, type Language } from '../i18n';

export type ThemeMode = 'system' | 'light' | 'dark';

interface AppState extends Appearance {
  language: Language;
  changeLanguage: (next: Language) => Promise<void>;
  ready: boolean;
  bootError: string | null;

  palette: Palette;
  isDark: boolean;
  themeMode: ThemeMode;
  setThemeMode: (m: ThemeMode) => Promise<void>;
  applyAppearance: (next: Appearance) => Promise<void>;
  hideAmount: boolean;
  setHideAmount: (v: boolean) => void;

  ledgers: Ledger[];
  ledgerId: number | null;
  setLedgerId: (id: number) => Promise<void>;
  reloadLedgers: () => Promise<void>;

  month: string;
  setMonth: (m: string) => void;

  /** 任何写操作后调用它，触发所有 useQuery 重新取数 */
  version: number;
  refresh: () => void;

  /** 启动时自动补齐的周期账单条数 */
  autoRecurringCount: number;
}

const AppContext = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguage] = useState<Language>('zh');
  const changeLanguage = useCallback(async (next: Language) => {
    await setSetting('language', next);
    setDisplayLanguage(next);
    setLanguage(next);
  }, []);
  const scheme = useColorScheme();
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [appearance, setAppearance] = useState<Appearance>(()=>readAppearance('christmas','christmas','default',true));
  const { themeId } = appearance;
  const [hideAmount, setHideAmountState] = useState(false);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [ledgerId, setLedgerIdState] = useState<number | null>(null);
  const [month, setMonth] = useState(currentMonthStr());
  const [version, setVersion] = useState(0);
  const [autoRecurringCount, setAutoRecurringCount] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  const reloadLedgers = useCallback(async () => {
    const list = await listLedgers();
    if (!mounted.current) return;
    setLedgers(list);
    setLedgerIdState((cur) => {
      if (cur != null && list.some((l) => l.id === cur)) return cur;
      return list.find((l) => l.is_default)?.id ?? list[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await getDb();
        await loadSettings();
        const savedLanguage = initialLanguage(await getSetting('language'));
        setDisplayLanguage(savedLanguage);
        setLanguage(savedLanguage);
        const mode = (await getSetting('theme', 'system')) as ThemeMode;
        const savedTheme = await getSetting('theme_id', 'vinyl');
        const savedPet = await getSetting('pet_id', 'auto');
        const animate = (await getSetting('motion', '1')) === '1';
        const style = readAppearance(savedTheme,savedPet,await getSetting('accent_id','default'),animate);
        if (savedPet !== style.pet) await setSetting('pet_id',style.pet);
        const hide = (await getSetting('hide_amount', '0')) === '1';
        let savedLedger = Number(await getSetting('active_ledger_id', '0'));
        // Only seed the isolated demo once. Clearing it under Settings must survive a restart.
        if (await getSetting('hackathon_started') === 'pending') {
          await setSetting('hackathon_started', '1');
          if (!savedLedger) {
            try {
              const sample = await changeYear({ kind: 'generate' });
              if (sample) {
                await setSetting('active_ledger_id', String(sample));
                savedLedger = sample;
              }
            } catch {
              // Existing manual setup under Settings remains available if seeding fails.
              Alert.alert(t('示例初始化未完成','Sample not ready'), t('可以前往「我的」重新生成或切换到小禾的示例账本。','Open Settings to generate or select the sample ledger.'));
            }
          }
        }
        if (!mounted.current) return;
        setThemeModeState(['light', 'dark', 'system'].includes(mode) ? mode : 'system');
        setAppearance(style);
        setHideAmountState(hide);

        const list = await listLedgers();
        if (!mounted.current) return;
        setLedgers(list);
        const active =
          list.find((l) => l.id === savedLedger)?.id ??
          list.find((l) => l.is_default)?.id ??
          list[0]?.id ??
          null;
        setLedgerIdState(active);
        const restoredMonth = await initialMonth(active);
        if (mounted.current && restoredMonth) setMonth(restoredMonth);

        const res = await runDueOncePerDay().catch(() => null);
        if (mounted.current) setAutoRecurringCount(res?.generated ?? 0);

        setReady(true);
      } catch (e) {
        if (mounted.current) setBootError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const setThemeMode = useCallback(async (m: ThemeMode) => {
    setThemeModeState(m);
    await setSetting('theme', m);
  }, []);

  const applyAppearance = useCallback(async (next: Appearance) => {
    await saveAppearance(next);
    setAppearance(next);
  }, []);

  const setHideAmount = useCallback((v: boolean) => {
    setHideAmountState(v);
    setSetting('hide_amount', v ? '1' : '0').catch(() => {});
  }, []);

  const setLedgerId = useCallback(async (id: number) => {
    setLedgerIdState(id);
    await setSetting('active_ledger_id', String(id));
  }, []);

  const isDark = resolveDark(themeId, themeMode, scheme==='dark');
  const palette = useMemo(()=>colorsFor(appearance, isDark),[appearance, isDark]);

  const value = useMemo<AppState>(
    () => ({
      language, changeLanguage,
      ready,
      bootError,
      palette,
      isDark,
      themeMode,
      setThemeMode,
      ...appearance,
      applyAppearance,
      hideAmount,
      setHideAmount,
      ledgers,
      ledgerId,
      setLedgerId,
      reloadLedgers,
      month,
      setMonth,
      version,
      refresh,
      autoRecurringCount,
    }),
    [
      language, changeLanguage,
      ready,
      bootError,
      palette,
      isDark,
      themeMode,
      setThemeMode,
      appearance,
      applyAppearance,
      hideAmount,
      setHideAmount,
      ledgers,
      ledgerId,
      setLedgerId,
      reloadLedgers,
      month,
      version,
      refresh,
      autoRecurringCount,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用');
  return ctx;
}

/** 便捷：只取调色板 */
export function usePalette(): Palette {
  return useApp().palette;
}
