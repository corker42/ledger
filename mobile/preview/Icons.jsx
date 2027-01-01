import React from 'react';
import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
export function Ionicons({name,color,size=20}){
  const glyph=glyphs[name]??glyphs['ellipse-outline'];
  return <span className="ion" aria-hidden="true" style={{color,fontSize:size,width:size,height:size}}>
    {String.fromCodePoint(glyph)}
  </span>;
}
