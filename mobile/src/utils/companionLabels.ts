import {t} from '../i18n';

const phrases: Record<string,string> = {
  第一篇:'First page', 小脚印:'Paw prints', 拾光相机:'Snapshot', 春日列车:'Spring train',
  温暖小屋:'Cozy home', 岁月礼盒:'A year of gifts', 等待相遇:'Waiting to meet',
  初次见面:'First hello', 渐渐熟悉:'Getting closer', 日常伙伴:'Daily buddies',
  同行的朋友:'Travel friends', 默契搭档:'Close friends', 长久相伴:'Old friends',
  分你一只耳机:'Share my earbuds?', '再听一首？':'One more song?', 尾巴也跟着摇:'Wagging along!', 一起听完这首歌:'Stay for this song?',
  有一封信给你:'Mail for you!', 是我写的呀:'I wrote it!', 耳朵痒痒的:'That tickles!', 借你靠一会儿:'Lean on me',
  '啾！':'Chirp!', '啾啾，接住啦':'Chirp! Got it!', 羽毛顺好啦:'Feathers in place!', 在你手心歇一会儿:'A tiny nap in your hand',
  藏了一颗瓜子:'I hid a seed', 这一颗给你:'This one is yours', 呼噜呼噜:'Purr, purr', 好暖和呀:'So warm!',
  '叮铃，我在':'Jingle! I’m here', '听见铃声了吗？':'Hear the bells?', 再摸摸耳朵:'More ear rubs!', 分你一半围巾:'Share my scarf!',
  '存钱目标达成啦！':'Savings goal reached!', 这个月守住预算啦:'Under budget this month!',
  '记好了，晚安':'Saved. Good night!', 这笔记好啦:'Entry saved!', '早呀，伸个懒腰':'Morning! Stretch time!', 陪你打个盹:'Nap together?',
};

export const companionLabel = (value:string) => t(value,phrases[value] ?? value);
