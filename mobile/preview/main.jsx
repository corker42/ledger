import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { THEMES, WORLDS, worldIndex } from '../src/theme/tokens';
import { accents, colorsFor, resolveDark } from '../src/theme/appearance';
import { illustration, petImage } from '../src/theme/illustrations';
import { sampleOutings } from '../src/day/sample';
import { Palette } from './AppContext';
import DayDesk from '../src/day/DayDesk';

const rows=sampleOutings();
const reduced=window.matchMedia('(prefers-reduced-motion:reduce)');
const guides={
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
  const [help,toggle]=useState(false);
  const [saved,save]=useState([]);
  const [round,restart]=useState(0);
  const [view,show]=useState('pairs');
  const guide=guides[view]??guides.pairs;
  const i=worldIndex(theme);
  const world=WORLDS[i];
  const themed=world.id===theme;
  const look={themeId:theme,pet:pet==='auto'?world.id:pet,accent,motion:!limited&&motion&&!hidden&&!help};
  const p=colorsFor(look,resolveDark(theme,dark?'dark':'light',dark));
  useEffect(()=>{
    const update=()=>reduce(reduced.matches);
    reduced.addEventListener?.('change',update);
    return ()=>reduced.removeEventListener?.('change',update);
  },[]);
  const options=<>
    <div className="worlds">
      {WORLDS.map((w,j)=><button key={w.id} aria-pressed={theme===w.id} onClick={()=>choose(w.id)}>
        <img src={uri(pet==='off'?illustration(j,'book'):petImage(j))} width="42" height="42" alt=""/>
        <span>{w.name}</span>
      </button>)}
    </div>
    <div className="settings">
      <label>经典主题<select value={themed?'':theme} onChange={e=>choose(e.target.value)}>
        <option disabled value="">选择经典主题</option>
        {classic.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
      {!themed&&theme!=='night'&&<label>深色外观<input type="checkbox" checked={dark} onChange={e=>night(e.target.checked)}/></label>}
      <label>伙伴<select value={pet} onChange={e=>setPet(e.target.value)}>
        <option value="auto">跟随主题</option>{WORLDS.map(w=><option key={w.id} value={w.id}>{w.pet}</option>)}<option value="off">关闭</option>
      </select></label>
      <label>强调色<select value={accent} onChange={e=>setAccent(e.target.value)}>
        <option value="default">跟随主题</option>{accents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select></label>
    </div>
    <div className="actions">
      <button onClick={()=>hide(true)}>隐藏金额</button>
      <button disabled={limited} onClick={()=>animate(!motion)}>{limited?'系统静态':motion?'关闭动效':'开启动效'}</button>
      <button onClick={()=>{restart(v=>v+1);save([]);hide(false);toggle(false)}}>重玩</button>
    </div>
  </>;
  return <main style={{'--bg':p.bg,'--fg':p.text,'--sub':p.textSecondary,'--line':p.border,'--card':p.card,
    '--primary':p.primary,'--pressed':p.primarySoft,'--ink':p.onPrimary,'--r':(themed?world.radius:14)+'px'}}>
    <aside inert={help||hidden}>
      <div className="brand"><img src={uri(illustration(i,'book'))} width="34" height="34" alt=""/>台账 · 另一天<span>2.3.0</span></div>
      <h1>主题与宠物</h1>
      {options}
      {!hidden&&<p className="guide">{guide[2]}<br/>{guide[3]}</p>}
      <footer>离线体验 · 14 天合成账单<br/>不会访问个人账本，刷新后示例会重置。</footer>
    </aside>
    <section className="stage" aria-label="另一天体验">
      <div className="panel">
        <div className="experience" inert={help||hidden} style={{display:help||hidden?'none':'flex'}}>
          <Palette.Provider value={{...look,palette:p}}>
            <DayDesk key={round} rows={rows} demo motion={look.motion} symbol="¥" source="合成示例"
              month="2026-12" span={1} passes={saved} onClose={()=>toggle(true)} onTheme={()=>toggle(true)}
              onSource={()=>toggle(true)} onView={show} onRead={()=>{}} onWindow={()=>{}} onStore={async list=>save(list)}/>
          </Palette.Provider>
        </div>
        {(hidden||help)&&<div className="layer">
          <h2>{hidden?'金额已隐藏':'主题与宠物'}</h2>
          {!hidden&&options}
          {!hidden&&<p>{guide[2]}{guide[3]}</p>}
          <p>离线体验仅使用虚构记录，刷新后示例会重置。</p>
          <button className="back" onClick={()=>{hide(false);toggle(false)}}>{hidden?'显示金额并继续':'回到另一天'}</button>
        </div>}
      </div>
    </section>
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
