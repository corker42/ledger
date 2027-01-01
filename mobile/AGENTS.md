# Single mobile project

Maintain only this mobile/ directory on main. Ship versions using tags and release files. Never create another editable version directory. Keep com.taizhang.dayprint and increase Android versionCode on release. Run npm run verify before shipping. See BUILD-2.3.md.

This is an Expo / React Native **local-first** bookkeeping app (台账). Data lives in on-device SQLite; there is no backend, no account, no network dependency.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json` (currently SDK 58).
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions.

The fastest authoritative check is often the installed typings: `node_modules/<pkg>/build/*.d.ts`.

## Commands

```bash
npx expo install <package>   # ALWAYS use instead of npm/yarn add — resolves SDK-compatible versions
npx expo start               # dev server
npx expo prebuild -p android # generate android/ (must run from an ASCII path, see below)
npm run verify               # typecheck + SQL checks + pure-logic checks — run before declaring done
```

## Navigation

**React Navigation**, not Expo Router. Routes are declared in `src/navigation/AppNavigator.tsx`
(bottom tabs + a native stack). Screens live in `src/pages/`. Route param types live in
`src/navigation/types.ts` — update them when adding a screen.

## Architecture

```
src/db/          schema.ts (versioned migrations), seed.ts, index.ts (open/migrate/serialize), types.ts
src/repo/        one module per aggregate; all SQL lives here, nothing above touches SQLite directly
src/utils/       pure helpers — format, csv, importer, recurrence (all unit-testable in plain Node)
src/store/       AppContext: db-ready, theme, active ledger, month, global refresh `version`
src/hooks/       useQuery — re-runs when deps or the global `version` change
src/components/  ui.tsx (primitives), charts.tsx (hand-rolled SVG), AddTransactionSheet, Calendar, TxRow
src/pages/       screens
```

Conventions that must not be broken:

- **Money is an integer number of cents.** Never store or compute floats for money. Use `yuanToCents` / `formatMoney`.
- **Balances are computed, never stored.** `accounts.initial_balance` + the `done` transactions. `pending` transactions are deliberately excluded from balances and shown separately.
- **Colors come from `usePalette()`** — never hardcode hex in components, so light/dark both work.
- **`user_version` drives migrations.** Append a new entry to `MIGRATIONS` in `src/db/schema.ts`; never edit an existing one.
- After any write, call `refresh()` from `useApp()` so every `useQuery` re-reads.

## 主题适配前置

- 开始设计每个新界面或更改现有交互之前，先看 `src/theme/tokens.ts` 的完整 THEMES 与 `src/theme/motion.ts`。先确定各主题下的形态、运动和反馈。金额计算、提示语义与可访问性在主题之间保持一致。无需用户重复提醒。
- 按实际 themeId 选动效。纯色主题也有独立设计，不能按 worldIndex 套用别的场景。宠物、强调色可以独立切换。优先复用现有主题组件、节奏和曲线，保持无障碍减少动效、隐藏金额和后台静止可用。
- 新增主题时同步补齐动效配置、图形轨迹、光柱表面和预览。先跑 `node scripts/verify_motion.cjs` 和类型检查，再到「主题与宠物」与离线预览里检查切换、重播和静态画面。自动检查验证覆盖和边界，还需要目视核对设计。

## Android builds on Windows

Use a temporary short ASCII path for Expo prebuild and CMake. Keep generated projects and dependency caches out of source control. Do not upload account data, credentials, signing keys, test device logs or backup files.

## 公开发布前置检查

1. 在 mobile/ 中从开发起点运行 `npm run privacy`。逐项检查真实与演示数据的边界。界面素材只使用经过审核的演示画面，不展示私人账本。检查第三方来源、商用和再分发范围、版本、版权、许可原文、修改说明与署名，尤其是离线语音、三种音色、推理库、词典及字体。同步根目录 THIRD_PARTY_NOTICES.txt、README 和 Pages。
2. 提交前逐项核对 `git diff --cached --stat`、实际暂存内容、文件名、提交身份和说明，运行 `npm run privacy -- staged`。推送前检查所有新增提交和标签正文。可在仓库根目录用 `git -c core.hooksPath=mobile/scripts/public-hooks push ...` 启用本次推送检查。禁止推送中间提交删除前曾含隐私的历史，不把原始命中值放入报告。
3. 构建前隔离数据目录，在短英文路径构建，使用不包含个人目录的 Gradle 缓存。运行 `npm run verify` 和 `npm run preview:day`。独立网页与 docs/try.html 核对，只允许网页与测试依赖虚构数据源。安卓最终包逐个检查原生库、DEX、JS、模型、图片及元数据、清单和签名。首次离线安装检查零流水、零余额、无示例入口，模拟真实操作后核对升级保留。检查录屏、截图、二维码、说明、文件名、提交者、个人路径、邮箱、定位、设备信息、密钥、日志和每个附件，不能仅凭正则或自动检查认定安全。
4. 仅将核准 APK、LICENSE、THIRD_PARTY_NOTICES.txt 和 SHA256SUMS.txt 放入 发布/<版本>/GitHub/。确认版本、证书和 ABI 后，在干净提交上运行 `npm run privacy -- release`（Windows 系统 tar.exe 或 bsdtar）。非公开文件不要放入分发目录。审核通过才推送并发布。只上传核对过的清单文件，核验匿名下载、Pages 和 GitHub 返回的文件摘要。保留旧历史与源码标签，禁止上传旧示例 APK 或演示 HTML。
