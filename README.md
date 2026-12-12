# 语音记录表

一个本地优先的语音、拍照、图片标注和 Excel 导出记录表应用，支持 Web 预览和 Android APK 打包。

## 功能

- 多模板记录表：新品试制、试模通报、工艺监督、6S 检查、工艺部 6S 检查记录表、安全隐患检查问题点汇总
- 离线语音识别：Android APK 使用 sherpa-onnx，语音模型作为独立 ZIP 安装
- 图片导入、拍照、画笔/圆圈/箭头/文字标注
- 自定义模板：可添加、删除、调整模块顺序和 Excel 列名，并导出 JSON 分享；接收方可从“导入模板”恢复模块、选项和顺序
- 本地 IndexedDB 保存记录
- Excel 导出
- 飞书直连：Android 原生上传、加密配置导入、离线补传、照片同步，无需云函数，接入说明见 [飞书直连](docs/feishu-direct.md)。未配置时仅本地使用。
- 标准语音模型版和 small 语音模型版 APK

## Web 预览

```bash
npm install
npm run dev
```

Web 预览环境不启用离线语音识别，语音识别只在 Android APK 内可用。

## 准备独立 Android 离线语音模型包

模型不会打进 APK。构建前运行：

```powershell
.\scripts\download_android_asr_assets.ps1 -Variant standard
.\scripts\package_android_asr_model.ps1 -Variant standard
```

可选参数：

- `standard`：SenseVoice int8 中文模型，识别更稳
- `small`：Paraformer small int8 小模型，兼容保留
- `both`：同时下载两套模型

生成的独立模型包位于 `model-releases`。把 ZIP 传到手机后，在 App 首次打开语音功能时点击“安装独立语音模型包”并选择 ZIP。模型安装到 App 私有目录后即可离线使用，之后不需要联网。

## 构建 Android APK

```bash
npm run sync
cd android
gradlew.bat assembleRelease
```

Release APK 默认输出到：

```text
android/app/build/outputs/apk/release/app-release.apk
```

## 内置语音模型的合并版

将完整的 `model.int8.onnx` 和 `tokens.txt` 放在
`model-packages/sense-voice-int8/`，执行 `npm run sync` 后，在 `android`
目录执行 `gradlew.bat assembleDebug -PbundleAsrModel`。
生成 `android/app/build/outputs/apk/debug/app-debug.apk`，模型包含在 APK
中，首次使用不需要导入 ZIP。已有的独立安装模型优先使用。
合并版需要更多安装空间；调试签名与原发布签名可能不同，覆盖安装前应核对签名。

## 独立模型版说明

- APK、模型、Android SDK、JDK、node_modules、构建产物都被 `.gitignore` 排除
- APK 不再包含 239MB 的 SenseVoice 模型；模型 ZIP 单独分发
- 如果需要同时发布标准版和 small 版，分别生成模型包，并在 App 中选择对应 ZIP
