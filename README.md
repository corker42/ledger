# 台账 · 另一天

一款本地优先的记账应用。问账、行程回顾、主题与伙伴、离线朗读都在同一个 Android 应用里。

**当前源码 2.5.0**　[移动端源码](mobile/) · [构建与验证](mobile/BUILD-2.3.md) · [已发布的 2.3.0](https://github.com/corker42/ledger/releases/tag/v2.3.0)

## 安装与升级

2.5.0 的安卓通用包同时支持 ARM64 手机与 x86_64 模拟器。安装包使用本地调试签名，仅供试用。

先在「我的 → 导入 / 导出 / 备份」中保留一份备份。2.1.1 主题版到 2.4.0 都使用 `com.taizhang.dayprint`，相同签名时可以直接更新，请勿先卸载。2.0 问账版的包名为 `com.taizhang.ledger`，其数据不会自动迁入。

## 试一试

- 从首页调色盘进入「主题与宠物」，点选主题后在顶部重播，再点保存。五款场景和六款纯色都有自己的动效。试试用薄荷街机和深海分别记一笔，再看预算。切换宠物和强调色保留主题的运动风格。

- 从首页进入预算。光柱表示已用比例，达到 80% 转为暖色，超过额度显示超支金额。点分类查看明细，在下方切换列表可同时比较多项金额。
- 在存钱罐存一笔，查看光柱上升和还差的金额。首页隐藏金额后，预算与存钱目标的光柱也会隐藏进度。

- 在问账中查看单笔、收支和比较结果，点「朗读」听金额摘要。
- 从首页进入「另一天」，点调色盘切换主题与伙伴。在「这一趟」、纪念票根或下次票里点喇叭朗读。试听和切换音色在「我的 → 离线朗读」中。
- 离线朗读按需合成固定摘要，不发送账单，不朗读商户、地点和备注。隐藏金额、切到后台或熄屏会中止播放。主动启用的模型、汇率、地图等独立功能可能需要联网。

## 开发

只维护 `main` 中的 `mobile/`。旧版保留为 Git 历史、标签和本地归档。项目不依赖旧竞赛工程。使用 Node.js 24.3 以上的 24.x 版本、npm、JDK 17 和 Android SDK，详见[构建说明](mobile/BUILD-2.3.md)。

```sh
cd mobile
npm ci
npm run verify
npm run preview:day
```

[在线仓库合并前的快照](https://github.com/corker42/ledger/tree/archive/pre-2.3)记录了当时上传的移动端和竞赛版。历史安装包、测试账本、设备配置和签名密钥不在源码中。

本项目包含 [mili-tts](https://github.com/kevinzhow/mili-tts) 模型和 [chibi_tts_flutter](https://github.com/kevinzhow/chibi_tts_flutter) 中的推理代码。随附的许可证和声明见 [模型资源](mobile/modules/ledger-speech/android/src/main/assets/mili/) 及 [原生运行库](mobile/native/mili/vendor/chibi/)。
