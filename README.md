# OVO 视频标注台

在同一个窗口核对行为树、视频和标注。支持分阶段标注、纠错提示、双人复核、GPT-6.3 预标与在线回放评测。

**第一次使用请下载 [三平台软件包](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.0.0/OVO-1.0-Windows-Mac-Linux.zip)，完整解压后按系统选择入口。** 手工标注不需要 Python、Node.js 或模型账号。

| 要做什么 | 打开哪个文件 |
| --- | --- |
| 阅读 16 页图文说明 | [PDF 使用手册](OVO-1.0-Manual.pdf) |
| 修改说明或补充团队规则 | [可编辑的 Word 手册](OVO-1.0-Manual.docx) |
| 直接在浏览器中手标、复核和评测 | [下载离线 HTML](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.0.0/OVO-Offline.html)，保存后用 Chrome 或 Edge 打开 |
| 查阅粗细标与纠错规则 | [标注快速入门](Quickstart.txt) |
| 连接外部模型、导入评测轨迹 | [在线评测接口](Online-Guide.md) |

![咖啡机示例中，行为树、视频与标注列表同步显示](OVO-Preview.jpg)

## 开始标注

1. Windows x64 打开 `Windows/OVO.exe`。Mac 打开 `Mac/OVO.app`，兼容 Intel 和 Apple 芯片。Linux 根据处理器选择 `Linux/OVO-x86_64` 或 `Linux/OVO-arm64`。
2. 点击左上角视频标题选样片，或导入团队分配的原视频。右上角用自己的名字和轮次新建空白稿。
3. 按 I 和 O 选时段，按 N 新增，按 E 报错。左侧切换任务树和依赖图，点击 AND 或 OR 节点可逐项检查前置条件。
4. 打开“质检与评测”，处理缺项并逐条确认。选择“导出标注”，下载 JSONL 交给汇总人。稿件保存在本机浏览器，不会自动同步到 GitHub。

Windows 程序没有发布者签名，Mac 应用仅本地签名、未公证。若系统限制运行，请使用离线 HTML。Mac 应用和离线 HTML 已实测，Windows、Linux 仍需对应设备验证。

## 自动预标和评测

应用版可使用本机已登录的 Codex CLI 或环境变量 `OPENAI_API_KEY`。开始预标时会将任务目标、采样时刻和画面提交给模型。请仅使用允许外发的素材，不要提交个人密钥、私人录像或未获授权的稿件。离线 HTML 支持查看现成的试标稿，无法发起新请求。

显卡和 GoPro 样片附有预标结果。打印机和咖啡机样片用于练习状态失效、恢复、并行分支和条件判断。预置规则仿真与真实模型结果需要分别报告。

## 从源码启动

下载并解压[完整版源码](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.0.0/OVO-1.0-Source.zip)，使用 Python 3.9 或更高版本，在解压后的源码根目录运行 `python3 -m annotator`，再打开 [本机工作台](http://127.0.0.1:8765/)。测试和构建方法见源码里的 `annotator/README.md`。

四段样片来自 [HoloAssist](https://holoassist.github.io/)，数据许可见 [CDLA-Permissive-2.0](CDLA-Permissive-2.0.txt)。此许可针对样片数据。
