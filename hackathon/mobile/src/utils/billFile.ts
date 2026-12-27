// 只读用户选取的明细。仅展开 XLSX 第一张工作表和共享字符串，不解释宏、公式或外部链接。
import {parseBillCsv, parseBillRows, type ImportParseResult} from './importer';
import gbk from '../vendor/gbk.json';

const limit = 12*1024*1024;
const utf = (data:Uint8Array) => new TextDecoder('utf-8').decode(data);
export function billText(data:Uint8Array) {
  let s=utf(data);
  if (!s.includes('\uFFFD')) return s;
  const out:string[]=[];
  for(let i=0;i<data.length;i++) {
    const hi=data[i];
    if(hi<128) s=String.fromCharCode(hi);
    else {
      const lo=data[++i];
      if(hi<129||hi>254||lo===undefined||lo<64||lo>254) throw Error('账单编码不支持，请导出 UTF-8 或 GBK 文件');
      s=gbk[(hi-129)*191+lo-64];
      if(s==='\uFFFD') throw Error('无法正确识别文字，请转存为 UTF-8');
    }
    out.push(s);
  }
  return out.join('');
}
function crc32(data:Uint8Array) {
  let c=-1;
  for(const v of data){
    c^=v;
    for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xEDB88320:0);
  }
  return (c^-1)>>>0;
}
function sheets(buf:Uint8Array) {
  const view=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
  const u16=(i:number)=>view.getUint16(i,true),u32=(i:number)=>view.getUint32(i,true);
  let end=buf.length-22;
  while(end>=0 && end>buf.length-65558 && u32(end)!==0x06054b50) end--;
  if(end<0||u32(end)!==0x06054b50||u16(end+10)>1500)throw Error('无法读取工作簿，请先解压，再选择 XLSX 或 CSV');
  const files=new Map<string,string>();
  let remaining=limit;
  for(let n=u16(end+10),p=u32(end+16);n>0;n--){
    if(u32(p)!==0x02014b50)throw Error('工作簿目录已损坏');
    const filename=utf(buf.subarray(p+46,p+46+u16(p+28)));
    if(filename==='xl/sharedStrings.xml'||filename==='xl/worksheets/sheet1.xml'){
      if(u16(p+8)&1)throw Error('请先使用密码解密文件');
      const pos=u32(p+42),size=u32(p+24),method=u16(p+10);
      if(u32(pos)!==0x04034b50||size>remaining||files.has(filename))throw Error('工作簿太大或格式异常，请按月导入');
      remaining-=size;
      const at=pos+30+u16(pos+26)+u16(pos+28);
      let data=buf.subarray(at,at+u32(p+20));
      if(method===8) {
        const {Inflate}=require('../vendor/inflate');
        const reader=new Inflate({raw:true,chunkSize:32768});
        const result=new Uint8Array(size);
        let i=0;
        reader.onData=(chunk:Uint8Array)=>{
          if(chunk.length>size-i)throw Error('文件解压长度异常');
          result.set(chunk,i); i+=chunk.length;
        };
        if(!reader.push(data,true)||i!==size) throw Error('工作簿不完整');
        data=result;
      } else if(method!==0) throw Error('不支持此压缩方式，请转为 CSV');
      if(data.length!==size||crc32(data)!==u32(p+16)) throw Error('工作簿校验失败');
      files.set(filename,utf(data));
    }
    p+=46+u16(p+28)+u16(p+30)+u16(p+32);
  }
  return files;
}
const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
const xmlText=(s:string)=>s.replace(/&(amp|lt|gt|quot|apos|#x[\da-fA-F]+|#\d+);/g,(_,k:string)=>entities[k]??String.fromCodePoint(k.startsWith('#x')?parseInt(k.slice(2),16):Number(k.slice(1))));
const runs=(s:string)=>Array.from(s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g),m=>xmlText(m[1])).join('');
function excelDate(d:number){
  return new Date(Math.round((d-25569)*86400)*1000).toISOString().slice(0,19).replace('T',' ');
}
export function parseBillFile(buf:Uint8Array):ImportParseResult {
  if(buf.length>limit)throw Error('文件超过 12 MB，请按月导出');
  if(buf[0]===0xd0&&buf[1]===0xcf)throw Error('请将旧版 Excel 或加密文件另存为 XLSX 或 CSV');
  if(buf[0]!==80||buf[1]!==75) return parseBillCsv(billText(buf));
  const files=sheets(buf);
  const sheet=files.get('xl/worksheets/sheet1.xml');
  if(!sheet)throw Error('请先解压账单压缩包，再选择其中的 XLSX 或 CSV');
  const strings=Array.from((files.get('xl/sharedStrings.xml')??'').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g),s=>runs(s[1]));
  const rows:string[][]=[];
  let dateCol=-1;
  for(const row of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
    const cells:string[]=[];
    for(const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      const addr=/\br="([A-Z]+)\d+"/.exec(cell[1])?.[1];
      const col=addr?Array.from(addr).reduce((n,a)=>26*n+a.charCodeAt(0)-64,0)-1:cells.length;
      if(col<0||col>100)continue;
      while(cells.length<=col)cells.push('');
      const type=/\bt="(\w+)"/.exec(cell[1])?.[1];
      const body=cell[2]??'';
      const value=/<v>([^<]*)<\/v>/.exec(body)?.[1]??'';
      let s=type==='s'&&value!==''?strings[Number(value)]??'':type==='inlineStr'?runs(body):xmlText(value);
      if(/^(交易时间|日期|date)$/i.test(s.trim())) dateCol=col;
      else if(col===dateCol && Number(s)>20000 && Number(s)<90000) s=excelDate(Number(s));
      cells[col]=s;
    }
    if(cells.length)rows.push(cells);
    if(rows.length>50000)throw Error('明细过多，请按月导入');
  }
  return parseBillRows(rows);
}