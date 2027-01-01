// 独立的本地归档，逐块读写。恢复过程中不改写现有照片，校验完后才切换数据库。
import {File,FileMode,Paths} from 'expo-file-system';
import {attachmentUri,deleteAttachmentFiles} from './attachments';
import {todayStr} from './format';

const nameOk=/^[a-z0-9_-]{1,96}\.(?:png|jpe?g|webp|heic|pdf)$/i;
const magic=0x31425a54;
const u32=(v:number)=>{const a=new Uint8Array(4);new DataView(a.buffer).setUint32(0,v,true);return a;};
const block=256*1024;
const crcTable=Array.from({length:256},(_,c)=>{
  for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xEDB88320:0);return c;
});
function hash(data:Uint8Array,c=0){
  c=~c;
  for(let k=0;k<data.length;k++)c=crcTable[(c^data[k])&255]^(c>>>8);
  return (~c)>>>0;
}

type Stream=ReturnType<File['open']>;
async function copy(src:Stream,dest:Stream,len:number){
  let sum=0;
  while(len>0){
    const chunk=await src.readBytes(Math.min(block,len));
    if(!chunk.length)throw Error('备份文件不完整');
    await dest.writeBytes(chunk);
    len-=chunk.length;
    sum=hash(chunk,sum);
  }
  return sum;
}

export async function packBackup(bytes:Uint8Array,names:string[],currency='CNY') {
  if(bytes.length>128*1024*1024)throw Error('数据库超过单次归档上限，请先导出流水');
  const archive=new File(Paths.cache,'台账备份_'+currency+'_'+todayStr()+'.tzb');
  archive.create({overwrite:true});
  const out=archive.open();
  try{
    await out.writeBytes(u32(magic));
    await out.writeBytes(u32(bytes.length));
    await out.writeBytes(bytes);
    await out.writeBytes(u32(hash(bytes)));
    await out.writeBytes(u32(names.length));
    for(const key of names){
      if(!nameOk.test(key))throw Error('附件名称异常，请检查记录');
      const file=new File(attachmentUri(key));
      if(!file.exists||!file.size)throw Error('有附件丢失，请核对后重试。'+key);
      const len=file.size;
      if(len>256*1024*1024)throw Error('单个附件过大');
      const stream=file.open(FileMode.ReadOnly);
      try{
        await out.writeBytes(u32(key.length));
        await out.writeBytes(Uint8Array.from(key.split('').map(c=>c.charCodeAt(0))));
        await out.writeBytes(u32(len));
        await out.writeBytes(u32(await copy(stream,out,len)));
      }finally{stream.close();}
    }
  }finally{out.close();}
  return archive;
}

export async function unpackBackup(file:File,restore:(db:Uint8Array,names?:Map<string,string>)=>Promise<void>){
  const src=file.open(FileMode.ReadOnly);
  const rename=new Map<string,string>();
  const count=async()=>{
    const b=await src.readBytes(4);
    if(b.length!==4)throw Error('备份缺少数据');
    return new DataView(b.buffer,b.byteOffset,4).getUint32(0,true);
  };
  try {
    if(await count()!==magic){
      if(file.size>128*1024*1024)throw Error('不支持的备份格式');
      await restore(await file.bytes());return;
    }
    const len=await count();
    if(len>128*1024*1024||len>file.size)throw Error('数据库长度异常');
    const db=await src.readBytes(len);
    if(db.length!==len||hash(db)!==await count())throw Error('数据库校验失败');
    const n=await count();
    if(n>100000)throw Error('附件数量异常');
    for(let i=0;i<n;i++){
      const size=await count();
      if(size>104)throw Error('附件名称过长');
      const key=String.fromCharCode(...await src.readBytes(size));
      if(!nameOk.test(key)||rename.has(key))throw Error('附件清单异常');
      const length=await count();
      if(!length||length>256*1024*1024||length>file.size)throw Error('附件大小异常');
      const fresh=Date.now().toString(36)+'_'+i+'_'+Math.random().toString(36).slice(2,9)+key.slice(key.lastIndexOf('.'));
      const target=new File(attachmentUri(fresh));
      target.create({overwrite:false});
      rename.set(key,fresh);
      const out=target.open();
      try{
        const digest=await copy(src,out,length);
        if(digest!==await count())throw Error('附件校验失败');
      }finally{out.close();}
    }
    if(src.offset!==file.size)throw Error('备份长度异常');
    await restore(db,rename);
  }catch(e){
    deleteAttachmentFiles([...rename.values()]); throw e;
  }finally{src.close();}
}
