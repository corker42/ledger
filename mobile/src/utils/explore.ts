import { shiftMonth } from '../utils/format';

export type Spend = {
  id: number;
  date: string;
  amount: number;
  category: string;
  ancestors?: string[];
  place: string;
  note: string;
  tags?:string;
  fx_json?:string|null;
};
export type Lens = 'place' | 'change' | 'budget' | 'category' | 'drivers';
export type Vocabulary = Pick<Spend,'place'|'category'|'ancestors'>[];
export type Selection = { lens: Lens; place?: string; category?: string; exactCategory?: boolean; coffee?:boolean };
type Group = { name: string; amount: number; before: number; count: number };

const placeOf = (tx: Spend) => tx.place.trim() || '未填地点';

export function filterSpend(rows: Spend[], selection: Selection): Spend[] {
  const { place, category } = selection;
  // 点排行榜只取直接记在该项下的交易；问账输入上级分类时聚合全部后代。
  return rows.filter(tx => (!selection.coffee||/咖啡|拿铁|美式|\b(coffee|latte|americano|espresso)\b/i.test(tx.category+' '+tx.note+' '+(tx.tags??''))) &&
    (!place || placeOf(tx) === place) &&
    (!category || tx.category === category || (!selection.exactCategory && tx.ancestors?.includes(category))));
}

/** 两个月取并集，保留上月有支出而本月归零的地点和类别。 */
export function rank(rows: Spend[], previous: Spend[], by: 'place' | 'category'): Group[] {
  const groups = new Map<string, Group>();
  function add(tx: Spend, current: boolean) {
    const name = by === 'place' ? placeOf(tx) : tx.category;
    const item = groups.get(name) ?? { name, amount: 0, before: 0, count: 0 };
    if (current) {
      item.amount += tx.amount;
      item.count++;
    } else {
      item.before += tx.amount;
    }
    groups.set(name, item);
  }
  rows.forEach(tx => add(tx, true));
  previous.forEach(tx => add(tx, false));
  return [...groups.values()].sort((a, b) => b.amount - a.amount || b.before - a.before);
}

// 端侧意图分类器。仅用这些手写短语训练，不学习用户账单、备注和问句。
const examples: Record<Lens, string[]> = {
  drivers: [
    '多花是因为笔数多了还是每笔更贵', '是多吃了几次还是每次更贵', '次数多了还是单价高了',
    '笔数和均价', '每笔平均花多少', '平均每笔多少钱', '单笔均额', '笔数与均额', '笔数变了吗',
    '是更常去还是每顿更贵了',
  ],
  place: [
    '钱都花在哪儿了', '花在什么地方', '花到哪里去了', '哪些地方花钱最多', '哪个地点最贵',
    '按地点看', '在哪里花得多', '消费地图', '支出分布', '消费足迹',
    '钱花在哪', '花在哪里了', '哪儿最贵', '哪里最贵', '地点排行', '哪个商圈消费最多',
    '消费最多的地方', '花得最多的地点', '主要花在哪些地方', '花钱最多的几个地方',
  ],
  category: [
    '哪类开销最大', '哪类花得最多', '花在哪一类', '分类排行', '看看支出分类', '按类别看',
    '消费构成', '各项占比', '支出明细', '消费明细', '花了多少钱', '总支出', '花销排行',
    '最多的分类', '什么分类花费最高', '分类占比', '消费', '开销如何', '花费多少', '哪类比较贵',
    '按类别看账单', '花得最多的是什么', '支出', '消费了多少',
  ],
  change: [
    '为什么多花了', '为什么花多了', '少花在哪里', '哪类涨得最多', '支出变化', '环比多了多少',
    '多花在哪里', '上月对比', '开销增加了多少', '花费下降', '少花了多少钱', '环比', '涨幅', '差额',
    '哪里多花了', '少花了多少', '哪类增长最大', '和上月比', '少花了哪些', '和上月相比有什么变化',
    '少花在哪些方面', '比上月多花了多少钱', '为什么多花这么多钱', '哪方面增长最多',
    '支出增加最多的类别', '为什么花了更多', '哪里省钱了', '在哪些地方省钱', '分类变动最多', '变动最大的分类',
  ],
  budget: [
    '还剩多少预算', '预算余额', '本月的预算', '预算还够吗', '超支了吗', '有没有超预算',
    '还能花多少', '剩下能花的钱', '预算用掉多少', '预算试算', '剩余预算',
    '预算', '预算多少钱', '预算超了吗', '超了多少钱', '还有多少钱可以用', '还剩多少钱', '怎么超了',
    '预算够不够用',
  ],
};

type Vector = Map<string, number>;
function terms(text: string) {
  const grams = new Set<string>();
  for (let i = 0; i < text.length; i++) {
    grams.add(text[i]);
    if (i > 0) grams.add(text.slice(i - 1, i + 1));
  }
  return grams;
}

// 二元词频 + 逆文档频率，邻接的双字比单字有更大权重，避免「花」「多」主导判断。
function train() {
  const frequency = new Map<string, number>();
  const documents = (Object.keys(examples) as Lens[]).flatMap(lens =>
    examples[lens].map(sentence => {
      const grams = terms(sentence);
      for (const gram of grams) frequency.set(gram, (frequency.get(gram) ?? 0) + 1);
      return { lens, grams };
    }));

  function vector(grams: Set<string>) {
    const weights: Vector = new Map();
    let norm = 0;
    for (const gram of grams) {
      const idf = 1 + Math.log((documents.length + 1) / (1 + (frequency.get(gram) ?? 0)));
      const weight = gram.length === 1 ? idf * 0.45 : idf;
      weights.set(gram, weight);
      norm += weight * weight;
    }
    for (const [gram, weight] of weights) weights.set(gram, weight / Math.sqrt(norm));
    return weights;
  }
  const vectors = documents.map(({lens, grams}) => ({lens, features:vector(grams)}));
  return (input: string): Lens | null => {
    const query = vector(terms(input));
    let best: Lens | null = null;
    let score = 0.32; // 小于阈值的近邻不生成结论。
    for (const {lens, features} of vectors) {
      let similarity = 0;
      for (const [term, weight] of features) similarity += weight * (query.get(term) ?? 0);
      if (similarity > score) {
        score = similarity;
        best = lens;
      }
    }
    return best;
  };
}
const classify = train();

// “昆明花了多少钱”与“花了多少钱”相似度很高。若地点或分类没有匹配，不能把全账本总额当答案。
const commonWords = new Set(Object.values(examples).flat().join('') +
  '我他你请查帮想问这些那呀呢吧到底会又否本金额总和分别共计展示列出大概一览具体帮忙一下分析为啥这么情况');

const validMonth = /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/;
const monthNames = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
function parsePeriod(input: string, month: string) {
  if (/\d{1,4}[/.]\d{1,2}|(?:^|\D)\d{1,2}-\d{1,2}(?:\D|$)|\d{4}-\d{1,2}-\d|\d月\d/.test(input)) return null;
  const normalized = input.replace(/月份/g, '月').replace(/上个?月比上上个?月/, '上月环比');
  // 单独说“上上月对比”没有指明另一端，不能截掉一个“上”当作上月。
  if (/上上个?月(?:对比|相比|比)/.test(normalized)) return null;
  const question = normalized.replace(/(?:和|与|跟)上个?月(?:相比|对比|比)|上个?月(?:对比|相比)/g, '环比')
    .replace(/(?:比|较|相比)(?:上个?月|前一个月)/g, '环比');
  // 上下文只提供基准月与它的相邻前月。其他比较周期交给 UI 说明，不将错就错。
  if (/(?:比|较|跟|和|与)(?:上上|下|前|这|本|当)个?月/.test(question)) return null;
  const iso = question.match(/(\d{4})-(\d{1,2})/);
  if (iso) return { month: iso[1] + '-' + iso[2].padStart(2,'0'), rest: question.replace(iso[0], '') };
  const absolute = question.match(/(?:(\d{4})年)?(\d{1,2}|[一二三四五六七八九十]{1,2})月/);
  if (absolute) {
    const num = Number(absolute[2]) || monthNames.indexOf(absolute[2]) + 1;
    return { month: (absolute[1] ?? month.slice(0, 4)) + '-' + String(num).padStart(2, '0'),
      rest: question.replace(absolute[0], '') };
  }
  const relative = question.match(/上上个?月|前个?月|上个?月|下个?月|这个?月|本月|当月/);
  if (!relative) return { month, rest: question };
  const offset = relative[0].startsWith('上上') || relative[0].startsWith('前') ? -2
    : relative[0].startsWith('上') ? -1 : relative[0].startsWith('下') ? 1 : 0;
  return { month: shiftMonth(month, offset), rest: question.replace(relative[0], '') };
}

const compact = (text: string) => text.replace(/[\s·，,。？?！!]/g, '').toLowerCase();

const enMonths = 'january february march april may june july august september october november december'.split(' ');
const enAliases: Record<string, string> = {
  'jiangling road':'江陵路', 'jiangling rd':'江陵路', 'jinji road':'金鸡路', 'jinji rd':'金鸡路',
  'hangzhou':'杭州', 'lunch':'午餐', 'dinner':'晚餐', 'breakfast':'早餐',
  'coffee':'咖啡', 'drinks':'饮料', 'beverages':'饮料', 'takeout':'外卖', 'delivery':'外卖',
  'transit':'公交地铁', 'metro':'公交地铁', 'food':'餐饮', 'dining':'餐饮',
};
const aliasPattern = new RegExp('\\b('+Object.keys(enAliases).join('|')+')\\b','g');
function hasLatin(input:string) {
  return /[a-z\u00c0-\u024f]/i.test(input);
}
function translateAliases(input:string, rows:Vocabulary) {
  // An exact, user-defined English label must never be replaced by a broader group.
  const names = new Set(rows.flatMap(r=>[r.category,r.place,...(r.ancestors??[])])
    .filter(Boolean).map(n=>n.trim().toLowerCase()));
  return input.toLowerCase().replace(aliasPattern,word=>names.has(word)?word:enAliases[word]);
}

// Keep the same read-only ledger slots and date checks for English questions.
// Unrecognized words (including unsupported locations) must never widen a filter.
function englishQuery(text:string, rows:Vocabulary) {
  if (/\bmay\s+(i|we|you)\b/i.test(text)) return '';
  let q=translateAliases(text,rows).replace(/[.,?!]/g,' ').replace(/\s+/g,' ').trim();
  q=q.replace(/\b(compared (?:with|to)|vs|than) (?:last|previous) month\b/g,'环比')
    .replace(/\b(last|previous|this|next) month\b/g,(_,x)=>x==='this'?'本月':x==='next'?'下月':'上月')
    .replace(/\b([a-z]+)(?: (\d{4}))?\b/g,(word,name,year)=>{
      const index=enMonths.findIndex(m=>name===m||name===m.slice(0,3));
      return index<0?word:(year?year+'年':'')+(index+1)+'月';
    });
  // We can compare two named months only when they are adjacent in the selected year.
  const pair=q.match(/(?:from )?\b(\d{1,2})月 (to|vs|versus|and|compared to|compared with) (\d{1,2})月/);
  if(pair) {
    const first=Number(pair[1]), second=Number(pair[3]);
    if(Math.abs(first-second)!==1 || (pair[0].startsWith('from ') && second<first)) return '';
    q=q.replace(pair[0],Math.max(first,second)+'月环比');
  }
  if (/^(?:all spending|all expenses|clear filters)$/.test(q)) return '全部支出';
  let intent='';
  if (/\bbudget\b/.test(q)) intent='还剩多少预算';
  else if (/\b(where|places?|map|locations?)\b/.test(q)) intent='钱花在哪';
  else if (/\b(average|count|often|frequency|each|per purchase|breakdown|split)\b/.test(q) ||
    (/\b(why|rise|rose|more|less|increase|fall|drop)\b/.test(q) && /[\u4e00-\u9fff]/.test(q.replace(/环比|\d{4}年|[上下本\d]月/g,'')))) intent='单笔均额';
  else if (/环比|\b(why|more|less|rise|rose|increase|changed?|drop|fall|compare)\b/.test(q)) intent='支出变化';
  else if (/\b(top|most|categories|category)\b/.test(q)) intent='哪类开销最大';
  else if (/\b(how much|spent|spending|spend|expenses|total)\b/.test(q)) intent='总支出';
  q=q.replace(/\b(why|what|how|did|does|do|was|were|is|are|i|me|my|much|money|costs?|price|go|up|down|rise|rose|fall|increase|drop|more|less|spend|spent|spending|expenses|total|top|most|which|categories|category|places?|where|locations?|map|budget|left|remaining|changed?|compare|average|count|purchases?|often|frequency|each|per|breakdown|split|the|and|or|of|about|for|please|show|in|at|on|near|by|only)\b/g,'')
    .replace(/环比/g,'').trim();
  // Known English labels are matched against the ledger again by slot().
  if (hasLatin(q.replace(aliasPattern,''))||(/\bonly\b/.test(text.toLowerCase())&&!q)) return '';
  return q+intent;
}

// A model can propose a view. Dates and filters must also be grounded in the
// user's question and the active ledger, independently of the model response.
export type ModelPlan = { lens: Lens | 'keep'; month: string; place: string; category: string };
export function checkPlan(plan:ModelPlan, text:string, current:Selection, rows:Vocabulary, month:string) {
  text=text.normalize('NFKC');
  if (hasLatin(text)) {
    const parsed=ask(text,current,rows,month);
    if (!parsed || parsed.month!==plan.month ||
      (plan.lens==='keep'?current.lens:plan.lens)!==parsed.selection.lens) return null;
    const matches=(token:string,value?:string)=>!token || (!!value &&
      [value,value.split('·').pop()!].some(v=>compact(translateAliases(token,rows))===compact(v)));
    if (!matches(plan.place,parsed.selection.place)||!matches(plan.category,parsed.selection.category)) return null;
    return parsed;
  }
  const query=compact(text);
  if (!query || query.length>120 || !validMonth.test(month) ||
      /工资|收入|转账|回款|新增|删除|记一笔|修改|日均|每天|每日|按天|几号|同比|季度|今年|去年|明年|今天|昨天|[上下本这]周|星期|[0-9一二三四五六七八九十]+[日号]|(?:次数|笔数)最多/.test(query)) return null;
  const period=parsePeriod(query,month);
  if (!period || period.month!==plan.month || !validMonth.test(plan.month) ||
      /\d年|[一二三四五六七八九十\d]月|[上下前这本当]个?月|\d{4}-\d/.test(period.rest)) return null;
  const places=new Set<string>(), categories=new Set<string>();
  for (const row of rows) {
    if (row.place) places.add(row.place);
    if (row.category) categories.add(row.category);
    for (const name of row.ancestors??[]) categories.add(name);
  }
  const p=slot(period.rest,places,true);
  const withoutPlace=period.rest.replace(p.token,'');
  const c=slot(withoutPlace,categories,false);
  if (slot(withoutPlace,places,true).token || slot(withoutPlace.replace(c.token,''),categories,false).token) return null;
  if ((p.token&&!p.name)||(c.token&&!c.name)||
      (p.token&&[...categories].some(name=>compact(name)===p.token))) return null;
  // Check any model-extracted strings against the actual slots. Never accept
  // invented merchants or use names as direct query parameters.
  if (plan.place && compact(plan.place)!==p.token && compact(plan.place)!==compact(p.name)) return null;
  if (plan.category && compact(plan.category)!==c.token) return null;
  if (plan.lens==='budget') return p.name||c.name ? null : {selection:{lens:'budget'} as Selection,month:plan.month};
  const clear=/(清空筛选|清除筛选|取消筛选|全部支出|全部消费|所有支出|不分地点和分类)/.test(query);
  const selection:Selection={...(clear?{}:current),lens:plan.lens==='keep'?current.lens:plan.lens};
  if (p.name) selection.place=p.name;
  if (c.name) {selection.category=c.name;delete selection.exactCategory;}
  if (selection.lens==='budget' && (selection.category||selection.place)) return null;
  if ((/只看|仅看|只要/.test(query) && !p.name && !c.name) ||
      (!p.name && /[\u4e00-\u9fff](?:路|大街|大道|商场|广场|门店|站|小区)/.test(period.rest))) return null;
  return {selection,month:plan.month};
}

// 全称或街道简称，优先最长匹配；重名地点不猜测。只有当前查询传入的名称参与匹配。
function slot(query: string, names: Set<string>, useSuffix: boolean) {
  let token = '', name = '';
  for (const candidate of names) {
    const suffix = useSuffix ? candidate.split('·').pop()! : candidate;
    for (const alias of new Set([compact(candidate), compact(suffix)])) {
      if (alias.length < 2 || alias.length < token.length || !query.includes(alias)) continue;
      name = alias.length === token.length ? '' : candidate;
      token = alias;
    }
  }
  return { token, name };
}

/** 只选择数据视图和筛选条件，不生成金额、不执行写入，不把自由文本拼接成 SQL。 */
export function ask(text: string, context: Selection, rows: Vocabulary, month: string):
  { selection: Selection; month: string } | null {
  if (text.length > 120) return null;
  text=text.normalize('NFKC');
  const input = compact(hasLatin(text) ? englishQuery(text,rows) : text);
  if ((/常去/.test(input)&&!/每顿更贵/.test(input)) || /经常|频率|频次|最频繁|最多次|日均|每天|每日|一天/.test(input)) return null;
  if (!input || input.length > 120 || !validMonth.test(month) ||
      /工资|收入|转账|回款|删除|清除账单|新增|记一笔|修改|改为|今年|去年|明年|今天|昨天|上周|本周|下周|季度|同比/.test(input)) return null;
  const period = parsePeriod(input, month);
  if (!period || !validMonth.test(period.month) || /\d年|[一二三四五六七八九十\d]月|[上下前这本当]个?月/.test(period.rest)) return null;
  const result = (selection: Selection) => ({ month: period.month, selection });
  const query = period.rest.replace(/^(?:那|帮我|请问|我想看|看看|看一下|给我看|只看|仅看|只要)+/, '')
    .replace(/(?:呢|吧|呀|啊)$/, '');
  if (!query) return input.includes('月') ? result({ ...context }) : null;
  if (/^(全部支出|全部消费|全部账单|所有支出|全部|清空筛选|清除筛选|取消筛选|重置筛选)$/.test(query)) return result({ lens:'place' });

  const places = new Set<string>(), categories = new Set<string>();
  for (const row of rows) {
    if (row.place) places.add(row.place.trim() || '未填地点');
    if (row.category) categories.add(row.category);
    for (const parent of row.ancestors ?? []) categories.add(parent);
  }
  const place = slot(query, places, true);
  if (place.token && [...categories].some(name => compact(name) === place.token)) return null;
  const withoutPlace = place.token ? query.replace(place.token, '') : query;
  const category = slot(withoutPlace, categories, false);
  if ((place.token && !place.name) || (category.token && !category.name)) return null;
  const rest = category.token ? withoutPlace.replace(category.token, '') : withoutPlace;
  if (slot(withoutPlace,places,true).token || slot(rest,categories,false).token) return null;
  if (/只看|仅看|只要/.test(input) && !place.name && !category.name) return null;
  if ([...rest].some(char => !commonWords.has(char))) return null;
  const scoped = !!(place.name || category.name);
  // “最多花在哪里”问的是地点排行，其中的“多花”没有环比含义。
  const wording = rest.replace(/最多花在哪一?类/g, '哪类花得最多')
    .replace(/最多花在(?:哪里|哪儿|哪几个地方|哪)/g, '花得最多的地点');
  const driverQuestion = /每笔|均额|均价|每[次顿]更贵|次数多了还是单价高了|笔数变了吗/.test(wording);
  if (!driverQuestion && /次数|几次|几笔|多少次|多少笔|笔数|平均/.test(wording)) return null;
  const intent = driverQuestion ? 'drivers' : /环比|多花|少花|花多了|花少了/.test(wording) ? 'change' : classify(wording);
  if (!intent && (!scoped || !/^(?:在|的|那|消费|花费|支出|花销|开销|花了多少|花多少|多少钱)*$/.test(rest))) return null;
  // 总预算不受筛选影响，避免拿全月额度减去局部花费。
  if (intent === 'budget') return scoped ? null : result({ lens:'budget' });
  const lens = intent ?? (place.name ? 'category' : context.lens === 'budget' ? 'place' : context.lens);
  const selection = { ...context, lens };
  if (place.name) selection.place = place.name;
  if (category.name) {
    selection.category = category.name;
    delete selection.exactCategory;
  }
  return result(selection);
}
