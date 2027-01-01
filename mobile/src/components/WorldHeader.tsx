import {currencySign} from '../i18n';
import { t as tr, label as displayLabel, isEnglish } from '../i18n';
import { monthAbbr } from '../utils/monthAbbr';
import React, { useMemo, useState } from 'react';
import { MotionAmount } from './MotionAmount';
import { useMotion } from '../hooks/useMotion';
import { Animated, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SvgXml } from 'react-native-svg';
import { useApp } from '../store/AppContext';
import { WORLDS, worldIndex } from '../theme/tokens';
import { scenery } from '../theme/scenery';
import { formatMoney, currentMonthStr } from '../utils/format';
import { Icon, IconCircle, Sheet } from './ui';
import { WorldPicker } from './Worlds';
import { Companion } from './Companion';
import { WinterLights, WinterSky } from './Winter';

export function WorldHeader({expense,income,net,onLedger,onAdd,saved,suspended,budgetMet}:{
  expense:number;income:number;net:number;onLedger:()=>void;onAdd:()=>void;saved:number;
  suspended?:boolean;budgetMet?:boolean
}) {
  const {month,setMonth,ledgers,ledgerId,themeId,palette:p,hideAmount,setHideAmount,pet,accent}=useApp();
  const motion = useMotion();
  const [press] = useState(() => new Animated.Value(0));
  React.useEffect(() => {
    if (!motion) press.setValue(0);
    return () => press.stopAnimation();
  }, [motion, press]);
  const push = (down: boolean) => {
    if (!motion) return;
    if (down) Animated.timing(press, { toValue: 1, duration: 85, useNativeDriver: true }).start();
    else Animated.spring(press, { toValue: 0, stiffness: 370, damping: 21, mass: 0.65, useNativeDriver: true }).start();
  };
  const [glint] = useState(() => new Animated.Value(0));
  const lastSaved = React.useRef(saved);
  React.useEffect(() => {
    const changed = lastSaved.current !== saved;
    lastSaved.current = saved;
    glint.setValue(0);
    if (!motion || hideAmount || !changed) return;
    const pass = Animated.timing(glint, {
      toValue: 1, delay: 170, duration: 670, useNativeDriver: true, isInteraction: false,
    });
    pass.start();
    return () => pass.stop();
  }, [saved, motion, hideAmount, glint]);
  const [picker,setPicker]=useState(false);
  const [dates,setDates]=useState(false);
  const [year,setYear]=useState(Number(month.slice(0,4)));
  const width=useWindowDimensions().width;
  const i=worldIndex(themeId), w=WORLDS[i], classic=w.id!==themeId;
  const custom = classic || accent !== 'default';
  const winter=themeId==='christmas';
  const background=useMemo(()=>scenery(i),[i]);
  const size=Math.min(166,Math.floor(width*(winter?0.363:0.38)));
  const money=(value:number)=>hideAmount?'****':formatMoney(value);
  const current=currentMonthStr();
  const ledger=ledgers.find(l=>l.id===ledgerId);
  const small=width<360;
  const inset=small?16:22;
  const label=isEnglish() ? monthAbbr(Number(month.slice(5))) + (month.slice(0,4)===current.slice(0,4)?'':' '+month.slice(0,4)) : (month.slice(0,4)===current.slice(0,4)?'':month.slice(0,4)+'年')+Number(month.slice(5))+'月';
  return <View>
    <View style={{paddingHorizontal:inset,paddingTop:i===3&&!classic?32:14,paddingBottom:16}}>
      {winter?<View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:42}}>
        <WinterSky/>
      </View>:!classic && background?<View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0}}>
        <SvgXml xml={background} width="100%" height="100%"/>
      </View>:null}
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Pressable onPress={onLedger} accessibilityLabel={tr("切换账本", "Switch ledger")} style={{flex:1,flexDirection:'row',alignItems:'center',gap:7,minHeight:44}}>
          <IconCircle name="book" color={p.primary} size={30}/>
          <Text style={{fontSize:17,fontWeight:'700',color:p.text,flexShrink:1}} numberOfLines={1}>{displayLabel(ledger?.name??tr("账本", "Ledger"))}</Text>
          <Icon name="chevron-down" size={14} color={p.textSecondary}/>
        </Pressable>
        <Pressable onPress={()=>setPicker(true)} accessibilityLabel={tr("主题与宠物", "Themes and pets")} style={{padding:12}}>
          <Icon name="color-palette-outline" size={20} color={p.text}/>
        </Pressable>
        <Pressable onPress={()=>{setYear(Number(month.slice(0,4)));setDates(true);}} accessibilityLabel={tr("选择月份", "Select month")}
          style={{paddingHorizontal:12,paddingVertical:9,flexDirection:'row',alignItems:'center',gap:6,borderRadius:Math.min(w.radius,22),borderColor:p.text+'22',borderWidth:1,backgroundColor:p.card+'77'}}>
          <Icon name="calendar-outline" size={15} color={p.text}/>
          <Text style={{fontSize:13,fontWeight:'600',color:p.text}}>{label}</Text>
          <Icon name="chevron-down" size={12} color={p.text}/>
        </Pressable>
      </View>
      <View style={{minHeight:Math.max((small?158:176)+(winter?40:0),pet==='off'?0:size+38),justifyContent:'center',paddingBottom:winter?26:0}}>
        <View style={{position:'absolute',bottom:5,right:winter?3:0}}>
          <Companion size={size} saved={saved} suspended={suspended || picker || dates} budgetMet={budgetMet}/>
        </View>
        <View style={{width:pet==='off'?'75%':'55%'}}>
          <Pressable hitSlop={8} onPress={()=>setHideAmount(!hideAmount)} accessibilityLabel={hideAmount?tr("显示金额", "Show amounts"):tr("隐藏金额", "Hide amounts")} style={{flexDirection:'row',alignItems:'center',gap:8,alignSelf:'flex-start'}}>
            <Text style={{fontSize:14,color:p.textSecondary,fontWeight:'500'}}>{month===current?tr("本月支出", "Spent this month"):label+tr('支出',' spending')}</Text>
            <Icon name={hideAmount?'eye-off-outline':'eye-outline'} size={17} color={p.textSecondary}/>
          </Pressable>
          <MotionAmount prefix={currencySign()+" "} prefixSize={22} value={money(expense)}
            style={{fontSize:small?34:41,letterSpacing:-1.1,fontWeight:'700',color:p.text,marginVertical:8,fontVariant:['tabular-nums']}}/>
          <View style={{flexDirection:'row',gap:10}}>
            {([tr("收入", "Income"),tr("结余", "Net")] as const).map((key,j)=><View key={key} style={{flex:1}}>
              <Text style={{fontSize:12,color:p.textSecondary,marginBottom:2}}>{key}</Text>
              <MotionAmount value={money(j?net:income)} style={{fontSize:14,color:p.text,fontWeight:'600',fontVariant:['tabular-nums']}}/>
            </View>)}
          </View>
          {winter?<WinterLights/>:null}
        </View>
      </View>
      <Animated.View style={motion && { transform: [
        { scaleX: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.98] }) },
        { scaleY: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] }) },
      ] }}>
      <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={tr("记一笔", "Add entry")}
        onPressIn={() => push(true)} onPressOut={() => push(false)}
        style={({pressed})=>({opacity:pressed?0.84:1})}>
        <LinearGradient colors={custom?[p.primary,p.primary]:[w.start,w.end]} start={{x:0,y:0}} end={{x:1,y:1}}
          style={{height:54,borderRadius:w.radius,overflow:'hidden',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7}}>
          {motion && !hideAmount && <Animated.View pointerEvents="none" style={{
            position:'absolute', left:0, width:120, height:88,
            transform:[{ translateX:glint.interpolate({inputRange:[0,1],outputRange:[-140,width]}) },{rotate:'18deg'}],
          }}>
            <LinearGradient colors={[p.card+'00',p.card+'63',p.card+'00']} start={{x:0,y:0}} end={{x:1,y:0}}
              style={{flex:1}}/>
          </Animated.View>}
          {winter?<Icon name="sparkles" size={14} color={w.ink+'88'} style={{position:'absolute',left:22}}/>:null}
          <Icon name="add" size={22} color={custom?p.onPrimary:w.ink}/>
          <Text style={{color:custom?p.onPrimary:w.ink,fontWeight:'700',fontSize:17}}>{tr("记一笔", "Add entry")}</Text>
          {winter?<Icon name="sparkles" size={14} color={w.ink+'88'} style={{position:'absolute',right:22}}/>:null}
        </LinearGradient>
      </Pressable>
      </Animated.View>
    </View>
    <WorldPicker visible={picker} onClose={()=>setPicker(false)}/>
    <Sheet visible={dates} onClose={()=>setDates(false)} title={tr("选择月份", "Select month")}>
      <View style={{padding:20,gap:14}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
          <Pressable hitSlop={12} onPress={()=>setYear(v=>v-1)}><Icon name="chevron-back" size={22} color={p.text}/></Pressable>
          <Text style={{fontWeight:'700',fontSize:17,color:p.text}}>{year} {tr("年", "")}</Text>
          <Pressable hitSlop={12} onPress={()=>setYear(v=>v+1)}><Icon name="chevron-forward" size={22} color={p.text}/></Pressable>
        </View>
        <View style={{flexDirection:'row',flexWrap:'wrap'}}>{Array.from({length:12},(_,j)=>{
          const value=year+'-'+String(j+1).padStart(2,'0');
          return <Pressable key={j} onPress={()=>{setMonth(value);setDates(false);}}
            style={{width:'25%',alignItems:'center',paddingVertical:15,backgroundColor:month===value?p.primarySoft:'transparent',borderRadius:18}}>
            <Text style={{color:month===value?p.primary:p.text,fontWeight:'600'}}>{tr(`${j+1} 月`,monthAbbr(j+1))}</Text>
          </Pressable>;
        })}</View>
        <Pressable onPress={()=>{setMonth(current);setDates(false);}} style={{alignItems:'center',padding:12}}>
          <Text style={{color:p.primary}}>{tr("回到本月", "This month")}</Text>
        </Pressable>
      </View>
    </Sheet>
  </View>;
}
