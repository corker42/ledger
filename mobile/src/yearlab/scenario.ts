import type { TxType } from '../db/types';

export type Pocket = 'bank' | 'wallet' | 'savings';
export type Entry = {
  type: TxType;
  amount: number;
  account: Pocket;
  to?: Pocket;
  category?: string;
  date: string;
  time: string;
  place: string;
  note: string;
  tag: string;
  returnsTo?: Entry;
};

export interface Allowance {
  month: string;
  category: '餐饮' | '购物' | null;
  amount: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const byTime = (a: Entry, b: Entry) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : a.time < b.time ? -1 : a.time > b.time ? 1 : 0;
const home = '杭州 · 金鸡路';
const studio = '杭州 · 江陵路';
const bank = '手机银行';

// 虚构工作室的排班。春节回绍兴，五一去苏州，国庆回家。
function itinerary(day: string) {
  if ((day >= '01-28' && day <= '02-03') || (day >= '10-01' && day <= '10-05')) return '绍兴';
  if (day >= '05-01' && day <= '05-04') return '苏州';
  return null;
}

const studioBreaks = new Set([
  '01-01', '01-27', '02-04', '04-04', '05-05', '06-02', '10-06', '10-07', '10-08',
]);
const studioSaturdays = new Set(['01-26', '02-08', '04-27', '09-28', '10-11']);

export function makeYear() {
  const entries: Entry[] = [];
  const budgets: Allowance[] = [];
  let seed = 20251231;
  const roll = (n: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  const pick = <T>(choices: readonly T[]) => choices[roll(choices.length)];
  const at = (hour: number, min = 0, span = 50) => pad(hour) + ':' + pad(min + roll(span));
  const add = (item: Entry) => {
    entries.push(item);
    return item;
  };
  const buy = (day: string, time: string, category: string, amount: number, note: string,
    place: string, tag: string, account: Pocket = 'wallet') =>
    add({ date: '2025-' + day, time, type: 'expense', account, category, amount, note, place, tag });
  const earn = (day: string, time: string, category: string, amount: number, note: string, place: string,
    tag: string, returnsTo?: Entry) => add({
    date: '2025-' + day, time, type: 'income', account: returnsTo?.account ?? 'bank',
    category, amount, note, place, tag, returnsTo,
  });

  earn('01-01', '06:30', '奖金补贴', 320000, '入职安家补贴到账', bank, '新工作');
  for (let i = 0; i < 12; i++) {
    const m = i + 1;
    const prefix = pad(m) + '-';
    const month = '2025-' + pad(m);
    const summer = m >= 6 && m <= 9;
    const winter = m <= 2 || m === 12;
    const payDay = [10, 10, 10, 10, 9, 10, 10, 8, 10, 10, 10, 10][i];
    const save = [1800, 2400, 2600, 2500, 1500, 1200, 3000, 2400, 2600, 1900, 2100, 3600][i];
    budgets.push(
      { month, category: null, amount: [7800, 5700, 6000, 5900, 7900, 7300, 6100, 6500, 6200, 7400, 6800, 7200][i] * 100 },
      { month, category: '餐饮', amount: (m === 2 ? 1250 : m === 5 ? 1750 : summer ? 1550 : 1450) * 100 },
      { month, category: '购物', amount: (m === 6 ? 3100 : m === 11 ? 1700 : 700) * 100 },
    );
    earn(prefix + pad(payDay), at(10), '基本工资', m <= 6 ? 895000 : 965000,
      m === 7 ? '转正调薪后的第一笔工资' : m + ' 月到手工资', bank, '发薪日');
    buy(prefix + '03', '09:15', '宽带话费', 7900, '手机套餐自动续费', '运营商 App', '固定开支', 'bank');
    buy(prefix + '12', at(9), '房租', m <= 6 ? 265000 : 275000, m === 7 ? '续租半年，房租每月涨 100' : m + ' 月房租',
      home, '固定开支', 'bank');
    buy(prefix + '14', at(19), '水电燃气', (summer ? 18800 : winter ? 14900 : 8500) + roll(3800),
      summer ? '水电燃气，空调用得多' : '水电燃气合缴', home, '固定开支', 'bank');
    add({ type: 'transfer', date: month + '-15', time: '08:10', account: 'bank', to: 'savings',
      amount: save * 100, place: bank, note: '工资卡转到应急金账户', tag: '存钱计划' });
    buy(prefix + '18', '10:00', '订阅会员', 1500, '音乐会员月付', '音乐 App', '订阅', 'bank');

    for (let n = 1; n <= new Date(Date.UTC(2025, m, 0)).getUTCDate(); n++) {
      const day = prefix + pad(n);
      const weekday = new Date(Date.UTC(2025, i, n)).getUTCDay();
      const away = itinerary(day);
      if (away === '绍兴') {
        if (roll(3) !== 0) buy(day, at(15), '零食', 1100 + roll(3900), pick(['给家里买坚果', '奶油小攀', '黄酒棒冰和糕点']), '绍兴 · 仓桥直街', '回家');
        continue;
      }
      if (away === '苏州') {
        const stop = ['平江路', '拙政园', '金鸡湖', '山塘街'][n - 1];
        const place = away + ' · ' + stop;
        buy(day, at(11), '午餐', 2800 + roll(3300), pick(['苏式汤面', '鲜肉月饼和小馄饨', '蟹粉拌面']), place, '苏州旅行');
        buy(day, at(14), '公交地铁', 400, '地铁去' + stop, place, '苏州旅行');
        if (n < 4) buy(day, at(18), '晚餐', 6300 + roll(4500), '和同学吃苏帮菜，已平摊', place, '苏州旅行');
        continue;
      }
      const work = studioSaturdays.has(day) || (weekday > 0 && weekday < 6 && !studioBreaks.has(day));
      const sharedDinner = weekday === 5 && n >= 13 && n <= 19;
      if (work) {
        if (roll(10) < 8) buy(day, at(8, 2, 21), '早餐', pick([550, 650, 800, 950, 1200]),
          pick(['豆浆和菜包', '鸡蛋饼加生菜', '饭团带走', '茶叶蛋和牛奶']), home, '上班日');
        buy(day, at(8, 25, 15), '公交地铁', 300, '地铁上班', '杭州 · 金鸡路站', '通勤');
        if (roll(10) < (n > 24 ? 2 : 5)) {
          buy(day, at(9, 5, 45), '饮料', pick([990, 1290, 1500, 1880]),
            summer ? '冰美式咖啡' : pick(['燕麦拿铁咖啡', '咖啡店的热美式']), studio, '咖啡');
        }
        if (roll(8) !== 0) {
          const delivery = roll(4) === 0;
          buy(day, at(12, 0, 35), delivery ? '外卖' : '午餐', (delivery ? 2100 : 1550) + roll(1150),
            pick(['鸡腿饭加卤蛋', '酸菜鱼套餐', '片儿川', '番茄牛肉饭', '小碗菜拼盘']), studio, '工作餐');
        }
        const overtime = !sharedDinner && roll(11) === 0;
        if (overtime) {
          buy(day, at(19), '外卖', 2400 + roll(1100), '赶稿，在公司吃晚饭', studio, '加班');
          buy(day, at(22), '打车', 3100 + roll(1600), '加班晚了，打车回家', studio, '加班');
        } else {
          const bus = roll(6) === 0;
          buy(day, at(18, 0, 30), '公交地铁', bus ? 200 : 300, bus ? '公交回家' : '下班地铁', studio, '通勤');
          if (!sharedDinner && roll(10) < 4 && day !== '12-31') {
            buy(day, at(19), '晚餐', 1750 + roll(1800), pick(['楼下的番茄面', '小店盖饭', '砂锅米线', '麻辣烫']), home, '下班后');
          }
        }
      } else {
        if (weekday === 6 || roll(3) === 0) {
          buy(day, at(10), '日用百货', 4900 + roll(6600), '买菜，周末备好下周的便当', '杭州 · 社区生鲜店', '自己做饭');
          if (roll(2)) {
            // 按季节细分，保留原有伪随机数序列、交易日期与总金额。
            const fruit = n % 3 === 0 ? '混合水果' : summer ? '葡萄' : n % 2 ? '苹果' : '香蕉';
            const note = fruit === '混合水果' ? (summer ? '西瓜和葡萄' : '苹果和香蕉') : '这周的加餐 · ' + fruit;
            buy(day, at(10, 50, 10), fruit, 1600 + roll(2100), note, home, '自己做饭');
          }
        }
        if (roll(3) === 0) buy(day, at(14), '饮料', 1750 + roll(1900), '和朋友喝咖啡', '杭州 · 湖滨', '周末');
        if (weekday === 6 && n >= 21 && n <= 27) {
          buy(day, at(19), '电影演出', pick([3590, 3990, 4800, 5600]), '周末看电影', '杭州 · 滨江电影院', '周末');
        }
      }
      if (sharedDinner) {
        const share = pick([5900, 6800, 7850, 8200, 9500]);
        const dinner = buy(day, at(19, 30, 30), '请客聚餐', share * 4, '四人火锅，先垫付', '杭州 · 萧山火锅店', 'AA 聚餐');
        for (const [j, friend] of ['阿南', '小满', '星星'].entries()) {
          earn(day, '21:' + pad(2 + j * 13 + roll(10)), '报销退款', share, friend + ' 的火锅 AA 回款', '微信转账', 'AA 聚餐', dinner);
        }
      }
    }
  }

  buy('01-25', '15:12', '礼物', 42800, '带回家的年货礼盒', '杭州 · 武林广场', '春节', 'bank');
  buy('01-28', '09:15', '火车机票', 2850, '春节回绍兴', '杭州东站', '春节');
  buy('01-29', '10:20', '红包', 100000, '给爸妈拜年', '绍兴 · 家里', '春节', 'bank');
  earn('01-29', '17:51', '红包礼金', 36600, '家族群的新年红包', '微信红包', '春节');
  buy('02-03', '17:32', '火车机票', 2850, '返杭上班', '绍兴北站', '春节');
  buy('02-21', '21:46', '游戏充值', 6800, '和朋友一起入手双人游戏', '游戏商店', '游戏');
  buy('03-08', '11:08', '服饰鞋包', 31900, '春天的轻便跑鞋', '杭州 · 湖滨', '运动', 'bank');
  buy('03-22', '09:05', '门诊挂号', 3000, '换季过敏挂号', '杭州 · 社区门诊', '健康');
  buy('03-22', '09:52', '药品', 7360, '抗过敏药和眼药水', '杭州 · 社区门诊', '健康');
  buy('04-11', '20:16', '课程培训', 56900, '周末插画进阶课', '在线课堂', '副业', 'bank');
  earn('04-25', '16:09', '奖金补贴', 128000, '一季度项目奖', bank, '奖金');
  buy('04-26', '16:18', '旅行度假', 99000, '苏州三晚民宿，已付自己的部分', '民宿平台', '苏州旅行', 'bank');
  buy('05-01', '07:43', '火车机票', 11200, '杭州东到苏州', '杭州东站', '苏州旅行', 'bank');
  buy('05-02', '13:10', '旅行度假', 8000, '拙政园门票', '苏州 · 拙政园', '苏州旅行');
  buy('05-04', '17:10', '火车机票', 11150, '苏州回杭州', '苏州站', '苏州旅行', 'bank');
  buy('05-11', '09:40', '礼物', 32900, '母亲节寄一束芍药', '花店小程序', '家人', 'bank');
  buy('06-18', '20:15', '数码电器', 329900, '换一块画插画的平板', '品牌旗舰店', '创作工具', 'bank');
  earn('07-23', '16:18', '稿费设计', 88000, '第一份书店海报稿费', bank, '副业');
  buy('08-09', '14:20', '维修保养', 68900, '手机意外碎屏，更换屏幕', '杭州 · 手机维修店', '意外', 'bank');
  buy('08-23', '17:40', '礼物', 23800, '小满生日，印了一本旅行相册', '杭州 · 照相馆', '生日', 'bank');
  const coat = buy('09-10', '21:15', '服饰鞋包', 36900, '秋季风衣，尺码偏大', '服装旗舰店', '网购', 'bank');
  earn('09-16', '13:15', '报销退款', 36900, '风衣退货，全额退款', '服装旗舰店', '退款', coat);
  earn('09-26', '17:48', '稿费设计', 125000, '秋季市集视觉设计尾款', bank, '副业');
  buy('10-01', '08:12', '火车机票', 2850, '回家参加表姐婚礼', '杭州东站', '婚礼');
  buy('10-03', '11:54', '红包', 120000, '表姐婚礼随礼', '绍兴 · 婚宴厅', '婚礼', 'bank');
  buy('10-05', '17:20', '火车机票', 2850, '国庆返杭', '绍兴北站', '回家');
  const headphones = buy('11-11', '20:05', '数码电器', 89900, '通勤降噪耳机', '数码自营店', '双十一', 'bank');
  earn('11-17', '09:30', '报销退款', 7000, '耳机价保，退差价', '数码自营店', '退款', headphones);
  buy('11-23', '16:50', '服饰鞋包', 55800, '入冬换羽绒服', '杭州 · 龙湖天街', '换季', 'bank');
  earn('12-12', '14:05', '稿费设计', 158000, '节日橱窗插画稿费', bank, '副业');
  buy('12-24', '20:30', '礼物', 16900, '办公室交换礼物，手冲壶', '杭州 · 龙湖天街', '圣诞节', 'bank');
  earn('12-26', '16:02', '奖金补贴', 568000, '年终奖到账', bank, '奖金');
  buy('12-31', '22:36', '饮料', 3600, '跨年夜的两杯热可可', '杭州 · 钱江世纪公园', '跨年');

  const ledger: Entry[] = [];
  let wallet = 0;
  for (const row of entries.sort(byTime)) {
    if (row.account === 'wallet') {
      if (row.type === 'expense' && wallet < row.amount) {
        const amount = 100000;
        const minute = Number(row.time.slice(3));
        const time = minute ? row.time.slice(0, 3) + pad(minute - 1) : pad(Number(row.time.slice(0, 2)) - 1) + ':59';
        ledger.push({ date: row.date, time, type: 'transfer', account: 'bank', to: 'wallet', amount,
          note: '工资卡转入日常钱包', place: bank, tag: '生活费' });
        wallet += amount;
      }
      wallet += row.type === 'income' ? row.amount : -row.amount;
    }
    ledger.push(row);
  }
  return { entries: ledger.sort(byTime), budgets };
}
