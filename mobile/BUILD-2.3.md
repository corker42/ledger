# 台账 2.6.0 维护与构建

`mobile/` 是唯一主工程。应用名「台账·另一天」，版本号 2.6.0，Android versionCode 26，包名 `com.taizhang.dayprint`，最低 API 24。沿用 2.5.0 的离线语音模块和签名方式。没有新增原生依赖或数据库迁移。

## 2.6.0 的数据边界和公开分发

首次启动创建默认分类、零余额账户和空账本。没有流水、预算或演示入口。覆盖安装不清理用户原有记录。安卓端只从当前账本读取数据。行程示例、虚构物件和两天盲选示例由独立网页注入。

在改动前运行 `npm run privacy`。新依赖和新资源要在引入时核实来源、许可与署名。打包使用无个人标识的临时目录、用户缓存和 Gradle 目录，避免编译器把用户路径写入原生库。核验每个安装包的身份、签名、对齐、内容、首次离线使用和覆盖升级。只在网页演示和测试中使用虚构记录，`npm run preview:day` 的 HTML 对应 `docs/try.html`，不可添加到 Release。

公开分发目录为 `发布/2.6.0/GitHub/`。其中仅允许 `taizhang-2.6.0-universal.apk`、`LICENSE`、`THIRD_PARTY_NOTICES.txt` 和 `SHA256SUMS.txt`。清单列出前三项。使用 `npm run privacy -- staged` 核对实际暂存区，在干净提交上用 `npm run privacy -- release` 读取 APK 和分发目录。按 `AGENTS.md` 人工复查所有公开内容。可在仓库根目录使用 `git -c core.hooksPath=mobile/scripts/public-hooks commit` 和 `git -c core.hooksPath=mobile/scripts/public-hooks push` 启用本次提交和推送检查，无需修改全局 Git 设置。

## 开始设计时检查主题

先在 `src/theme/tokens.ts` 核对可选主题，在 `src/theme/motion.ts` 核对节奏、方向与轨迹。使用 `ThemeGesture` 绘制短促反馈，`ThemeSurface` 绘制静态纹理和轮廓。金额变化复用 `MotionAmount`，预算与存钱罐复用 `LightTube`。按实际主题 ID 取值，宠物和强调色独立生效。

先跑 `node scripts/verify_motion.cjs` 和类型检查，再用相同示例逐个切换主题。比较按压、入账、数字、进度和静止后的样子。检查减少动效、隐藏金额和快速切换。自动检查能发现漏配、重复轨迹和非法参数，风格是否贴合需要目视判断。

## 本地验证

从仓库的 mobile 目录运行 `npm ci`、`npm run verify` 和 `npm run preview:day`。离线演示会写入根目录下的 `发布/2.6.0/体验/另一天.html`，默认展示三个月的合成预算，可切回「另一天」。网页和 iOS 使用无声分支。

本次使用通用包。从 2.5.0 覆盖安装时，先记录合成账单和预算，升级后核对已用、剩余与已选主题。测试动效重播与静止状态。下方构建命令中可跳过分架构构建及复制手机版的步骤，直接执行通用包构建。

推荐使用 Node 24.3 以上的 24.x 版本。本次机器使用 Node 25.2.1，安装时 Metro 等包给出了版本范围警告。Android 打包使用同一工作树的临时短路径副本，不在主工程运行 prebuild，不保留该副本供下次开发。

## 需要保留的行为

- 在「问账」朗读金额及比较。只查询当前账本，空账本无示例入口。朗读不接收原始问句、备注、地址或商户名。
- 在「另一天」的行程、纪念票根、下次票页，点调色盘旁边的喇叭朗读。切到盲选、打开主题选择器、查看原单或切换来源时停止。隐藏金额时不提供播报。主题与宠物继续使用应用的全局选择。
- 「我的 → 离线朗读」提供苏晴、林溪与陆川。点试听只播放一句不含金额的短语，点音色名才会保存。音色保存在本机 AsyncStorage 的 `ledger.mili.voice.v1` 键。所有语音由用户点按触发。
- 动画取样只对异常值做局部回退，避免某些 ARM 转译环境生成超长呼吸动画。该检查不改全局随机函数。

## 代码与模型

`src/speech/narration.ts` 从整数分生成中英文短句。人民币、美元、欧元、英镑分别处理主币与辅币。实际账本使用显示币种。金额不从格式化标签反解析。金额表述改变后执行 `npm run verify:speech`。

`src/speech/encode.ts` 通过随包的 `lexicon.json` 生成发音序列，结合数词变调。词表只覆盖摘要模板和数字，无法朗读任意输入。遇到未知词会停止并提示，避免略过金额。增加新文案需同时更新 `native/mili/make-lexicon.mjs` 中的词条和测试。前端在点按时才装载该词表。

`modules/ledger-speech` 是本地 Expo 模块。按需在单个后台工作线程上载入共享底座和所选音色。一个片段播放时最多预生成下一句。通过 Android AudioTrack 播放 24 kHz 单声道 PCM16。音频只保留在内存中。切换页面、锁屏、退到后台、耳机断开或失去音频焦点会取消播报。Android 10 及以上为本播放器关闭系统播放捕获。媒体音量为零时显示提示，不改设备音量。

[作者发布说明](https://github.com/kevinzhow/mili-tts/releases/tag/v0.3.0)和[双语底座及三种音色](https://huggingface.co/kevinzhow/mili-tts/tree/v0.3.1/mili-tts-zh-en)采用 Apache 2.0。APK 内保留上游许可证和 NOTICE，目录为 `assets/mili/`。陆川使用作者演示站提供的适配文件。所有运行时文件均随源码附带。无须在用户设备下载模型或配置密钥。

推理代码取自 [chibi_tts_flutter 的两个 Rust 运行库](https://github.com/kevinzhow/chibi_tts_flutter/tree/f0da3a1bb62d09ccec84401378bc63c64692b373/rust/crates)。保留原始文件于 `native/mili/vendor/chibi`。台账只链接 core 和 tts，使用本项目的 `render.rs` 和 `bridge.c`，不引入 Flutter、WebView、通用中文分词器或额外语音服务。原生库采用 16 KB ELF 段对齐。语音模块仅携带必要的代码、定制读音表、一个模型底座和三份音色适配文件。

## 重建与检查

构建 Android 使用 Node 25.2.1、JDK 17、Gradle 9.4.1、Android SDK 37、NDK 27.1.12297006、Expo SDK 58。下列命令在全新的短英文路径执行，例如 `C:\tz23build\m`。从压缩包解压后先按锁文件安装依赖。若使用本机已有完全匹配的依赖，可直接复用。父目录的 cx 留给当前版本的 CMake，避免与其他构建共用。

```powershell
npm.cmd ci
npm.cmd run verify
$env:ANDROID_HOME='C:\Android\Sdk'
$env:ANDROID_SDK_ROOT=$env:ANDROID_HOME
$env:EXPO_OFFLINE='1'
$env:EXPO_NO_TELEMETRY='1'
$env:NODE_ENV='production'
$env:CI='1'
node .\node_modules\expo\bin\cli prebuild --no-install -p android
node .\scripts\prepare_dayprint_android.cjs
node .\scripts\prepare_speech_android.cjs
$buildArgs=@('--offline','--no-daemon','--max-workers=3','-p','android',':app:assembleRelease',
  '-PreactNativeArchitectures=arm64-v8a,x86_64','-Pexpo.useLegacyPackaging=true',
  '-Dorg.gradle.jvmargs=-Xmx3744m -XX:MaxMetaspaceSize=896m -XX:ActiveProcessorCount=4',
  '-Pkotlin.compiler.execution.strategy=in-process','-x','lintVitalRelease','--console=plain')
$apkDir='android\app\build\outputs\apk\release'
.\android\gradlew.bat @buildArgs '-PledgerPhone=true'
if ($LASTEXITCODE -ne 0) { throw 'ARM64 build failed' }
Copy-Item -LiteralPath "$apkDir\app-arm64-v8a-release.apk" -Destination '..\phone-arm64.apk'
.\android\gradlew.bat @buildArgs
if ($LASTEXITCODE -ne 0) { throw 'Dual ABI build failed' }
Copy-Item -LiteralPath "$apkDir\app-release.apk" -Destination '..\universal.apk'
```

示例按已缓存的 Gradle 依赖编写。首次常规联网构建时去掉 `--offline`，并按环境设置 SDK 与 JDK。如果要使用已完整备好的本地 Maven 镜像，可将它的英文绝对路径作为 `prepare_dayprint_android.cjs` 的首个参数。两个准备脚本只运行一次。第一轮按架构拆分，先将 ARM64 包复制到输出目录之外。第二轮关闭拆分，通过 React Native 的架构选项限定通用包只含 ARM64 和 x86_64，避免引入不完整的 32 位库。用 `apksigner verify --verbose --print-certs` 核对签名，用 `zipalign -c -P 16 4` 和 `aapt dump badging` 检查对齐与架构。计划覆盖升级时请保留原包名和签名。

原生库由 Expo 的 `expo.useLegacyPackaging` 压缩。安装时 Android 解压当前架构的库，实际存储开销大于下载大小。通用包支持 ARM64、x86_64 两种架构。单架构包在 x86 模拟器上测试时依赖系统自带的 ARM64 转译层。参见 [Android 的原生库打包说明](https://developer.android.com/guide/practices/page-sizes)。

## 只在修改引擎时重编

源码已包含两个架构的 `libledger_mili.so`。修改 Rust 或 C 时，用 Rust 1.101.0 和两个 Android 目标标准库在 Windows 执行下面的命令。脚本用 rustc 和 NDK clang 直接构建，无需 Cargo 下载依赖。

```powershell
.\native\mili\build.ps1 -Work C:\tz23build\voice -Rustc rustc
```

现有词表无需重新生成。若要更换播报词，可准备[作者演示站的版本化文件](https://kevinzhow.github.io/mili-tts/files.json)，按生成脚本所列名称放在本地目录，执行 `node native/mili/make-lexicon.mjs <本地目录>`。生成器使用构建机上的单次 WebAssembly 读音分析，校验文件名中的内容散列和模型符号表。演示站会滚动更新，后续新版本可能需同步修改散列及符号匹配检查。任何时候都只用公开模板和合成测试记录。


## 发版核对

在隔离的断网模拟器中分别验证全新安装和从 2.5.0 覆盖安装。核对时间戳、旧账、主题和已有音色，切换页面、隐藏金额、熄屏时检查系统语音轨道。只发布通过核验的通用包。版本升级同时修改 app.json、package.json、锁文件、设置页及预览显示的版本号。APK 不含签名私钥。试用签名不得用于正式商店发行。
