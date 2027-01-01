import {currencySign} from '../i18n';
import { t as tr, label as displayLabel, isEnglish } from '../i18n';
import { monthAbbr } from '../utils/monthAbbr';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { MotionAmount } from './MotionAmount';
import { ThemeGesture } from './ThemeGesture';
import { useMotion } from '../hooks/useMotion';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SvgXml } from 'react-native-svg';
import { useApp } from '../store/AppContext';
import { WORLDS, worldIndex } from '../theme/tokens';
import { themeMotion } from '../theme/motion';
import { scenery } from '../theme/scenery';
import { formatMoney, currentMonthStr } from '../utils/format';
import { Icon, IconCircle, Sheet } from './ui';
import { WorldPicker } from './Worlds';
import { Companion } from './Companion';
import { WinterLights, WinterSky } from './Winter';

const driver = { useNativeDriver: Platform.OS !== 'web', isInteraction: false };

export function WorldHeader({expense,income,net,onLedger,onAdd,saved,suspended,offscreen,budgetMet}:{
  expense:number;income:number;net:number;onLedger:()=>void;onAdd:()=>void;saved:number;
  suspended?:boolean;offscreen?:boolean;budgetMet?:boolean
}) {
  const {month,setMonth,ledgers,ledgerId,themeId,palette:p,hideAmount,setHideAmount,pet,accent}=useApp();
  const focused = useIsFocused();
  const motion = useMotion() && focused && !hideAmount && !offscreen;
  const spec = themeMotion[themeId];
  const [picker,setPicker]=useState(false);
  const [dates,setDates]=useState(false);
  const covered = !!suspended || !!offscreen || picker || dates;
  const [buttonWidth, measureButton] = useState(0);
  const [press] = useState(() => new Animated.Value(0));
  useLayoutEffect(() => {
    press.setValue(0);
    return () => press.stopAnimation();
  }, [motion, spec, press]);
  const push = (down: boolean) => {
    if (!motion) return;
    Animated.timing(press, {
      ...driver, toValue: down ? 1 : 0, easing: spec.easing,
      duration: down ? Math.min(115, Math.round(spec.digits / 2)) : spec.digits,
    }).start();
  };
  const [phase] = useState(() => new Animated.Value(0));
  const lastSaved = useRef(saved);
  const lastTheme = useRef(themeId);
  const measured = buttonWidth > 0;
  useLayoutEffect(() => {
    phase.setValue(0);
    // The copy sheet can notify success one render before it actually closes.
    // Consume at most the most recent save, and never replay after privacy or theme changes.
    if (!motion || lastTheme.current !== themeId) {
      lastTheme.current = themeId;
      lastSaved.current = saved;
      return;
    }
    if (covered || !measured || lastSaved.current === saved) return;
    lastSaved.current = saved;
    const pass = Animated.timing(phase, {
      ...driver, toValue: 1, delay: 230, duration: spec.duration, easing: Easing.linear,
    });
    pass.start();
    return () => pass.stop();
  }, [saved, motion, covered, measured, themeId, phase, spec]);
  const [year,setYear]=useState(Number(month.slice(0,4)));
  const width=useWindowDimensions().width;
  const i=worldIndex(themeId), w=WORLDS[i], classic=w.id!==themeId;
  const custom = classic || accent !== 'default';
  const ink = custom ? p.onPrimary : w.ink;
  const keyTravel = themeId === 'arcade' ? 3 : spec.press * 22;
  const squash = themeId === 'butter' ? 1 + spec.press * .16 : 1 - spec.press * .32;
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
          <Companion size={size} saved={saved} suspended={covered} budgetMet={budgetMet}/>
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
        { translateY: press.interpolate({ inputRange: [0, 1], outputRange: [0, keyTravel] }) },
        { scaleX: press.interpolate({ inputRange: [0, 1], outputRange: [1, squash] }) },
        { scaleY: press.interpolate({ inputRange: [0, 1], outputRange: [1, 1 - spec.press] }) },
      ] }}>
      <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={tr("记一笔", "Add entry")}
        onLayout={event => measureButton(event.nativeEvent.layout.width)}
        onPressIn={() => push(true)} onPressOut={() => push(false)}
        style={({pressed})=>({opacity:pressed?0.84:1})}>
        <LinearGradient colors={custom?[p.primary,p.primary]:[w.start,w.end]} start={{x:0,y:0}} end={{x:1,y:1}}
          style={{height:54,borderRadius:classic ? spec.radius : w.radius,overflow:'hidden',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7}}>
          {motion && !covered && measured && <View pointerEvents="none" style={StyleSheet.absoluteFill}
            importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <ThemeGesture themeId={themeId} phase={phase} width={buttonWidth} height={54} color={ink}/>
          </View>}
          {winter?<Icon name="sparkles" size={14} color={ink+'88'} style={{position:'absolute',left:22}}/>:null}
          <Icon name="add" size={22} color={ink}/>
          <Text style={{color:ink,fontWeight:'700',fontSize:17}}>{tr("记一笔", "Add entry")}</Text>
          {winter?<Icon name="sparkles" size={14} color={ink+'88'} style={{position:'absolute',right:22}}/>:null}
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
