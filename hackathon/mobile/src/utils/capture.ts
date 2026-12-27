import {parseDateTime,parseAmountCents} from './importer';

// 从用户主动粘贴的支付凭证文字生成草稿。金额有歧义时留空，不猜订单号。
export function paymentDraft(raw:string) {
  const lines=raw.slice(0,4096).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const positive=new Set<number>(),marked=new Set<number>();
  let merchant='',description='',when:ReturnType<typeof parseDateTime>=null;
  for(let i=0;i<lines.length;i++) {
    const line=lines[i], next=lines[i+1]??'';
    const labeled=line.match(/^(?:支付金额|实付(?:金额)?|价税合计(?:[（(]小写[）)])?|合计金额|实际付款|付款金额|订单金额|小写|合计|金额)[：:\s]*(.*)$/);
    const candidate=labeled?(labeled[1]||next):line;
    if(labeled||/^(?:[-−]\s*)?[¥￥]|^[-−]\s*\d+\.\d\d$/.test(candidate)){
      const m=/^(?:[-−]\s*)?[¥￥]?\s*([\d,]+(?:\.\d{1,2})?)\s*元?$/.exec(candidate);
      const cents=m?parseAmountCents(m[1]):null;
      if(cents && cents<1e10) (labeled?marked:positive).add(cents);
    }
    const seller=line.match(/^(?:收款方|商[户戶]全[称稱]|商家名[称稱]|交易[对對]方|收款商[户戶]|商[户戶]名[称稱]|[销銷]售方名[称稱]|商家)[：:\s]*(.*)$/);
    const product=line.match(/^商品[说說]明[：:\s]*(.*)$/);
    if(product&&!description)description=(product[1]||next).slice(0,80);
    if(seller&&!merchant)merchant=(seller[1]||next).slice(0,80);
    if(!when&&/\d{4}[-年/.]\d{1,2}[-月/.]\d{1,2}/.test(line))when=parseDateTime(line);
  }
  const pool=marked.size?marked:positive;
  return {amount:pool.size===1?[...pool][0]:null,merchant:merchant||description,when};
}

// 只读所选 JPEG 的 APP1 / EXIF GPS IFD。坐标按 WGS84 原样展示，不据此推测消费门店。
export function photoCoordinates(bytes:Uint8Array):string|null {
  try {
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(d.getUint16(0)!==0xffd8)return null;
    let t=0,limit=0;
    for(let p=2;p+10<bytes.length;){
      const kind=d.getUint16(p),len=d.getUint16(p+2);
      if(len<2||kind===0xffda)break;
      if(kind===0xffe1&&d.getUint32(p+4)===0x45786966){
        t=p+10;limit=Math.min(bytes.length,p+2+len);break;
      }
      p+=2+len;
    }
    if(!t)return null;
    const little=d.getUint16(t)===0x4949;
    const u16=(p:number)=>d.getUint16(p,little),u32=(p:number)=>d.getUint32(p,little);
    if(u16(t+2)!==42)return null;
    function field(dir:number,key:number,kind:number,n:number){
      if(dir<t+8||dir+2>limit)throw Error();
      const count=u16(dir);
      if(dir+2+count*12>limit)throw Error();
      for(let k=0;k<count;k++){
        const p=dir+2+12*k;
        if(u16(p)===key&&u16(p+2)===kind&&u32(p+4)===n)return p+8;
      }
      throw Error();
    }
    const gps=t+u32(field(t+u32(t+4),0x8825,4,1));
    function degrees(k:number,hemispheres:string){
      const i=hemispheres.indexOf(String.fromCharCode(d.getUint8(field(gps,k,2,2))));
      const p=t+u32(field(gps,k+1,5,3));
      if(i<0||p<t+8||p+24>limit)throw Error();
      const r=(x:number)=>u32(x)/u32(x+4);
      const parts=[r(p),r(p+8),r(p+16)];
      if(parts[1]>=60||parts[2]>=60)throw Error();
      return (i?-1:1)*(parts[0]+parts[1]/60+parts[2]/3600);
    }
    const lat=degrees(1,'NS'),lon=degrees(3,'EW');
    if(!(Math.abs(lat)<=90&&Math.abs(lon)<=180)||(!lat&&!lon))return null;
    return lat.toFixed(6)+', '+lon.toFixed(6);
  }catch{return null;}
}