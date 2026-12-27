import { getPalette, isDarkOnly, isPet, THEMES, WORLDS, worldIndex, type ThemeId, type PetChoice } from './tokens';

export const accents = [
  {id:'qing', name:'青账', day:['#00765A','#DCF6EC','#FFFFFF'], night:['#62E7C4','#19463C','#002F26']},
  {id:'graphite', name:'石墨', day:['#26323A','#E3E9EB','#FFFFFF'], night:['#D3DDE3','#33434E','#132128']},
  {id:'warm', name:'暖阳', day:['#AB4900','#FFEBDA','#FFFFFF'], night:['#FFB971','#593418','#3F2107']},
  {id:'ocean', name:'深海', day:['#1059BC','#E1EEFF','#FFFFFF'], night:['#8CC5FF','#1E3B5B','#0A2748']},
  {id:'sakura', name:'樱粉', day:['#AB2763','#FFE4EF','#FFFFFF'], night:['#FFA7CB','#53283D','#48112A']},
  {id:'night', name:'夜阑', day:['#41359A','#EBE8FF','#FFFFFF'], night:['#BFB3FF','#37325A','#221951']},
] as const;
export type Accent = 'default' | typeof accents[number]['id'];
export type Appearance = { themeId:ThemeId; pet:Exclude<PetChoice,'auto'>; accent:Accent; motion:boolean };
export function readAppearance(theme:string,pet:string,accent:string,motion:boolean):Appearance {
  const themeId=THEMES.find(t=>t.id===theme)?.id ?? 'vinyl';
  return {
    themeId, motion,
    pet:isPet(pet) && pet!=='auto' ? pet : WORLDS[worldIndex(themeId)].id,
    accent:accents.find(t=>t.id===accent)?.id ?? 'default',
  };
}
export function resolveDark(id:ThemeId,mode:'light'|'dark'|'system',systemDark:boolean) {
  return WORLDS.find(w=>w.id===id)?.dark ?? (isDarkOnly(id) || (mode==='system' ? systemDark : mode==='dark'));
}

export function colorsFor(style:Appearance,dark:boolean){
  const palette=getPalette(style.themeId,dark);
  const variant=accents.find(a=>a.id===style.accent);
  if(!variant)return palette;
  const [primary,primarySoft,onPrimary]=dark?variant.night:variant.day;
  return {...palette,primary,primarySoft,onPrimary};
}

