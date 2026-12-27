// 设计令牌 + 多主题系统。
//
// 业务代码只引用语义色（p.primary / p.card / p.expense…），绝不写死色值，
// 所以换主题不需要改任何页面代码。
//
// 主题借鉴了几类成熟记账/金融 App 的设计语言：
//   qing     清新薄荷 —— 浅色底 + 单一绿色强调，克制留白
//   graphite 石墨     —— 近乎无彩，靠字重和层次区分，Linear / Copilot 风格
//   warm     暖阳     —— 奶油底 + 橙色强调，亲和力强
//   ocean    深海     —— 蓝色专业感，接近银行类 App
//   sakura   樱粉     —— 柔和粉紫，年轻化
//   night    夜阑     —— 纯深色，OLED 友好
// 每套主题都配 light / dark 两个变体。

export interface Palette {
  bg: string;
  bgElevated: string;
  card: string;
  cardAlt: string;
  border: string;
  divider: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  expense: string;
  expenseSoft: string;
  income: string;
  incomeSoft: string;
  transfer: string;
  transferSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  success: string;
  overlay: string;
  skeleton: string;
  /** 主题特有的阴影（none = 扁平，靠边框分层） */
  shadow: string;
  shadowOpacity: number;
  /** 卡片圆角倍率：1 = 标准，>1 更圆润 */
  radiusScale: number;
}

export type ThemeId = (typeof WORLDS)[number]['id'] | 'qing' | 'graphite' | 'warm' | 'ocean' | 'sakura' | 'night';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  desc: string;
  /** 主题选择器里的预览色 */
  swatch: [string, string, string];
}

export const WORLDS = [
  { id: 'vinyl', name: '落日唱片', pet: '栗栗', kind: '小熊猫', dark: true, bg: '#121117', card: '#1F1D25', text: '#FFF8F4', sub: '#C6B8B6', dim: '#AF9FA3', accent: '#FFB291', tint: '#412D2C', ink: '#411E1D', line: '#3C3237', sky: '#34232B', shine: '#AD502D', start: '#FFCC9E', end: '#FF926D', radius: 28 },
  { id: 'moon', name: '月光邮局', pet: '芋圆', kind: '垂耳兔', dark: false, bg: '#F8F6FF', card: '#FFFFFF', text: '#31284B', sub: '#64567F', dim: '#796C91', accent: '#7951BC', tint: '#EDE4FF', ink: '#FFFFFF', line: '#E7DDF4', sky: '#E6DFFF', shine: '#FEB9DF', start: '#9670E9', end: '#8154C2', radius: 30 },
  { id: 'arcade', name: '薄荷街机', pet: '薄荷', kind: '虎皮鹦鹉', dark: true, bg: '#081920', card: '#102932', text: '#E5FFF9', sub: '#AEDAD5', dim: '#8DB5B6', accent: '#4DF1C7', tint: '#113F42', ink: '#062D31', line: '#204548', sky: '#0F303D', shine: '#088376', start: '#9AFEC6', end: '#3BE6D1', radius: 10 },
  { id: 'butter', name: '黄油小铺', pet: '元宝', kind: '金丝熊', dark: false, bg: '#FFFAEF', card: '#FFFDF8', text: '#502E1B', sub: '#77503A', dim: '#8D6A50', accent: '#AB520C', tint: '#FFEAC1', ink: '#532A0C', line: '#F0DCBD', sky: '#FFEAC3', shine: '#FFD268', start: '#FFDA77', end: '#FFB455', radius: 19 },
  { id: 'christmas', name: '圣诞雪夜', pet: '小铃', kind: '驯鹿', dark: true, bg: '#062521', card: '#103630', text: '#FFF9EC', sub: '#C2DCD1', dim: '#94BAAF', accent: '#FFDA92', tint: '#21493E', ink: '#422411', line: '#285047', sky: '#001F1B', shine: '#296852', start: '#FFE6AC', end: '#FFBF76', radius: 22 },
] as const;
export type PetChoice = 'auto' | 'off' | (typeof WORLDS)[number]['id'];
export const isPet = (id: string): id is PetChoice => id === 'auto' || id === 'off' || WORLDS.some(w => w.id === id);
export function worldIndex(id: ThemeId) {
  const index = WORLDS.findIndex(w => w.id === id);
  return index >= 0 ? index : id === 'warm' ? 3 : id === 'sakura' ? 1 : id === 'qing' || id === 'ocean' ? 2 : 0;
}
export const THEMES: ThemeMeta[] = [
  ...WORLDS.map<ThemeMeta>(w => ({id: w.id, name: w.name, desc: w.kind + ' · ' + w.pet, swatch: [w.accent, w.sky, w.end]})),
  { id: 'qing', name: '青账', desc: '清新薄荷，克制留白', swatch: ['#12B886', '#F4FBF7', '#E5484D'] },
  { id: 'graphite', name: '石墨', desc: '近乎无彩，层次分明', swatch: ['#111418', '#F6F7F9', '#E5484D'] },
  { id: 'warm', name: '暖阳', desc: '奶油底配橙色强调', swatch: ['#F97316', '#FFF8F1', '#0EA5E9'] },
  { id: 'ocean', name: '深海', desc: '蓝色专业，接近银行 App', swatch: ['#0B63CE', '#F2F6FC', '#E5484D'] },
  { id: 'sakura', name: '樱粉', desc: '柔和粉紫，年轻化', swatch: ['#EC4899', '#FFF5F9', '#8B5CF6'] },
  { id: 'night', name: '夜阑', desc: '纯深色，OLED 友好', swatch: ['#0B0D10', '#171A20', '#3DD68C'] },
];

// ---------- 主题定义 ----------

const qing: { light: Palette; dark: Palette } = {
  light: {
    bg: '#F4FBF7',
    bgElevated: '#FFFFFF',
    card: '#FFFFFF',
    cardAlt: '#F0F8F4',
    border: '#DDEEE6',
    divider: '#E8F3EE',
    text: '#10231C',
    textSecondary: '#4A6359',
    textTertiary: '#8FA69C',
    primary: '#12B886',
    primarySoft: '#E3F8F0',
    onPrimary: '#FFFFFF',
    expense: '#E5484D',
    expenseSoft: '#FDEBEB',
    income: '#0E9F6E',
    incomeSoft: '#E3F8F0',
    transfer: '#6C5CE7',
    transferSoft: '#EEEBFD',
    warning: '#F59F00',
    warningSoft: '#FFF4DE',
    danger: '#D92D20',
    success: '#12B886',
    overlay: 'rgba(16,35,28,0.45)',
    skeleton: '#E6F1EC',
    shadow: '#0B3D2C',
    shadowOpacity: 0.06,
    radiusScale: 1,
  },
  dark: {
    bg: '#0B1210',
    bgElevated: '#131C19',
    card: '#131C19',
    cardAlt: '#19241F',
    border: '#24352E',
    divider: '#1D2A25',
    text: '#EAF3EF',
    textSecondary: '#9DB3A9',
    textTertiary: '#5F756B',
    primary: '#2BD4A0',
    primarySoft: '#123328',
    onPrimary: '#06201A',
    expense: '#FF6B6F',
    expenseSoft: '#3A1D20',
    income: '#2BD4A0',
    incomeSoft: '#123328',
    transfer: '#9B8CFF',
    transferSoft: '#252142',
    warning: '#FDB022',
    warningSoft: '#3A2C12',
    danger: '#F97066',
    success: '#2BD4A0',
    overlay: 'rgba(0,0,0,0.6)',
    skeleton: '#1C2823',
    shadow: '#000000',
    shadowOpacity: 0.3,
    radiusScale: 1,
  },
};

const graphite: { light: Palette; dark: Palette } = {
  light: {
    bg: '#F6F7F9',
    bgElevated: '#FFFFFF',
    card: '#FFFFFF',
    cardAlt: '#F2F3F6',
    border: '#E3E5EA',
    divider: '#EBEDF1',
    text: '#111418',
    textSecondary: '#4B5563',
    textTertiary: '#9098A6',
    primary: '#111418',
    primarySoft: '#ECEEF1',
    onPrimary: '#FFFFFF',
    expense: '#E5484D',
    expenseSoft: '#FDEBEB',
    income: '#0E9F6E',
    incomeSoft: '#E4F6EF',
    transfer: '#6B7280',
    transferSoft: '#EEF0F3',
    warning: '#D97706',
    warningSoft: '#FEF3E2',
    danger: '#D92D20',
    success: '#0E9F6E',
    overlay: 'rgba(17,20,24,0.45)',
    skeleton: '#E9EBEF',
    shadow: '#111418',
    shadowOpacity: 0.05,
    radiusScale: 0.8,
  },
  dark: {
    bg: '#0A0B0D',
    bgElevated: '#141619',
    card: '#141619',
    cardAlt: '#1B1E22',
    border: '#272A30',
    divider: '#202328',
    text: '#F3F4F6',
    textSecondary: '#A3AAB5',
    textTertiary: '#6B7280',
    primary: '#F3F4F6',
    primarySoft: '#24272D',
    onPrimary: '#0A0B0D',
    expense: '#FF6B6F',
    expenseSoft: '#3A1D20',
    income: '#3DD68C',
    incomeSoft: '#14332A',
    transfer: '#9CA3AF',
    transferSoft: '#25282E',
    warning: '#FDB022',
    warningSoft: '#3A2C12',
    danger: '#F97066',
    success: '#3DD68C',
    overlay: 'rgba(0,0,0,0.65)',
    skeleton: '#1D2025',
    shadow: '#000000',
    shadowOpacity: 0.35,
    radiusScale: 0.8,
  },
};

const warm: { light: Palette; dark: Palette } = {
  light: {
    bg: '#FFF8F1',
    bgElevated: '#FFFFFF',
    card: '#FFFFFF',
    cardAlt: '#FDF1E4',
    border: '#F3E2D0',
    divider: '#F7EADC',
    text: '#2A1A0E',
    textSecondary: '#6B4E37',
    textTertiary: '#B09479',
    primary: '#F97316',
    primarySoft: '#FFEEDD',
    onPrimary: '#FFFFFF',
    expense: '#E5484D',
    expenseSoft: '#FDEBEB',
    income: '#0E9F6E',
    incomeSoft: '#E4F6EF',
    transfer: '#0EA5E9',
    transferSoft: '#E0F2FE',
    warning: '#F59F00',
    warningSoft: '#FFF4DE',
    danger: '#D92D20',
    success: '#0E9F6E',
    overlay: 'rgba(42,26,14,0.45)',
    skeleton: '#F7EADC',
    shadow: '#7A3E0B',
    shadowOpacity: 0.07,
    radiusScale: 1.15,
  },
  dark: {
    bg: '#140F0A',
    bgElevated: '#1E1711',
    card: '#1E1711',
    cardAlt: '#271E16',
    border: '#3A2C20',
    divider: '#2E231A',
    text: '#FBF2E8',
    textSecondary: '#C4AE98',
    textTertiary: '#8A7561',
    primary: '#FB923C',
    primarySoft: '#3A2413',
    onPrimary: '#1A0D04',
    expense: '#FF6B6F',
    expenseSoft: '#3A1D20',
    income: '#3DD68C',
    incomeSoft: '#14332A',
    transfer: '#38BDF8',
    transferSoft: '#12303F',
    warning: '#FDB022',
    warningSoft: '#3A2C12',
    danger: '#F97066',
    success: '#3DD68C',
    overlay: 'rgba(0,0,0,0.6)',
    skeleton: '#2A2119',
    shadow: '#000000',
    shadowOpacity: 0.3,
    radiusScale: 1.15,
  },
};

const ocean: { light: Palette; dark: Palette } = {
  light: {
    bg: '#F2F6FC',
    bgElevated: '#FFFFFF',
    card: '#FFFFFF',
    cardAlt: '#EBF1FA',
    border: '#D6E2F2',
    divider: '#E4ECF7',
    text: '#0C1B2E',
    textSecondary: '#3F5673',
    textTertiary: '#8296AE',
    primary: '#0B63CE',
    primarySoft: '#E3EEFC',
    onPrimary: '#FFFFFF',
    expense: '#E5484D',
    expenseSoft: '#FDEBEB',
    income: '#0E9F6E',
    incomeSoft: '#E4F6EF',
    transfer: '#7C3AED',
    transferSoft: '#F0E9FE',
    warning: '#F59F00',
    warningSoft: '#FFF4DE',
    danger: '#D92D20',
    success: '#0E9F6E',
    overlay: 'rgba(12,27,46,0.45)',
    skeleton: '#E4ECF7',
    shadow: '#0B3A7A',
    shadowOpacity: 0.07,
    radiusScale: 0.9,
  },
  dark: {
    bg: '#080D14',
    bgElevated: '#101824',
    card: '#101824',
    cardAlt: '#172130',
    border: '#243246',
    divider: '#1B2636',
    text: '#EAF1FA',
    textSecondary: '#9FB0C6',
    textTertiary: '#61738A',
    primary: '#4B9BFF',
    primarySoft: '#14263F',
    onPrimary: '#04101F',
    expense: '#FF6B6F',
    expenseSoft: '#3A1D20',
    income: '#3DD68C',
    incomeSoft: '#14332A',
    transfer: '#A78BFA',
    transferSoft: '#272042',
    warning: '#FDB022',
    warningSoft: '#3A2C12',
    danger: '#F97066',
    success: '#3DD68C',
    overlay: 'rgba(0,0,0,0.6)',
    skeleton: '#18212E',
    shadow: '#000000',
    shadowOpacity: 0.32,
    radiusScale: 0.9,
  },
};

const sakura: { light: Palette; dark: Palette } = {
  light: {
    bg: '#FFF5F9',
    bgElevated: '#FFFFFF',
    card: '#FFFFFF',
    cardAlt: '#FDECF3',
    border: '#F6D9E6',
    divider: '#FAE6EF',
    text: '#2B1220',
    textSecondary: '#6E4459',
    textTertiary: '#B48FA3',
    primary: '#EC4899',
    primarySoft: '#FCE7F1',
    onPrimary: '#FFFFFF',
    expense: '#E5484D',
    expenseSoft: '#FDEBEB',
    income: '#0E9F6E',
    incomeSoft: '#E4F6EF',
    transfer: '#8B5CF6',
    transferSoft: '#F0E9FE',
    warning: '#F59F00',
    warningSoft: '#FFF4DE',
    danger: '#D92D20',
    success: '#0E9F6E',
    overlay: 'rgba(43,18,32,0.45)',
    skeleton: '#FAE6EF',
    shadow: '#8A2A5B',
    shadowOpacity: 0.07,
    radiusScale: 1.25,
  },
  dark: {
    bg: '#140B10',
    bgElevated: '#1F131A',
    card: '#1F131A',
    cardAlt: '#281A22',
    border: '#3B2531',
    divider: '#2F1E28',
    text: '#FBEAF2',
    textSecondary: '#C9A6B8',
    textTertiary: '#8C6B7C',
    primary: '#F472B6',
    primarySoft: '#3A1B2B',
    onPrimary: '#1F0712',
    expense: '#FF6B6F',
    expenseSoft: '#3A1D20',
    income: '#3DD68C',
    incomeSoft: '#14332A',
    transfer: '#A78BFA',
    transferSoft: '#272042',
    warning: '#FDB022',
    warningSoft: '#3A2C12',
    danger: '#F97066',
    success: '#3DD68C',
    overlay: 'rgba(0,0,0,0.6)',
    skeleton: '#2B1C24',
    shadow: '#000000',
    shadowOpacity: 0.3,
    radiusScale: 1.25,
  },
};

const night: { light: Palette; dark: Palette } = {
  // night 主题的 light 变体 = 深色（这个主题只有一个外观）
  light: {
    bg: '#0B0D10',
    bgElevated: '#171A20',
    card: '#171A20',
    cardAlt: '#1E222A',
    border: '#2A2F38',
    divider: '#23272F',
    text: '#F2F4F7',
    textSecondary: '#A6AEBB',
    textTertiary: '#6B7484',
    primary: '#5B8DFF',
    primarySoft: '#1B2742',
    onPrimary: '#FFFFFF',
    expense: '#FF6B6F',
    expenseSoft: '#3A1D20',
    income: '#3DD68C',
    incomeSoft: '#14332A',
    transfer: '#A18BFF',
    transferSoft: '#282242',
    warning: '#FDB022',
    warningSoft: '#3A2C12',
    danger: '#F97066',
    success: '#3DD68C',
    overlay: 'rgba(0,0,0,0.65)',
    skeleton: '#22262E',
    shadow: '#000000',
    shadowOpacity: 0.35,
    radiusScale: 1,
  },
  dark: {
    bg: '#0B0D10',
    bgElevated: '#171A20',
    card: '#171A20',
    cardAlt: '#1E222A',
    border: '#2A2F38',
    divider: '#23272F',
    text: '#F2F4F7',
    textSecondary: '#A6AEBB',
    textTertiary: '#6B7484',
    primary: '#5B8DFF',
    primarySoft: '#1B2742',
    onPrimary: '#FFFFFF',
    expense: '#FF6B6F',
    expenseSoft: '#3A1D20',
    income: '#3DD68C',
    incomeSoft: '#14332A',
    transfer: '#A18BFF',
    transferSoft: '#282242',
    warning: '#FDB022',
    warningSoft: '#3A2C12',
    danger: '#F97066',
    success: '#3DD68C',
    overlay: 'rgba(0,0,0,0.65)',
    skeleton: '#22262E',
    shadow: '#000000',
    shadowOpacity: 0.35,
    radiusScale: 1,
  },
};

function worldPalette(w: (typeof WORLDS)[number]) {
  const base = w.dark ? night.dark : qing.light;
  const palette: Palette = {
    ...base, bg: w.bg, bgElevated: w.card, card: w.card, cardAlt: w.tint,
    primary: w.accent, primarySoft: w.tint, onPrimary: w.id === 'butter' ? '#FFFFFF' : w.ink, text: w.text,
    textSecondary: w.sub, textTertiary: w.dim, border: w.line, divider: w.line,
    shadow: w.dark ? base.shadow : w.accent, shadowOpacity: 0.06,
    radiusScale: w.radius === 10 ? 0.62 : 1.1,
    ...(w.id === 'christmas' ? {
      expense: '#FF9689', expenseSoft: '#4A2928', income: '#7FE6BB', incomeSoft: '#14473D',
      danger: '#FF9488', transfer: '#C4BEFF', transferSoft: '#303552', success: '#82E2BA',
    } : {}),
  };
  return {light: palette, dark: palette};
}

const REGISTRY: Record<ThemeId, { light: Palette; dark: Palette }> = {
  vinyl: worldPalette(WORLDS[0]),
  moon: worldPalette(WORLDS[1]),
  arcade: worldPalette(WORLDS[2]),
  butter: worldPalette(WORLDS[3]),
  christmas: worldPalette(WORLDS[4]),
  qing,
  graphite,
  warm,
  ocean,
  sakura,
  night,
};

/** 取某主题在指定明暗模式下的调色板 */
export function getPalette(theme: ThemeId, dark: boolean): Palette {
  const t = REGISTRY[theme] ?? qing;
  return dark ? t.dark : t.light;
}

/** 某主题是否只有深色外观（night）—— 选它时忽略系统明暗设置 */
export function isDarkOnly(theme: ThemeId): boolean {
  return theme === 'night';
}

/** 兼容旧代码：默认主题的浅色/深色 */
export const lightPalette = qing.light;
export const darkPalette = qing.dark;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 34, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '700' as const },
  heading: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  bodyStrong: { fontSize: 15, fontWeight: '600' as const },
  caption: { fontSize: 13, fontWeight: '400' as const },
  micro: { fontSize: 11, fontWeight: '500' as const },
} as const;

/** 按主题缩放圆角 */
export function r(p: Palette, base: number): number {
  return Math.round(base * p.radiusScale);
}

/** 卡片阴影（扁平主题 shadowOpacity 接近 0 时退化为无阴影） */
export function cardShadow(p: Palette, level: 1 | 2 | 3 = 1) {
  const o = p.shadowOpacity * (level === 1 ? 1 : level === 2 ? 1.6 : 2.4);
  const h = level === 1 ? 4 : level === 2 ? 8 : 16;
  return {
    shadowColor: p.shadow,
    shadowOpacity: o,
    shadowOffset: { width: 0, height: h / 2 },
    shadowRadius: h,
    elevation: level === 1 ? 2 : level === 2 ? 4 : 8,
  } as const;
}

/** 图表分类色序 */
export const chartColors = [
  '#2F6BFF',
  '#FF7A45',
  '#12B76A',
  '#7A5AF8',
  '#F04438',
  '#06AED4',
  '#F79009',
  '#EE46BC',
  '#0E9384',
  '#8B95A5',
];

/** 金额颜色：支出红、收入绿、转账紫（记账语义，与 A 股涨跌红绿无关） */
export function amountColor(p: Palette, type: 'expense' | 'income' | 'transfer'): string {
  if (type === 'expense') return p.expense;
  if (type === 'income') return p.income;
  return p.transfer;
}

export function amountSoftColor(p: Palette, type: 'expense' | 'income' | 'transfer'): string {
  if (type === 'expense') return p.expenseSoft;
  if (type === 'income') return p.incomeSoft;
  return p.transferSoft;
}
