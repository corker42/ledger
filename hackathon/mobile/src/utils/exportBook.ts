import type { TxView } from '../db/types';
import { toCsv } from './csv';

const headings = ['日期','时间','类型','金额(元)','一级分类','二级分类','三级分类','分类','账户','转入账户','账本','备注','地点','标签','状态'];
function line(t: TxView): string[] {
  let tags = '';
  try { tags = JSON.parse(t.tags || '[]').join(' '); } catch { tags = t.tags; }
  if (!Number.isSafeInteger(t.amount) || t.amount < 0) throw Error('有账单的金额无效，请先核对。');
  const digits = t.amount.toString().padStart(3,'0');
  const third = t.parent_category_id != null && t.root_category_id !== t.parent_category_id;
  return [t.date,t.time ?? '', t.type==='expense'?'支出':t.type==='income'?'收入':'转账',
    digits.slice(0,-2) + '.' + digits.slice(-2), t.root_category_name ?? '',
    t.parent_category_id==null ? '' : (third ? t.parent_category_name : t.category_name) ?? '',
    third ? t.category_name ?? '' : '', t.category_name ?? '', t.account_name ?? '',
    t.to_account_name ?? '', t.ledger_name ?? '', t.note, t.place ?? '', tags,
    t.status === 'pending' ? '待确认' : '已入账'];
}

export function csvBook(rows: TxView[]) {
  // Excel 可能把带空白前缀的外部备注也识别为公式。
  const literal = (s: string) => /^[\s\x00-\x1f\u200b-\u200f]*[=+@＝＋－＠-]/.test(s) ? "'" + s : s;
  return toCsv(headings, rows.map(t=>line(t).map(literal)));
}

const crcTable = Array.from({length:256},(_,i)=>{
  for(let n=0;n<8;n++) i=(i>>>1)^((i & 1)?0xedb88320:0);
  return i;
});

// 输出不压缩的 ZIP。仅封装下面固定的工作簿结构，文件名不接受外部输入。
function workbookZip(files: Record<string,string>) {
  const utf = new TextEncoder();
  const entries = Object.entries(files).map(([key,content]) => ({name:utf.encode(key), data:utf.encode(content)}));
  const total = entries.reduce((sum,file)=>sum+76+2*file.name.length+file.data.length,22);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let p = 0;
  const u16 = (v:number) => {view.setUint16(p,v,true);p+=2;};
  const u32 = (v:number) => {view.setUint32(p,v,true);p+=4;};
  const bytes = (data:Uint8Array) => {out.set(data,p);p+=data.length;};
  const records = entries.map(({name,data}) => {
    const offset = p;
    let crc = -1;
    for (let i=0;i<data.length;i++) crc=(crc>>>8)^crcTable[(crc^data[i])&255];
    const metadata = () => {
      u16(20); u16(0); u16(0); u16(0); u16(33); u32(~crc);
      u32(data.length); u32(data.length); u16(name.length); u16(0);
    };
    u32(0x04034b50); metadata(); bytes(name); bytes(data);
    return () => {
      u32(0x02014b50); u16(20); metadata(); u16(0); u16(0); u16(0); u32(0); u32(offset); bytes(name);
    };
  });
  const directory = p;
  records.forEach(add=>add());
  const length = p-directory;
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(length); u32(directory); u16(0);
  return out;
}

function xml(text:string) {
  if (text.length > 32767) throw Error('备注超过 Excel 单元格上限，请选 CSV。');
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

export function xlsxBook(rows:TxView[]) {
  const base='http://schemas.openxmlformats.org';
  const main=base+'/spreadsheetml/2006/main';
  const rel=base+'/officeDocument/2006/relationships';
  const refs=(type:string,path:string)=>`<Relationships xmlns="${base}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${path}"/></Relationships>`;
  const render=(values:string[],n:number)=>`<row r="${n}">`+values.map((value,index)=>{
    const pos=String.fromCharCode(65+index)+n;
    if(n>1 && index===3) return `<c r="${pos}"><v>${value}</v></c>`;
    return `<c r="${pos}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  }).join('')+'</row>';
  const columns = [15,11,10,16,15,15,15,15,18,18,18,36,28,24,13]
    .map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('');
  const data=rows.map((t,i)=>render(line(t),i+2)).join('');
  return workbookZip({
    '[Content_Types].xml':`<Types xmlns="${base}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels':refs('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="台账流水" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':refs('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${render(headings,1)}${data}</sheetData><autoFilter ref="A1:O${rows.length+1}"/></worksheet>`,
  });
}
