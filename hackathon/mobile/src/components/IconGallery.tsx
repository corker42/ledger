import { t as tr } from '../i18n';
import React, { useState } from 'react';
import {View,Pressable,Text} from 'react-native';
import {usePalette} from '../store/AppContext';
import glyphs from '../theme/glyphs.json';
import {CATEGORY_ICONS} from '../db/seed';
import {Chip,Input,IconCircle,Icon} from './ui';

const drawn='restaurant cafe subway basket book home receipt pie-chart person pizza ice-cream nutrition beer bicycle car-sport airplane shirt phone-portrait bed game-controller film medkit gift paw school laptop wallet cash camera'.split(' ');
const fruitIcons = ['apple','banana','orange','grapes','strawberry','mix'].map(s => 'tz-fruit-' + s);
const all=[...new Set([...drawn,...fruitIcons,...CATEGORY_ICONS,...glyphs])].filter(k=>glyphs.includes(k) || fruitIcons.includes(k));
const hints:Record<string,string>={
 'tz-fruit-apple':'水果苹果','tz-fruit-banana':'水果香蕉','tz-fruit-orange':'水果橙子柑橘',
 'tz-fruit-grapes':'水果葡萄提子','tz-fruit-strawberry':'水果草莓','tz-fruit-mix':'水果混合水果大杂烩果盘',
 restaurant:'餐饮午饭晚餐吃饭火锅面条',cafe:'咖啡早餐饮品',subway:'地铁通勤公交交通',basket:'购物日用百货',book:'书本阅读账本学习',
 home:'家庭房租居住',receipt:'发票小票账单报销', 'pie-chart':'报表统计预算',person:'个人我的',pizza:'披萨晚饭餐饮',
 'ice-cream':'冰淇淋甜点零食',nutrition:'水果苹果',beer:'奶茶饮料酒咖啡',bicycle:'单车骑行外卖交通',
 'car-sport':'汽车打车交通',airplane:'飞机机票旅行出行旅游',shirt:'衣服服装服饰购物', 'phone-portrait':'手机数码话费',
 bed:'酒店住宿床房租', 'game-controller':'游戏娱乐充值',film:'电影娱乐演出',medkit:'医院医疗药箱看病',gift:'礼物红包人情礼金',
 paw:'宠物猫狗',school:'学费学校教育毕业学习',laptop:'笔记本电脑数码办公',wallet:'工资收入钱包支付',cash:'零钱收入奖金现金',camera:'相机摄影拍照照片',
 card:'银行卡信用卡',barbell:'运动健身',fitness:'健康运动',train:'火车高铁',bus:'公交交通',ticket:'票务',water:'水费',flash:'电费',
 wifi:'网络宽带',people:'朋友聚会社交',heart:'恋爱约会',musical:'音乐',brush:'绘画',pencil:'文具',business:'工作办公楼',
 bag:'购物包包',cart:'购物超市',leaf:'绿植花草',briefcase:'工作工资',trending:'投资理财',time:'时间加班',sparkles:'美妆护肤',
 key:'钥匙租房',hammer:'维修',build:'修理',trophy:'奖金奖杯',boat:'船旅行',flower:'花',headset:'耳机音乐',storefront:'店铺副业',
 earth:'旅游旅行',shield:'保险',calendar:'日历',cog:'设置',pricetag:tr('标签', 'Tags'),videocam:'视频',sunny:'晴天',rainy:'下雨',
 baseball:'棒球',basketball:'篮球运动',football:'足球运动',watch:'手表',desktop:'台式电脑',schoolbag:'书包',cut:'理发',watermelon:'西瓜',
 trainspotting:'轨道',print:'打印',document:'文档',chatbubble:'聊天微信',construct:'维修',medical:'医疗药品',speedometer:'加油油费',
};
export function IconGallery({value,select}:{value:string;select:(key:string)=>void}){
 const p=usePalette();
 const [q,search]=useState('');
 const [page,jump]=useState(0);
 const term=q.trim().toLowerCase();
 const result=!term?all:all.filter(k=>(k+' '+(hints[k]??hints[k.split('-')[0]]??'')).includes(term));
 const size=30, max=Math.max(1,Math.ceil(result.length/size));
 return <View style={{gap:9}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:9}}>
    <IconCircle name={value} color={p.primary} size={32}/>
    <Text style={{color:p.text,fontSize:15,fontWeight:'600'}}>{tr('分类图标 ·', 'Icons ·')} {result.length}</Text>
    <Text style={{color:p.textSecondary,fontSize:12,marginLeft:'auto'}}>{!term&&page===0?tr('主题精选', 'Featured'):(page+1)+' / '+max}</Text>
   </View>
   <Input value={q} onChangeText={v=>{search(v);jump(0);}} placeholder={tr('搜索咖啡、地铁、宠物或英文图标名', 'Search icons by name, e.g. cafe or subway')}/>
   <View style={{flexDirection:'row',flexWrap:'wrap'}}>
    {result.slice(page*size,page*size+size).map(key=><Pressable key={key}
      accessibilityRole="button" accessibilityLabel={tr(hints[key]||key, key.replace(/-/g, ' '))} accessibilityState={{selected:value===key}}
      style={{width:'16.66%',alignItems:'center',paddingVertical:6,backgroundColor:value===key?p.primarySoft:'transparent',
       borderRadius:12,borderWidth:1.5,borderColor:value===key?p.primary:'transparent'}} onPress={()=>select(key)}>
      <IconCircle name={key} color={p.primary} size={34}/>
      {key===value?<View style={{position:'absolute',bottom:1,right:0,backgroundColor:p.card,borderRadius:10}}>
        <Icon name="checkmark-circle" size={15} color={p.primary}/></View>:null}
    </Pressable>)}
   </View>
   {!result.length?<Text style={{color:p.textSecondary}}>{tr('没有匹配的图标，试试更短的关键词。', 'No icons found. Try fewer letters.')}</Text>:null}
   {max>1?<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
    <Chip label={tr('上一页', 'Previous')} onPress={()=>jump((page+max-1)%max)}/>
    <Text style={{color:p.textSecondary}}>{page+1} / {max}</Text>
    <Chip label={tr('下一页', 'Next')} onPress={()=>jump((page+1)%max)}/>
   </View>:null}
 </View>;
}
