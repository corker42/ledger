# 台账 · 另一天

**一款不用注册的 Android 本地记账应用。** 记下收支、看预算、听金额，也能把几笔账拼成一张周末的票根。

[独立网页演示](https://corker42.github.io/ledger/try.html)　·　[下载 Android 2.6.0](https://github.com/corker42/ledger/releases/download/v2.6.0/taizhang-2.6.0-universal.apk)　·　[下载与校验](#下载)　·　[第三方致谢](#第三方致谢)

[![台账的周六票根。老电影院、四人火锅、桂花拿铁。点开介绍页，试试把打车换成地铁。](docs/art/cover.png)](https://corker42.github.io/ledger/)

## 有些周六，值得再过一次

下午四点一刻，坐地铁去老城看重映。电影散场去吃火锅，你先垫了 168 元，朋友转回 126 元。路上买了杯桂花拿铁，退回来 5 元。晚上十点二十，打车回家。

五笔支出，付了 **260.50 元**，收回 **131 元**。这一天，你花了 **129.50 元**。

下次还看那场电影，回家改坐地铁呢？在[介绍页](https://corker42.github.io/ledger/)点一下「地铁」，看看差多少。也可以打开[示例账本](https://corker42.github.io/ledger/try.html)，切到「另一天」，把纸雕展和火锅拼成新的周末。试算不会改动原账。

<p align="center">
  <img src="docs/art/weekend.png" alt="黄油小铺 · 隐藏金额后盲选两个周末" width="31%">
  <img src="docs/art/journey.png" alt="月光邮局 · 核对这一趟的 AA 和退款" width="31%">
  <img src="docs/art/budget.png" alt="薄荷街机 · 查看五类预算的使用比例" width="31%">
</p>

*画面来自网页版的合成账本。五个场景、六款纯色都可以试，刷新后示例重置。*

## 日常怎么用

- **记一笔**　日常收支、转账和待确认款项分开记。垫付、报销和退款能回到原单核对。
- **看预算**　光柱表示已经用掉的比例，到八成会变暖色。存钱罐显示离目标还差多少。隐藏金额也会遮住进度。
- **问账**　试试「这个月餐饮花了多少？」在安卓端点小喇叭，听苏晴、林溪或陆川读出摘要。离线朗读会跳过商户、地点和备注。
- **看一件东西值不值**　给相机记下使用过的日子，看看平均每次花了多少，离自己的单次目标还有多远。

## 下载

**[下载 2.6.0 安卓通用包](https://github.com/corker42/ledger/releases/download/v2.6.0/taizhang-2.6.0-universal.apk)** · [SHA-256](https://github.com/corker42/ledger/releases/download/v2.6.0/SHA256SUMS.txt) · [版本说明](https://github.com/corker42/ledger/releases/tag/v2.6.0)

新装没有流水、预算或预填余额。保留常用分类和零余额账户。问账、行程和物件记录只使用当前账本。已有用户升级会保留原有数据。

> **仅供试用。** 支持 Android 7.0 及以上的 ARM64 手机与 x86_64 模拟器。APK 沿用 Expo 通用调试签名，请核对校验值，避免录入敏感账单。

[网页演示](https://corker42.github.io/ledger/try.html)单独运行，使用虚构记录，刷新后重置。示例不随安卓包发布。含示例的历史安装包已下架，仍可[查阅变更和标签](https://github.com/corker42/ledger/releases)。

<details>
<summary>更新前的备份、兼容性和验证范围</summary>

在「我的 → 导入 / 导出 / 备份」导出备份，再打开更高版本的安装包选择更新。2.1.1 主题版至 2.6.0 的包名为 `com.taizhang.dayprint`，签名一致时可覆盖更新。遇到签名冲突请先核对来源，保留原应用。2.0 问账版的包名不同，数据不会自动迁入。

发布前检查包名、版本、签名、SHA-256 和首次安装状态。覆盖更新的验证环境与适用范围见对应版本说明。

</details>

## 数据留在哪里

账单存在本机 SQLite，日常记账、预算与点按朗读可离线使用。隐藏金额、锁屏或切到后台会中止朗读。

选配的模型服务会收到问句、月份和视图。地图服务会收到确认发送的地点。查汇率、语音输入、地名解析和系统备份也可能联网。请勿把账单、原始截图、附件、备份或密钥贴到公开的 [Issues](https://github.com/corker42/ledger/issues)。

## 从源码开始

主工程在 [mobile/](mobile/)，使用 Expo、React Native 和 TypeScript。推荐 Node.js 24.3 以上的 24.x 版本与 npm。

```sh
git clone https://github.com/corker42/ledger.git
cd ledger/mobile
npm ci
npm run privacy
npm run verify
npm run preview:day
```

[构建 Android 与离线预览](mobile/BUILD-2.3.md) · [主题与动效](mobile/src/theme/) · [行程与票根](mobile/src/day/) · [朗读](mobile/src/speech/) · [开发约定](mobile/AGENTS.md)

欢迎用虚构数据复现问题。请写明应用版本、Android 版本、操作步骤和预期结果。改动主题时，请同时检查场景和纯色主题、减少动效、隐藏金额三种情况。

## 第三方致谢

**离线朗读借用了许多人的工作。** 感谢 Kevin Zhou 和贡献者的 [mili-tts](https://github.com/kevinzhow/mili-tts)。台账使用其中英文[语音模型和音色](https://huggingface.co/kevinzhow/mili-tts/tree/v0.3.1/mili-tts-zh-en)，包含苏晴、林溪和陆川。陆川的适配文件取自[作者演示站](https://kevinzhow.github.io/mili-tts/files.json)。

- 原生推理取自 [chibi_tts_flutter](https://github.com/kevinzhow/chibi_tts_flutter/tree/f0da3a1bb62d09ccec84401378bc63c64692b373/rust/crates) 的 core、tts 模块，上游包括 Sakasegawa 的 [chibi-runtime](https://github.com/simulacra-inc/chibi-runtime)。模型和运行库沿用 Apache-2.0。详见[语音资源与 NOTICE](mobile/modules/ledger-speech/android/src/main/assets/mili/) 和[运行库声明](mobile/native/mili/vendor/chibi/)。
- 英文发音资源涉及 Carnegie Mellon University 的 [CMUdict](https://github.com/cmusphinx/cmudict)（BSD-2-Clause）。中文资源涉及 jieba-rs、pinyin-data、phrase-pinyin-data 和 OpenCC。
- 感谢 Expo、React Native、React Navigation、React Native Web、SQLite、OpenUI、pako、Google ML Kit、Ionicons 及其他组件和图标作者。

台账自有代码采用 [MIT 许可](LICENSE)。[Expo 的原始 MIT 声明](mobile/LICENSE)单独保留。第三方代码、模型、字体与其他资源各自沿用原有许可，详见[第三方署名和许可](THIRD_PARTY_NOTICES.txt)。
