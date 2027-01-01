import React from 'react';
import { StyleSheet } from 'react-native';

// Browser equivalents for the two static layers of the native header.
export function SvgXml({xml}){
  return <img alt="" draggable={false} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)}
    style={{width:'100%',height:'100%',display:'block'}}/>;
}
export function LinearGradient({colors,locations,start={x:0,y:0},end={x:0,y:1},style}){
  const angle=Math.atan2(end.y-start.y,end.x-start.x)*180/Math.PI+90;
  const stops=colors.map((color,i)=>{
    const fraction=locations?.[i]??i/(colors.length-1);
    return color+' '+(fraction*(angle===90?end.x:1)*100)+'%';
  });
  return <div aria-hidden="true" style={{...StyleSheet.flatten(style),pointerEvents:'none',
    background:'linear-gradient('+angle+'deg,'+stops.join(',')+')'}}/>;
}
