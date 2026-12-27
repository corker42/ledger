# 核验 release APK：bundle、权限、版本、关键字符串。
# 用法：python verify_apk.py <apk路径>
import sys, zipfile, pathlib

apk = pathlib.Path(sys.argv[1])
print(f"APK: {apk}  ({apk.stat().st_size:,} 字节)")

z = zipfile.ZipFile(apk)
names = z.namelist()

bundle_name = next((n for n in names if n.endswith("index.android.bundle")), None)
assert bundle_name, "缺少 index.android.bundle（debug 构建才会缺）"
bundle = z.read(bundle_name)
print(f"\n[1] JS bundle: {bundle_name}  {len(bundle):,} 字节")
magic = bundle[:4].hex()
print(f"    魔数 {magic}  {'✅ Hermes 字节码' if magic == 'c61fbc03' else '❌ 不是 Hermes'}")

# Hermes 字符串表里中文是 UTF-16LE
print("\n[2] 关键中文串（UTF-16LE 检索）")
for s in ["台账", "记一笔", "存钱罐", "预算", "待确认", "拍照", "相册", "附件", "青账", "石墨", "樱粉", "夜阑"]:
    hit = s.encode("utf-16-le") in bundle
    print(f"    {'✅' if hit else '❌'} {s}")

print("\n[3] 原生库")
for lib in ["libexpo-sqlite.so", "libhermesvm.so", "libreactnative.so"]:
    hits = [n for n in names if n.endswith(lib)]
    print(f"    {'✅' if hits else '❌'} {lib}  ({len(hits)} 个 ABI)")

print("\n[4] 权限（清单原文检索）")
manifest = z.read("AndroidManifest.xml")
# 二进制 AXML 里权限名是 UTF-16LE 字符串
for perm in [
    "android.permission.INTERNET",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.USE_BIOMETRIC",
    "android.permission.VIBRATE",
]:
    hit = perm.encode("utf-16-le") in manifest
    mark = "✅" if hit else "—"
    print(f"    {mark} {perm}")
