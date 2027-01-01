import React, { Activity, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Animated, Easing } from 'react-native';
import { THEMES, WORLDS, chartColors, worldIndex } from '../src/theme/tokens';
import { accents, colorsFor, resolveDark } from '../src/theme/appearance';
import { themeMotion } from '../src/theme/motion';
import { illustration, petImage } from '../src/theme/illustrations';
import { BudgetLights, BudgetSummary } from '../src/components/BudgetLights';
import { ThemeGesture } from '../src/components/ThemeGesture';
import { formatMoney } from '../src/utils/format';
import { sampleOutings } from '../src/day/sample';
import { dayPreview } from '../src/day/preview';
import { Palette } from './AppContext';
import { Ionicons } from './Icons';
import DayDesk from '../src/day/DayDesk';

const rows=sampleOutings();
const reduced=window.matchMedia('(prefers-reduced-motion:reduce)');
const guides={
  budget:['','','点光柱查看每一类还剩多少钱。','切换月份对比花费，或模拟记一笔，看看哪一类接近上限。'],
  pairs:['两个周末，','剪出第三天','从两天里，选一天想再过的日子。','揭晓后点「剪出第三天」，试试把两个周末接起来。'],
  cut:['看完纸雕展，','去吃小火锅','左边点「纸雕展」，右边点「四人小火锅」。','也可以拖动滑块调整时间。印成下次票后，沿途的原单都能翻看。'],
  trip:['有些周六，','值得再过一次','这一趟，你想把哪几笔算在一起？','点一行取舍。想保留电影、换种方式回家，就点「下次，换一站」。'],
  mix:['留住电影，','换个回程','点电影旁的锁，再点打车旁的「换地铁」。','也可以点站名自填价格。印张下次票，再沿着路线走一遍。'],
  plan:['下一趟，','打算怎么过','在行程上左右拖，沿着每一站看看累计花费。','到「再调一调」里换一站，或者先收进票夹，随时回来。'],
  print:['就这一晚，','留张纪念','原单和已收回的款项，都留在这张票上。','把它放进票夹，再试着把回程的打车换成地铁。'],
  shelf:['喜欢的日子，','收在这里','打开一张票，看看当时的行程和自己的选择。','「这一趟」右上方，随时能回到票夹。'],
  dates:['从哪天开始，','你来剪辑','点日期只看一天，点「拼入」加一天。','两天可以接成行程，也可以照着两张票剪出新的一天。'],
  together:['电影散场，','总是打车吗','点「有电影没打车」，看看那晚怎么回的家。','还可以交换两类支出，看看从打车反过来问，答案有什么变化。'],
  uses:['这台相机，','用了几天','点「今天用过」，看票根上多出一个孔。','点日历可以补打或撤回。设个单次目标，算算还要带它出门几天。']
};

// All demo amounts are cents. Each snapshot represents the 18th, including that day.
const categories=[
  {id:1,title:'餐饮',icon:'restaurant',color:chartColors[1],available:90000},
  {id:2,title:'交通',icon:'bus',color:chartColors[2],available:30000},
  {id:3,title:'购物',icon:'bag',color:chartColors[3],available:60000},
  {id:4,title:'娱乐',icon:'film',color:chartColors[0],available:40000},
  {id:5,title:'咖啡',icon:'cafe',color:chartColors[7],available:16000},
];
const months=[
  {label:'10 月',daysLeft:14,spent:[66800,5400,51200,12100,9000]},
  {label:'11 月',daysLeft:13,spent:[28400,21300,24200,34600,3800]},
  {label:'12 月',daysLeft:14,spent:[80900,10800,63100,19800,11500]},
];
const available=categories.reduce((sum,item)=>sum+item.available,0);
const examples=[12800,5800,9600,7600,2800];

function SimulateButton({theme,ink,motion,motionReplay,onAdd,children}) {
  const button=useRef(null);
  const [size,resize]=useState(null);
  const [phase]=useState(()=>new Animated.Value(0));
  const [entries,markEntry]=useState(0);
  useLayoutEffect(()=>{
    const node=button.current;
    const measure=()=>resize({width:node.clientWidth,height:node.clientHeight});
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    phase.setValue(0);
    if(!motion)return;
    const run=Animated.timing(phase,{
      toValue:1,duration:themeMotion[theme].duration,easing:Easing.linear,
      useNativeDriver:false,isInteraction:false,
    });
    run.start();
    return ()=>run.stop();
  },[theme,phase,motion,motionReplay,entries]);
  return <button ref={button} onClick={()=>{onAdd();markEntry(n=>n+1)}}>
    {motion&&size&&size.width>0&&<span aria-hidden="true" className="gesture">
      <ThemeGesture themeId={theme} phase={phase} width={size.width} height={size.height} color={ink}/>
    </span>}
    <span className="simulate-label"><Ionicons name="add" size={20}/>{children}</span>
  </button>;
}

function BudgetDemo({motion,hidden,theme,ink,onTheme,motionReplay,replay}) {
  const [month,chooseMonth]=useState(1);
  const [counts,record]=useState(()=>months.map(()=>0));
  const snapshot=months[month], count=counts[month];
  const next=count%categories.length;
  const adjust=delta=>record(list=>list.map((n,i)=>i===month?Math.max(0,n+delta):n));
  const items=categories.map((category,i)=>{
    const times=Math.floor(count/categories.length)+(i<next?1:0);
    return {...category,spent:snapshot.spent[i]+times*examples[i]};
  });
  const spent=items.reduce((sum,item)=>sum+item.spent,0);
  const dailyAllowance=Math.max(0,Math.floor((available-spent)/snapshot.daysLeft));
  return <div className="budget-demo">
    <div className="quick-theme">
      <label>
        <select value={theme} onChange={e=>onTheme(e.target.value)} aria-label="预览主题">
          {THEMES.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <Ionicons name="chevron-down" size={15}/>
      </label>
      <span>{themeMotion[theme].name}</span>
    </div>
    <div className="months" role="group" aria-label="体验月份">
      <span>2026 年</span>
      {months.map(({label},i)=><button key={label} aria-pressed={month===i} onClick={()=>chooseMonth(i)}>{label}</button>)}
    </div>
    <div className="budget-card">
      <BudgetSummary spent={spent} available={available} dailyAllowance={dailyAllowance} hidden={hidden} motion={motion}/>
    </div>
    <div className="budget-card">
      <div className="category-heading">
        <h2>分类预算</h2>
        {!hidden&&<button onClick={replay} disabled={!motion} title={themeMotion[theme].description}>
          <Ionicons name={motion?'refresh-outline':'pause-outline'} size={17}/>
          {motion?'重播动效':'动效已关闭'}
        </button>}
      </div>
      <BudgetLights items={items} hidden={hidden} motion={motion}/>
    </div>
    {!hidden&&<div className="simulate">
      <SimulateButton theme={theme} ink={ink} motion={motion} motionReplay={motionReplay} onAdd={()=>adjust(1)}>
        模拟记一笔 · {categories[next].title} {formatMoney(examples[next],{symbol:true})}
      </SimulateButton>
      <button aria-label="撤销上笔模拟支出" disabled={!count} onClick={()=>adjust(-1)}>撤销</button>
    </div>}
    <small>合成账单截至每月 18 日，模拟支出仅在本页有效。</small>
  </div>;
}

const classic=THEMES.filter(item=>!WORLDS.some(w=>w.id===item.id));
const fromUrl=new URLSearchParams(location.search).get('theme');
const initial=THEMES.some(t=>t.id===fromUrl)?fromUrl:'moon';
const uri=source=>source.uri??source;
function Preview() {
  const [theme,choose]=useState(initial);
  const [pet,setPet]=useState('auto');
  const [accent,setAccent]=useState('default');
  const [dark,night]=useState(false);
  const [motion,animate]=useState(true);
  const [limited,reduce]=useState(reduced.matches);
  const [hidden,hide]=useState(false);
  const [visible,setVisible]=useState(!document.hidden);
  const [motionReplay,play]=useState(0);
  const [help,toggle]=useState(false);
  const [saved,save]=useState([]);
  const [round,restart]=useState(0);
  const [view,show]=useState('pairs');
  const [budget,setBudget]=useState(true);
  const overlay=help||(!budget&&hidden);
  const guide=budget?guides.budget:guides[view]??guides.pairs;
  const i=worldIndex(theme);
  const world=WORLDS[i];
  const themed=world.id===theme;
  const look={themeId:theme,pet:pet==='auto'?world.id:pet,accent,motion:visible&&!limited&&motion&&!hidden&&!help};
  const p=colorsFor(look,resolveDark(theme,dark?'dark':'light',dark));
  const replay=()=>play(n=>n+1);
  function selectTheme(id) {
    if(id===theme&&budget&&look.motion)replay();
    choose(id);
    toggle(false);
  }
  useEffect(()=>{
    const update=()=>reduce(reduced.matches);
    const visibility=()=>setVisible(!document.hidden);
    reduced.addEventListener?.('change',update);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      reduced.removeEventListener?.('change',update);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[]);
  const options=<>
    <div className="worlds">
      {WORLDS.map((w,j)=><button key={w.id} aria-pressed={theme===w.id} onClick={()=>selectTheme(w.id)}>
        <img src={uri(pet==='off'?illustration(j,'book'):petImage(j))} width="42" height="42" alt=""/>
        <span>{w.name}</span>
      </button>)}
    </div>
    <div className="classics" role="group" aria-label="经典主题">
      {classic.map(t=><button key={t.id} aria-pressed={theme===t.id} onClick={()=>selectTheme(t.id)}>
        <span className="swatch" style={{background:'linear-gradient(135deg,'+t.swatch[0]+' 50%,'+t.swatch[1]+' 50%)'}}/>
        {t.name}
      </button>)}
    </div>
    <div aria-live="polite" className="motion-note">
      <strong>{themeMotion[theme].name}</strong>
      <span>{themeMotion[theme].description}</span>
    </div>
    <div className="settings">
      {!themed&&theme!=='night'&&<label>深色外观<input type="checkbox" checked={dark} onChange={e=>night(e.target.checked)}/></label>}
      <label>伙伴<select value={pet} onChange={e=>setPet(e.target.value)}>
        <option value="auto">跟随主题</option>{WORLDS.map(w=><option key={w.id} value={w.id}>{w.pet}</option>)}<option value="off">关闭</option>
      </select></label>
      <label>强调色<select value={accent} onChange={e=>setAccent(e.target.value)}>
        <option value="default">跟随主题</option>{accents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select></label>
    </div>
    <div className="actions">
      <button onClick={()=>{hide(!hidden);toggle(false)}}>{hidden?'显示金额':'隐藏金额'}</button>
      <button disabled={limited} onClick={()=>animate(!motion)}>{limited?'系统静态':motion?'关闭动效':'开启动效'}</button>
      <button onClick={()=>{restart(v=>v+1);save([]);hide(false);toggle(false)}}>重玩</button>
    </div>
  </>;
  return <main style={{'--bg':p.bg,'--fg':p.text,'--sub':p.textSecondary,'--line':p.border,'--card':p.card,
    '--primary':p.primary,'--pressed':p.primarySoft,'--ink':p.onPrimary,'--r':(themed?world.radius:14)+'px'}}>
    <aside inert={overlay}>
      <div className="brand"><img src={uri(illustration(i,'book'))} width="34" height="34" alt=""/>台账 · 另一天<span>2.6.0</span></div>
      <h1>主题与宠物</h1>
      {options}
      {!hidden&&<p className="guide">{guide[2]}<br/>{guide[3]}</p>}
      <footer>离线体验 · {budget?'3 个月预算示例':'14 天合成账单'}<br/>不会访问个人账本，刷新后示例会重置。</footer>
    </aside>
    <section className="stage" aria-label="台账离线体验">
      <div className="panel">
        <div className="experience" inert={overlay} style={{display:overlay?'none':'flex'}}>
          <nav aria-label="切换体验">
            <button aria-label={hidden?'显示金额':'隐藏金额'} onClick={()=>hide(!hidden)}>
              <Ionicons name={hidden?'eye-off-outline':'eye-outline'}/>
            </button>
            <div>
              <button aria-pressed={budget} onClick={()=>setBudget(true)}>预算</button>
              <button aria-pressed={!budget} onClick={()=>setBudget(false)}>另一天</button>
            </div>
            <button aria-label="主题与宠物" onClick={()=>toggle(true)}><Ionicons name="color-palette-outline"/></button>
          </nav>
          <Palette.Provider value={{...look,palette:p,hideAmount:hidden,motionReplay}}>
            <Activity mode={budget?'visible':'hidden'}>
              <BudgetDemo key={round} motion={look.motion} hidden={hidden} theme={theme} ink={p.onPrimary}
                onTheme={selectTheme} motionReplay={motionReplay} replay={replay}/>
            </Activity>
            <Activity mode={budget?'hidden':'visible'}>
              <DayDesk key={round} rows={rows} webPreview={dayPreview} motion={look.motion} symbol="¥" source="合成示例"
                month="2026-12" span={1} passes={saved} onClose={()=>toggle(true)} onTheme={()=>toggle(true)}
                onSource={()=>toggle(true)} onView={show} onRead={()=>{}} onWindow={()=>{}} onStore={async list=>save(list)}/>
            </Activity>
          </Palette.Provider>
        </div>
        {overlay&&<div className="layer">
          <h2>{help?'主题与宠物':'金额已隐藏'}</h2>
          {help&&options}
          {help&&<p>{guide[2]}{guide[3]}</p>}
          <p>离线体验仅使用虚构记录，刷新后示例会重置。</p>
          <button className="back" onClick={()=>help?toggle(false):hide(false)}>{help?(budget?'回到预算':'回到另一天'):'显示金额并继续'}</button>
        </div>}
      </div>
    </section>
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
