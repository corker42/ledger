import { t } from '../i18n';
import type { DayEntry } from './types';

// Fictional outings. IDs are stable across languages and cannot be used as transaction keys.
export function sampleOutings(): DayEntry[] {
  const groups = [t('交通','Transit'), t('餐饮','Food'), t('娱乐','Culture'), t('购物','Shopping')];
  const categories: [number,string][] = [
    [0,t('地铁','Metro')], [1,t('晚餐','Dinner')], [1,t('饮料','Drinks')], [3,t('鲜花','Flowers')],
    [2,t('电影','Cinema')], [2,t('展览','Exhibits')], [1,t('午餐','Lunch')], [0,t('单车','Bike')],
    [0,t('打车','Taxi')], [3,t('书刊','Books')], [1,t('早餐','Breakfast')], [2,t('演出','Theatre')],
  ];
  const rows: DayEntry[] = [];
  const icons = ['subway', 'restaurant', 'cafe', 'gift', 'film', 'camera', 'fast-food',
    'bicycle', 'car', 'book', 'restaurant', 'film'];
  function add(day:number, time:string, categoryId:number, zh:string, en:string, amount:number,
               received=0, kind:DayEntry['kind']=null, target:number|null=received||null) {
    const [groupId, category] = categories[categoryId];
    rows.push({ id:-rows.length-1, date:'2026-12-'+String(day).padStart(2,'0'), time, categoryId,
      category, categoryIcon:icons[categoryId], groupId, group:groups[groupId], place:'', note:t(zh,en), amount, received, kind, target });
  }
  add(26,'16:15',0,'地铁去老城','Metro to Old Town',400);
  add(26,'17:00',4,'老影院的重映场','A classic on the big screen',3800);
  add(26,'19:30',1,'四人小火锅','Hotpot for four',16800,12600,'aa');
  add(26,'21:05',2,'桂花拿铁','Osmanthus latte',1800,500,'refund');
  add(26,'22:20',8,'打车回家','Cab home',3250);
  add(24,'17:10',4,'江边露天电影','Riverside screening',2200);
  add(24,'19:15',1,'砂锅米线','Claypot noodles',1700);
  add(24,'20:35',0,'江边站末班地铁','Last metro by the river',400);
  add(23,'12:15',6,'工作午餐','Working lunch',4200,1200,'reimburse',3000);
  add(23,'18:50',9,'一本旧诗集','A used poetry book',1500);
  add(21,'09:20',10,'街口糯米卷','Rice rolls',850);
  add(21,'11:35',3,'白色洋桔梗','White lisianthus',2000);
  add(20,'09:35',3,'花市买了束冬青','Holly at the flower market',3500);
  add(20,'11:00',5,'纸雕展','Paper sculpture show',4800);
  add(20,'13:20',6,'湖边野餐','Picnic by the lake',4300);
  add(20,'16:00',7,'环湖单车','Cycle around the lake',300);
  add(18,'18:50',4,'胶片特别场','Film night',3600);
  add(18,'21:40',8,'雨夜回程','Taxi in the rain',2380);
  add(16,'08:30',10,'鸡蛋灌饼','Egg pancake',750);
  add(16,'12:00',6,'豌豆杂酱面','Pea noodles',1400);
  add(16,'14:00',2,'窗边的柠檬茶','Lemon tea',1000);
  add(15,'16:00',9,'书店的旅行杂志','Travel magazine',3000);
  add(15,'17:40',2,'热可可','Hot chocolate',1500);
  add(15,'19:25',1,'旧街牛肉面','Beef noodles',2100);
  add(13,'11:15',5,'木刻版画展','Woodcut exhibition',2800);
  add(13,'13:00',6,'双人披萨','Pizza for two',8200,4100,'aa');
  add(13,'17:15',0,'地铁回家','Metro home',350);
  add(12,'18:40',4,'动画短片集','Animated shorts',2800);
  add(12,'20:30',1,'鲜虾小馄饨','Shrimp wontons',1850);
  add(12,'21:15',8,'拼车到巷口','Shared taxi',1450);
  add(10,'12:05',6,'桥边盖饭','Rice bowl by the bridge',1600);
  add(10,'17:30',3,'一小把雏菊','A few daisies',1200);
  add(8,'18:10',11,'即兴喜剧','Improv night',6400);
  add(8,'20:45',2,'薄荷苏打','Mint soda',900);
  add(8,'21:30',0,'散场地铁','Metro after the show',500);
  add(6,'10:30',9,'城市步行指南','City walking guide',3500);
  add(6,'16:10',7,'河畔骑行','Riverside bike ride',450);
  add(6,'16:55',2,'小杯美式','Small Americano',1250);
  add(3,'18:30',8,'打车去车站','Cab to the station',2600);
  add(3,'18:55',1,'站台便当','Platform bento',2400);
  return rows;
}
