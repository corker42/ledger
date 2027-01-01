import { parseDateTime, parseAmountCents } from './importer';

const paidLabel = /^(?:本次|本单|用户|买家|顾客|最终)?(?:实付款?(?:金额)?|实际(?:付款|支付)(?:金额)?|已付金额|支付金额|付款金额)[：:\s]*(.*)$/;
const paidEnglish = /^(?:total paid|amount paid|paid|payment amount|paid amount)\b[\s:：]*(.*)$/i;
const totalEnglish = /^(?:grand total|total)\b[\s:：]*(.*)$/i;
const totalLabel = /^(?:价税合计(?:[（(]小写[）)])?|合计金额|小写|合计|金额)[：:\s]*(.*)$/;
const merchantLabel = /^(?:收款方|商[户戶]全[称稱]|商家名[称稱]|交易[对對]方|收款商[户戶]|商[户戶]名[称稱]|[销銷]售方名[称稱]|商家)[：:\s]*(.*)$/;
const productLabel = /^商品[说說]明[：:\s]*(.*)$/;
const paymentTime = /^(支付|付款|交易)时间[：:\s]*/;
const fullDate = /\d{4}[-年/.]\d{1,2}[-月/.]\d{1,2}/;
const grossOrDiscount = /^订单金额|优惠|折扣|立减|满减|减免|抵扣|已省|立省|红包/;

function receiptCents(value: string, source: 'text' | 'image') {
  const match = /^(?:[-−]\s*)?(?:[¥￥$£€]|CNY|RMB|USD|EUR|GBP|人民币)?\s*([\d.,]+)\s*(?:元|美元|欧元|英镑|CNY|RMB|USD|EUR|GBP)?$/i.exec(value);
  if (!match) return null;
  let number = match[1];
  // 不能直接交给 CSV 的去逗号逻辑。18,50 是小数，单独的 1,234 有歧义。
  if (/^\d+,\d{2}$/.test(number)) number = number.replace(',', '.');
  else if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(number)) number = number.replace(/,/g, '');
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(number)) return null;
  // OCR 可能把 69.05 读成 6905。不要猜测小数点的位置。
  if (source === 'image' && !number.includes('.')) return null;
  return parseAmountCents(number) || null;
}

function fieldValue(match: RegExpMatchArray, next: string) {
  if (match[1]) return match[1].slice(0, 80);
  if (paidLabel.test(next) || paidEnglish.test(next) || totalEnglish.test(next) || totalLabel.test(next) || merchantLabel.test(next) ||
      productLabel.test(next) || paymentTime.test(next) || grossOrDiscount.test(next) ||
      /^(?:订单号|流水号|取餐|[¥￥$€£])|^[\d.,元]+$|^[^：:]{1,12}[：:]/.test(next)) return '';
  return next.slice(0, 80);
}

export function paymentDraft(raw: string, source: 'text' | 'image' = 'text') {
  const lines = raw.slice(0,4096)
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248))
    .replace(/[．。](?=\d)/g, '.').replace(/，(?=\d)/g, ',')
    // 只跨行拼回完整标签，保留各金额值之间的换行。
    .replace(/订\s*单\s*金\s*额/g, '订单金额')
    .replace(/实\s*付\s*金\s*额/g, '实付金额')
    .replace(/实\s+付/g, '实付')
    .replace(/优\s+惠/g, '优惠')
    .replace(/([实付际支金合价计订优已单])[ \t　]+(?=[付际支金额格计款单惠])/g, '$1')
    .split(/[\r\n]+/).map(s => s.trim()).filter(Boolean);
  // 保留 null 表示看到了标签但值无法确认，不能降级采用订单价。
  const paid = new Set<number | null>(), other = new Set<number | null>();
  let merchant = '', description = '';
  let when: ReturnType<typeof parseDateTime> = null;
  let timePriority = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], next = lines[i + 1] ?? '';
    const payment = line.match(paidLabel) ?? line.match(paidEnglish);
    const label = payment ?? line.match(totalLabel) ?? line.match(totalEnglish);
    if (label) {
      (payment ? paid : other).add(receiptCents(label[1] || next, source));
    } else if (/^(?:[-−]\s*)?(?:[¥￥$€£]|(?:CNY|USD|EUR|GBP|RMB)\s*\d)|^[-−]\s*\d+\.\d\d$/i.test(line)) {
      other.add(receiptCents(line, source));
    }
    const seller = line.match(merchantLabel), product = line.match(productLabel);
    if (seller && !merchant) merchant = fieldValue(seller, next);
    if (product && !description) description = fieldValue(product, next);
    const stamp = line.match(paymentTime);
    const dateText = stamp ? line.slice(stamp[0].length) || next : line;
    const priority = !stamp ? 1 : stamp[1] === '交易' ? 2 : 3;
    if (priority > timePriority && fullDate.test(dateText)) {
      const parsed = parseDateTime(dateText);
      if (parsed) { when = parsed; timePriority = priority; }
    }
  }
  const pool = paid.size ? paid : other;
  // 订单金额可能是优惠前原价。缺失实付时，即使只有一个订单价也不代填。
  const uncertain = !paid.size && lines.some(line => grossOrDiscount.test(line) || /^(?:discount|order total|coupon|saved)\b/i.test(line));
  const amount = !uncertain && pool.size === 1 ? [...pool][0] : null;
  return { amount, merchant:merchant || description, when };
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
