import { WORLDS } from './tokens';

// Scenery is drawn below the live balance, month, mascot and controls.
export function scenery(index: number) {
  const w = WORLDS[index];
  if (w.id === 'christmas') return null; // 雪夜使用单独的插画和飘雪图层。
  const repeat = (n: number, fn: (i: number) => string) => Array.from({length:n}, (_,i) => fn(i)).join('');
  const spark = (x:number,y:number,r:number,color:string) =>
    '<path transform="translate('+x+' '+y+') scale('+r+')" d="M0 -1 Q.09 -.1 1 0 Q.09 .1 0 1 Q-.09 .1 -1 0 Q-.09 -.1 0 -1" fill="'+color+'"/>';
  const vinyl = () => '<g fill="none" stroke="'+w.start+'">'+repeat(31,i =>
    '<circle cx="341" cy="162" r="'+(52+i*3.5)+'" stroke-width="'+(i%6===0?1.2:0.6)+'" opacity="'+(i%6===0?.15:.07)+'"/>')+
    '<path d="M216 154 A125 125 0 0 1 327 38" opacity=".46"/><path d="M360 65 A100 100 0 0 1 435 130" opacity=".4"/></g>'+
    spark(228,110,6,w.start)+spark(372,93,4,w.end);
  const moon = () => '<path d="M293 47a27 27 0 1 0 28 34a29 29 0 0 1 -28 -34" fill="#FFF8CF"/>'+
    repeat(13,i=>spark(203+i*53%187,45+i*81%162,2+i%5,i%3?'#FFFFFF':'#F9AB52'))+
    '<path d="M0 221Q35 194 56 221Q94 188 122 225Q153 206 181 228Q219 174 253 202Q270 170 309 188 Q337 133 366 165Q389 131 400 142V320H0Z" fill="#FFFFFF" opacity=".54"/>';
  const city = () => '<g stroke="#57DBC2" stroke-width=".45" opacity=".2">'+repeat(19,i=>'<path d="M'+(i*23)+' 0v230 M0 '+(i*17)+'h396"/>')+
    '</g>'+repeat(20,i=>{
      const h=18+(i*33%69)+(i>10?22:0),x=21*i;
      return '<g opacity=".58"><rect x="'+x+'" y="'+(240-h)+'" width="20" height="'+h+'" fill="#124D58"/>'+
         repeat(Math.floor(h/12),j=>'<rect x="'+(x+4+j%2*9)+'" y="'+(244-h+10*j)+'" width="4" height="4" fill="'+(i%3?'#62EAC4':'#D2FD53')+'"/>')+'</g>';
    })+'<path d="M224 82h4v-4h5v4h4v4h-4v4h-5v-4h-4z M366 134h5v-5h5v5h5v5h-5v5h-5v-5h-5z" fill="#D1F963"/>';
  const shop = () => repeat(13,i=>'<path d="M'+(i*31)+' -1v14a15.5 11 0 0 0 31 0V-1Z" fill="'+(i%2?'#FFF9E5':'#FFB746')+'"/>')+
    '<g stroke="#D98224" opacity=".15">'+repeat(24,i=>'<path d="M'+i*18+' 177v95 M0 '+(184+i*12)+'h396" stroke-width="5"/>')+'</g>'+
    spark(225,98,9,'#FEA823')+spark(373,127,7,'#FFFDF0');
  return '<svg width="396" height="304" viewBox="0 0 396 304" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'+
    '<defs><linearGradient id="fade" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="'+w.sky+'" offset="0"/><stop stop-color="'+w.bg+'" offset="1"/></linearGradient>'+
    '<radialGradient id="glow" cx="82%" cy="46%" r="55%"><stop offset="0" stop-color="'+w.shine+'" stop-opacity=".87"/><stop offset="1" stop-color="'+w.shine+'" stop-opacity="0"/></radialGradient>'+
    '<linearGradient id="floor" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0" stop-color="'+w.bg+'" stop-opacity="0"/><stop offset="1" stop-color="'+w.bg+'"/></linearGradient></defs>'+
    '<rect width="396" height="304" fill="url(#fade)"/><rect width="396" height="304" fill="url(#glow)"/>'+
    [vinyl,moon,city,shop][index]()+'<rect y="161" width="396" height="143" fill="url(#floor)"/></svg>';
}
