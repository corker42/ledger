// 首次启动的种子数据：默认账本、二级分类、常用账户。

export const DEFAULT_LEDGER = {
  name: '日常账本',
  icon: 'book',
  color: '#2F6BFF',
};

export interface SeedCategory {
  name: string;
  icon: string;
  color: string;
  children: { name: string; icon?: string }[];
}

/** 支出分类（一级 + 二级） */
export const EXPENSE_CATEGORIES: SeedCategory[] = [
  {
    name: '餐饮',
    icon: 'restaurant',
    color: '#FF7A45',
    children: [
      { name: '早餐', icon: 'cafe' },
      { name: '午餐', icon: 'fast-food' },
      { name: '晚餐', icon: 'pizza' },
      { name: '外卖', icon: 'bicycle' },
      { name: '零食', icon: 'ice-cream' },
      { name: '饮料', icon: 'beer' },
      { name: '水果', icon: 'nutrition' },
    ],
  },
  {
    name: '交通',
    icon: 'bus',
    color: '#2F6BFF',
    children: [
      { name: '公交地铁', icon: 'subway' },
      { name: '打车', icon: 'car-sport' },
      { name: '加油', icon: 'speedometer' },
      { name: '停车过路', icon: 'parking' },
      { name: '火车机票', icon: 'airplane' },
    ],
  },
  {
    name: '购物',
    icon: 'cart',
    color: '#F04438',
    children: [
      { name: '日用百货', icon: 'basket' },
      { name: '服饰鞋包', icon: 'shirt' },
      { name: '数码电器', icon: 'phone-portrait' },
      { name: '美妆护肤', icon: 'sparkles' },
      { name: '家居家装', icon: 'bed' },
    ],
  },
  {
    name: '居住',
    icon: 'home',
    color: '#7A5AF8',
    children: [
      { name: '房租', icon: 'key' },
      { name: '水电燃气', icon: 'water' },
      { name: '物业取暖', icon: 'business' },
      { name: '宽带话费', icon: 'wifi' },
      { name: '维修保养', icon: 'hammer' },
    ],
  },
  {
    name: '娱乐',
    icon: 'game-controller',
    color: '#12B76A',
    children: [
      { name: '电影演出', icon: 'film' },
      { name: '游戏充值', icon: 'game-controller' },
      { name: '运动健身', icon: 'barbell' },
      { name: '旅行度假', icon: 'earth' },
      { name: '订阅会员', icon: 'card' },
    ],
  },
  {
    name: '医疗',
    icon: 'medkit',
    color: '#06AED4',
    children: [
      { name: '药品', icon: 'medical' },
      { name: '门诊挂号', icon: 'fitness' },
      { name: '检查化验', icon: 'pulse' },
      { name: '体检', icon: 'body' },
      { name: '保险', icon: 'shield-checkmark' },
    ],
  },
  {
    name: '学习',
    icon: 'school',
    color: '#F79009',
    children: [
      { name: '书籍资料', icon: 'book' },
      { name: '课程培训', icon: 'laptop' },
      { name: '文具耗材', icon: 'pencil' },
    ],
  },
  {
    name: '人情',
    icon: 'gift',
    color: '#EE46BC',
    children: [
      { name: '红包', icon: 'mail-open' },
      { name: '礼物', icon: 'gift' },
      { name: '请客聚餐', icon: 'people' },
    ],
  },
  {
    name: '其他',
    icon: 'ellipsis-horizontal-circle',
    color: '#8B95A5',
    children: [{ name: '杂项支出', icon: 'ellipsis-horizontal' }],
  },
];

/** 收入分类（一级 + 二级） */
export const INCOME_CATEGORIES: SeedCategory[] = [
  {
    name: '工资',
    icon: 'cash',
    color: '#12B76A',
    children: [
      { name: '基本工资', icon: 'wallet' },
      { name: '奖金补贴', icon: 'trophy' },
      { name: '加班费', icon: 'time' },
    ],
  },
  {
    name: '兼职',
    icon: 'briefcase',
    color: '#2F6BFF',
    children: [
      { name: '稿费设计', icon: 'brush' },
      { name: '咨询顾问', icon: 'chatbubbles' },
      { name: '副业收入', icon: 'storefront' },
    ],
  },
  {
    name: '理财',
    icon: 'trending-up',
    color: '#F79009',
    children: [
      { name: '利息收益', icon: 'cash' },
      { name: '基金股票', icon: 'stats-chart' },
      { name: '分红', icon: 'pie-chart' },
    ],
  },
  {
    name: '其他收入',
    icon: 'ellipsis-horizontal-circle',
    color: '#8B95A5',
    children: [
      { name: '红包礼金', icon: 'gift' },
      { name: '报销退款', icon: 'receipt' },
      { name: '二手转卖', icon: 'swap-horizontal' },
    ],
  },
];

export interface SeedAccount {
  name: string;
  type: string;
  icon: string;
  color: string;
}

export const DEFAULT_ACCOUNTS: SeedAccount[] = [
  { name: '现金', type: 'cash', icon: 'cash', color: '#12B76A' },
  { name: '支付宝', type: 'alipay', icon: 'wallet', color: '#1677FF' },
  { name: '微信钱包', type: 'wechat', icon: 'chatbubble-ellipses', color: '#07C160' },
  { name: '银行卡', type: 'bank', icon: 'card', color: '#7A5AF8' },
  { name: '信用卡', type: 'credit', icon: 'card-outline', color: '#F04438' },
];

/** 分类调色板（自定义分类时可选） */
export const CATEGORY_COLORS = [
  '#FF7A45',
  '#F04438',
  '#EE46BC',
  '#7A5AF8',
  '#2F6BFF',
  '#06AED4',
  '#12B76A',
  '#F79009',
  '#8B95A5',
  '#0E9384',
  '#C11574',
  '#4E5BA6',
];

/** 分类图标候选 */
export const CATEGORY_ICONS = [
  'restaurant', 'cafe', 'fast-food', 'pizza', 'beer', 'nutrition', 'ice-cream',
  'bus', 'subway', 'car-sport', 'airplane', 'bicycle', 'speedometer',
  'cart', 'basket', 'shirt', 'phone-portrait', 'sparkles', 'bed',
  'home', 'key', 'water', 'wifi', 'hammer', 'business',
  'game-controller', 'film', 'barbell', 'earth', 'card',
  'medkit', 'medical', 'fitness', 'pulse', 'shield-checkmark',
  'school', 'book', 'laptop', 'pencil',
  'gift', 'mail-open', 'people', 'heart',
  'cash', 'wallet', 'trophy', 'briefcase', 'trending-up', 'stats-chart',
  'paw', 'leaf', 'musical-notes', 'camera', 'color-palette', 'construct',
  'ellipsis-horizontal-circle', 'pricetag',
];
