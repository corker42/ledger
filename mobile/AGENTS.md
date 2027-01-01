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
