# 飞书直连接入说明

## 当前状态

2026-10-23：飞书直连接入及 Android 11 模拟器原生联调已完成。记录和照片由 Android 原生网络模块直接传给飞书，离线队列继续保存在本机。已实际上传一条明确标注的测试记录和一张应用图标测试图片，并在飞书网页确认图片可以预览；未上传其他使用者的业务数据。

- 业务汇总表：`tbl1GhbbiNk5TQJJ`，名称“团队记录汇总（直连）”，共 18 个字段。旧“使用统计表”保留。
- 查看地址：https://xcnabbtshy49.feishu.cn/base/EJjybRWtNawQXgsOA6ccXXIYn4c?table=tbl1GhbbiNk5TQJJ
- 最终运行权限为 `base:field:read`、`base:record:create`、`base:record:retrieve`、`base:record:update`、`docs:document.media:upload`。建表后已收回 `base:table:create`、`base:table:read` 和不需要的 `base:record:read`。
- 正确的“表格助手”已被添加为这张多维表格的可编辑文档应用。该资源授权覆盖此多维表格，并非服务端逐行隔离。

- 当前测试包：`output/voice-photo-feishu-direct.apk`，版本 1.1.0（versionCode 2）。
- 原有录入、图片标注、模板分享、归档、Excel 导出继续本地运行。
- 未导入配置时不会向飞书上传，联网不会自行启用。
- 语音识别仍在设备离线运行，模型 ZIP 单独安装，不上传原始录音。
- 网页仅作本地预览，不提供密钥输入，也不使用浏览器存储保存 App Secret。
- 不保证 App 被杀死后后台同步；下次联网打开 App 时补传。

## 安全边界

直连是用户明确选择的内部试用方案，不等同于有可信服务端的身份隔离。

1. APK 不内置共享 App Secret。管理员用单独加密配置文件和独立口令进行配置，二者不要在同一个公开渠道分发。
2. 配置采用 PBKDF2-HMAC-SHA1（300,000 次迭代）派生 AES-256-GCM 密钥；SHA-1 只作为密码派生 PRF，兼容 Android 7。每份配置使用独立随机盐、IV 和随机口令。
3. 手机使用系统文件选择器和原生密码框导入。确认将上传现有和未来记录后，先检查字段及读取权限，再写入 Android Keystore 加密的私有文件。文件位于 no-backup 目录，不随系统备份恢复到其他设备。
4. WebView 只得到姓名、部门和绑定指纹；无法通过插件接口获取 App Secret 或飞书访问令牌。所有远程地址固定为 `https://open.feishu.cn`，禁止跳转到其他站点。
5. Keystore 保护的是静态存储，无法防止设备持有者通过 Root、调试或改包提取运行时凭证。共享凭证一旦泄露，可能访问其被授权的整个表格；设备标签不是可信的实名认证。仅适合可信的内部设备，不适合向不可信公众分发配置。
6. 每台安装生成独立设备编号，写入键为使用者编号 + 设备编号 + 本地记录编号，避免不同手机的本地编号碰撞。同一设备串行同步，查重后新增或更新；照片凭证按设备和记录签名校验。
7. 清除 App 数据或卸载会丢失本地记录、设备编号和 Keystore 绑定；重新导入旧备份可能被视为新设备，不能承诺跨设备去重或从飞书恢复。
8. 旧版本曾内置过共享密钥，正式上线前应由管理员在飞书轮换；新密钥只更新本机私密配置并重新生成加密导入包，不写入 Git、APK 或普通文档。

## 管理与安装

1. 对应应用为 `cli_a961d76503399bda`，名称“表格助手”。已完成授权，接口实测生效，开放平台显示“当前修改均已发布”。
2. 应用资源限定到指定多维表格。运行需要条件搜索、新增、更新记录，以及上传文档素材；配置校验需要读取字段。不需要联系人、通讯录或组织管理权限。
3. 查询及列出记录接口实测要求 `base:record:retrieve`，单条记录读取的 `base:record:read` 不能代替它。自动建表临时需要读取/创建数据表；当前已建表，不保留这些临时权限。
4. 本地配置在 `.sync-private/feishu-direct.json`（已被 Git 忽略），`tableId` 已填写。此文件内的密钥只供管理员使用，不能发给使用者。
5. 新环境确实需要建表时才运行 `node scripts/prepare-feishu-direct.mjs provision`，并按需临时申请建表权限。现有汇总表不需要重新创建。
6. 运行 `node scripts/prepare-feishu-direct.mjs check` 验证字段类型和查重权限。此检查不写入业务记录，也不能替代真实照片上传联调。
7. 为使用者生成配置，例如 `node scripts/prepare-feishu-direct.mjs package --id user001 --name 张三 --department 工艺部`。加密文件和口令文件都只在 `.sync-private` 下生成，终端不显示口令。
8. 在 Android App 的模板页展开“飞书同步”，选择“导入加密配置”，输入配置口令，确认身份和数据上传范围。
9. 本次已在独立 `FeishuUpload_API30` 模拟器以 `emulator-test` 身份验证原生上传。正式手机仍需从系统文件选择器导入配置，并在开启同步前确认现有记录的上传范围。

## 汇总与限制

所有模板共用固定统计列：人员、部门、模板、问题分类、状态、归档分类、时间等。原始字段保存在“字段明细”，模板保存在“模板快照”，照片放在附件列，字段与照片的对应关系保存在“图片位置”。不按自定义模块自动修改线上表结构。

- 手机一次处理一条记录，每张图片最大 3 MiB，超过限制明确报错，其他记录继续同步。
- 修改后重用已经上传的照片；若上传响应丢失，重试可能产生未引用素材，不承诺素材存储绝对去重。
- 删除是状态标记，不调用飞书硬删除接口；已删除记录仍占用行数，但从统计中排除。已归档不代表已整改。
- 不增加额外使用行为统计请求，优先把免费 API 额度留给业务记录和照片。
- 飞书免费行数、存储、API 额度与是否使用云函数无关；用完时本地仍可录入，云端同步显示错误，需等待额度恢复或管理员处理。
- 可在飞书创建按人员、模板、分类、日期分组的视图/仪表盘；本机也可运行 `node scripts/team-sync-summary.mjs --direct`，生成 `output/team-sync-summary.html` 和 JSON，不需要部署服务。
- 当前汇总为计数，不包含 AI 语义归类、自动周报或整改率。

## 构建与检查

```powershell
npm run test:sync
npm run sync
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-team-sync-apk.ps1 -Direct
```

构建脚本将云盘占位文件读成普通文件后打包，以避开 Gradle 的文件快照错误。保留 ARM64/ARMv7、Android 7+ 配置，无 x86，无内置模型。Android 编译及签名通过不等于所有旧机型均实测通过；相机、系统文件选择器、Keystore、语音模型需在目标设备上验证。

测试覆盖加密包互通及篡改拒绝、离线补传、版本确认、图片缓存、归档/删除映射、凭证不进入网页存储、原云函数备选方案回归。新增原生设备测试通过真实飞书接口验证上传，日志和云端独立校验均已保存。

### 本次验证结果

- 30 项自动测试通过，无跳过，日志保存在 `output/feishu-direct-tests.log`。
- Android Release 构建及 APK v2 签名验证通过；ARM64/ARMv7，minSdk 24。
- 本地网页正常加载，控制台无警告或错误；未配置时显示本机保存、禁止网页密钥导入。
- APK 大小 67,096,089 字节；SHA-256：`81362c53f759713c27bfb441e23579f9e30089d52adab7e53e6d09450f8581e7`。
- APK 扫描未发现当前本机飞书密钥和旧 bootstrap 字段；无内置 ONNX 模型，包含最终前端资源及原生直连模块。
- Android 11 / API 30 模拟器原生测试四个阶段通过：加密配置及 Keystore、照片与记录写入及去重、断网失败、恢复联网后的更新/归档/删除/恢复及错误照片凭证拒绝。
- 飞书最终为 1 条测试记录、1 张测试图片，记录 ID `reczz28QmNiGy3WU`，最终同步版本 11；照片与字段位置的哈希对应校验通过。浏览器已打开真实附件并确认预览。
- 日志：`output/feishu-android-final-run.log`、`output/feishu-android-init.log`、`output/feishu-android-online.log`、`output/feishu-android-offline.log`、`output/feishu-android-retry.log`。独立校验：`output/feishu-android-verification.json`。
- 汇总报告：`output/team-sync-summary.html` 和 JSON。图片预览证据：`output/feishu-upload-photo-preview.png`。
- 桌面控制在本次会话不可用，因此设备联调用测试 APK 直接调用生产原生模块；没有完成系统文件选择器的点击验收、App 界面的自动离线队列验收和真实手机相机测试。这些与已通过的原生网络/Keystore 测试分开记录。
- 测试入口：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-feishu-android-smoke.ps1`，仅允许独立测试模拟器；测试凭证通过临时的 ADB 回环传输注入，不编译进测试 APK，结束后关闭回环端口并恢复网络。
- 本次没有更改交付 APK，也未发布 Gitee、未部署云函数。测试新增代码只用于设备联调。

### 2026-10-27 姓名与模板列调整
- 同步设置新增“提交姓名”。姓名随同步队列记录持久化；修改姓名不覆盖已有署名，已同步旧记录继续沿用原配置姓名。
- Android 写入提交姓名，不再写入部门；每个非图片字段展开为 `内容｜字段名` 文本列，同名字段按出现顺序编号。模板内的科室等业务内容保留。
- 管理员运行 `node scripts/organize-feishu-templates.mjs <加密配置路径> <口令文件路径>` 可回填已有记录的文字列并建立每模板视图，隐藏部门和技术字段（同步编号是主字段，保留）。先备份，再修改；无视图读取权限时在修改前终止。
- 当前配置调用视图接口返回 99991672，线上整理尚未执行。需管理员开通字段新增和视图读取、创建、更新权限；新模板或新增字段后需重新运行整理脚本更新视图。
- 此轮仅修改源代码和网页预览，尚未发布新 APK。

### 2026-10-28 飞书线上整理完成
- 已开通并验证 `base:view:read`、`base:view:write_only`、`base:field:create`，原有记录与附件权限保留。
- 创建“新品试制”视图，精确筛选该模板，隐藏部门及技术明细；问题描述、问题类型、原因分析、整改措施均展开独立列并回读一致，设置高行高。
- 原“全部记录”重命名“同步明细”，隐藏部门，保留测试记录与原始数据。
- 飞书不允许隐藏主字段“同步编号”，该字段仍显示。
- 新版 APK：output/voice-record-ui-offline-trial-1.2.1.apk，308468309 bytes，versionCode 4，同试用包签名可覆盖升级。离线模型与 Web 产物已逐字节哈希核对，签名验证通过；尚未连接手机实测。
- 当前业务数据仅存在“新品试制”模板；以后新增模板或新增字段后，重新运行整理脚本可生成或更新对应视图。
- 整理备份及回读报告位于 output/feishu-before-layout-*.json、output/feishu-layout-verification.json。

### 2026-10-28 1.2.2 自动模板视图
- APK 使用 FeishuLayout 在同步前自动准备字段和模板视图，更新其他模板视图的隐藏列；保留历史记录字段。
- 同名列逐项避让，长视图名使用稳定摘要；创建视图中断可重试。
- 姓名为空时在照片上传之前停止；自动序号仍不上传。
- 32 项回归/加密测试、Java 原生布局单元检查与真实飞书联调通过。无实体手机连接。
- 测试报告 output/app-1.2.2-test-report.html；安装包 output/voice-record-ui-offline-trial-1.2.2.apk。

### 2026-10-29 1.2.3 模拟器验证与新建模板导入
- 新建模板支持导入模板 JSON 到可编辑草稿，点击保存才生效；保留模板中心原导入入口。
- 加入成功视图结构整理的 5 分钟缓存，连续记录更新减少重复接口请求；字段结构变化重新整理、写入失败使缓存失效。
- test_avd / Android 16 模拟器已安装最终 APK；6 项仪器测试独立通过：WebView 新建与导入持久化、配置与 Keystore、在线照片及记录、断网失败、恢复与归档/删除/恢复、真实 Activity 下离线模型加载。
- 曾出现联合测试进程退出，未定位原因，独立复测通过；系统文件选择器、相机和录音准确率未验收。完整限制见 output/app-1.2.3-emulator-test-report.html。
- 安装包 output/voice-record-ui-offline-trial-1.2.3.apk，versionCode 6，内置离线模型，可覆盖旧试用包。

### 2026-10-30—31 实际 App 录屏与 1.2.4 修复
- 7 个模板逐个通过 Android 已安装 App 的页面事件录入、保存，并由真实同步队列与原生桥接上传；screenrecord 原始视频与合并视频位于 output/template-videos/。
- 飞书按实际本地记录 ID 独立回读核对全部 46 个文字字段、8 个图片模块引用；相同图像在同一记录内复用附件，实际共 5 个附件。
- 发现同图跨模块重复 file_token 导致飞书合并附件、位置索引失配。feishu-record.js 按 file_token 去重附件与凭证，并复用索引；冲突凭证拒绝。新增回归测试通过。
- 1.2.4 已构建、签名和模型完整性校验通过，并在模拟器覆盖安装。第 4、6 段以修复版补录；其他段为 1.2.3。原始失败引用的两条演示记录已定点纠正。
- 共 7 段约 9 分 57 秒、合并视频约 20 MB，原速拼接；Android MediaMetadataRetriever 按开头/中间/结尾采样解码，MediaMuxer 无重编码拼接。
- 文件输入使用测试夹具，未操作系统选文件/相册，不含麦克风录音或真实拍照；完整方法和每条飞书结果在 output/template-videos/index.html。
