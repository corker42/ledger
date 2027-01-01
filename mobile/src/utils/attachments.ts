// 账单附件（照片）：拍照/相册选图 → 压缩 → 存沙盒 → 记文件名到 transactions.attachments
//
// 设计要点：
// - 数据库只存相对文件名（JSON 数组），真实文件在沙盒 attachments/ 目录。
//   这样导出/备份时可以把目录整包带走，不会有绝对路径失效的问题。
// - 写入前先压缩，避免一张 5MB 的原图把备份撑爆。
// - 删除交易时连带删文件，否则会攒一堆孤儿图片。
import * as Documents from 'expo-document-picker';
import { photoCoordinates } from './capture';
import { Directory, File, Paths, FileMode } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import {bookCurrency} from '../i18n';
const attachmentFolder = () => bookCurrency()==='CNY'?'attachments':'attachments-'+bookCurrency();

/** 沙盒里的附件目录（惰性创建） */
function dir(): Directory {
  const d = new Directory(Paths.document, attachmentFolder());
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

/** 随机文件名，避免同一毫秒撞名 */
function newName(ext = 'jpg'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}_${rand}.${ext}`;
}

export interface PickResult {
  ok: boolean;
  /** 取消或无权限时为 false，此时 message 说明原因 */
  message?: string;
  files: string[];
}

/**
 * 拍照或从相册选图。
 * @param source 'camera' 拍照 | 'library' 相册
 * @param max 最多选几张
 */
export async function pickImages(
  source: 'camera' | 'library' | 'pdf',
  max = 4,
): Promise<PickResult> {
  if(source==='pdf') {
    const picked=await Documents.getDocumentAsync({type:'application/pdf',copyToCacheDirectory:true});
    if(picked.canceled)return {ok:true,files:[]};
    const file=new File(picked.assets[0].uri);
    if(file.size>25*1024*1024)throw Error('PDF 超过 25 MB，请选择较小的文件');
    const reader=file.open(FileMode.ReadOnly);
    try {
      if(String.fromCharCode(...await reader.readBytes(5))!=='%PDF-') throw Error('无法识别此 PDF');
    }finally{reader.close();}
    const name=newName('pdf');
    file.copy(new File(dir(),name));
    return {ok:true,files:[name]};
  }
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!perm.granted) {
    return {
      ok: false,
      message: source === 'camera' ? '需要相机权限才能拍照' : '需要相册权限才能选图',
      files: [],
    };
  }

  const options: ImagePicker.ImagePickerOptions = {
    // 编辑器会按这个质量重新编码，等于顺手压缩
    quality: 0.7,
    mediaTypes: ['images'],
    exif: false,
  };

  const res =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: max > 1,
          selectionLimit: max,
        });

  if (res.canceled || !res.assets?.length) {
    return { ok: true, files: [] };
  }

  const out: string[] = [];
  for (const asset of res.assets.slice(0, max)) {
    const name = await persist(asset.uri);
    if (name) out.push(name);
  }
  return out.length ? {ok:true,files:out} : {ok:false,files:[],message:'无法保存图片，请检查存储空间'};
}

/** 把一个临时 URI 拷进沙盒，返回相对文件名；失败返回 null */
async function persist(uri: string): Promise<string | null> {
  try {
    const src = new File(uri);
    if (!src.exists) return null;
    const ext = (src.extension || '.jpg').replace('.', '').toLowerCase();
    const safeExt = /^(jpg|jpeg|png|webp|heic)$/.test(ext) ? ext : 'jpg';
    const name = newName(safeExt);
    const dst = new File(dir(), name);
    src.copy(dst);
    return dst.exists ? name : null;
  } catch {
    return null;
  }
}

/** 相对文件名 → 可直接给 <Image> 用的 URI */
export function attachmentUri(name: string): string {
  return new File(dir(), name).uri;
}

/** 解析 transactions.attachments 的 JSON，坏数据一律当空数组 */
export function parseAttachments(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]+\.(?:jpe?g|png|heic|webp|pdf)$/i.test(x));
  } catch {
    return [];
  }
}

/** 删除附件文件；文件已不存在不算错 */
export function deleteAttachmentFiles(names: string[]): void {
  for (const n of names) {
    try {
      const f = new File(dir(), n);
      if (f.exists) f.delete();
    } catch {
      // 删不掉就留着，总比崩掉好
    }
  }
}

/** 附件目录里所有文件（备份用） */
export function listAttachmentFiles(): string[] {
  try {
    return dir()
      .list()
      .filter((e): e is File => e instanceof File)
      .map((f) => f.name);
  } catch {
    return [];
  }
}

/** 附件目录的绝对路径（备份/恢复用） */
export function attachmentsDirPath(): string {
  return dir().uri;
}

export async function selectPhotoPlace() {
  const res=await Documents.getDocumentAsync({type:'image/jpeg',copyToCacheDirectory:true});
  if(res.canceled)return;
  const src=new File(res.assets[0].uri);
  const reader=src.open(FileMode.ReadOnly);
  try {
    const value=photoCoordinates(await reader.readBytes(Math.min(src.size,256*1024)));
    if(!value)throw Error('照片中没有可用的 GPS 信息，请手动填写地点');
    return value;
  } finally {
    reader.close();
  }
}
