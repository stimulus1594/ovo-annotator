# OVO 视频标注台 1.1

在同一个窗口核对案例进度、行为树、视频和标注。支持 Windows、Mac、Linux，手工标注无需 Python、Node.js 或模型账号。

**[下载三平台软件包](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.1.0/OVO-1.1-Windows-Mac-Linux.zip)**　·　**[阅读 Astra 数据集标注指南](Astra-Guide.md)**　·　[查看 1.1 发布说明](https://github.com/stimulus1594/ovo-annotator/releases/tag/v1.1.0)

## 开始标注

1. 解压软件。Windows x64 打开 `Windows/OVO.exe`，Mac 打开 `Mac/OVO.app`，Linux 按架构选择 `Linux/OVO-x86_64` 或 `Linux/OVO-arm64`。也可[下载离线 HTML](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.1.0/OVO-Offline.html)，用新版 Chrome 或 Edge 打开。
2. 点击左上角的 **选择目录**，选团队单独分发的“已完成”目录。也可以 **打开 ZIP** 直接读取压缩包。每例需要一个 MP4、`人声.wav` 和 `豆包声.wav`。
3. 右上角新建署名稿。先观察画面、听人声，独立判断理想指导，再切换到豆包声核对实际回答。I、O 选区间，N 新增，E 报错。
4. 案例列表中，红色表示未开始，黄色表示部分完成，绿色表示标注齐全且已复核。点缺项标签直接定位。**逐条审核 → 八项核对** 显示证据与文件的对应关系。
5. 用 **案例核对** 记录同步依据和结局。导出 JSON 或 JSONL 留作完整备份。Astra 审核 ZIP、证据图、进度表和映射仅供内部审核。注意汇总包包含已开始的草稿。

| 资料 | 用途 |
| --- | --- |
| [Astra 1.1 指南](Astra-Guide.md) | 双轨数据、GPT 预标、八项核对、审核与交付 |
| [快速入门](Quickstart.txt) | 各平台启动方式与快捷键 |
| [通用图文手册 PDF](OVO-1.0-Manual.pdf) · [Word](OVO-1.0-Manual.docx) | 1.0 基础功能与样片，新增操作以 1.1 指南为准 |
| [在线评测接口](Online-Guide.md) | 外部逐拍轨迹、回放与评分规则 |
| [完整源码 ZIP](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.1.0/OVO-1.1-Source.zip) | 包含源码、测试、四段教学样片和手册 |

![通用标注界面示例](OVO-Preview.jpg)

## 数据与预标

标注稿保存在当前浏览器。换电脑、浏览器或入口前请导出备份。仓库只提供四段 [HoloAssist](https://holoassist.github.io/) 教学样片，许可见 [CDLA-Permissive-2.0](CDLA-Permissive-2.0.txt)。请勿提交真实数据集、审核映射、个人稿件或密钥。

桌面版通过本机 Codex CLI 或 `OPENAI_API_KEY` 调用 GPT-6.3 Astra。点击开始预标后，软件才会发送目标、时间与抽样画面，可选附加人声。豆包声单独转写。请只提交获授权的脱敏素材。离线 HTML 不发起模型请求。

Mac 应用和离线版已实测。Windows 和 Linux 已交叉编译，仍需在对应设备验证。Mac 仅本地签名，Windows 未做发布者签名。

## 协作开发

在仓库根目录用 Python 3.9 或更新版本启动，打开 [本机工作台](http://127.0.0.1:8765/)。首次开发可从上面的完整源码包解压，代码集中在 `annotator/`。

~~~sh
python3 -m annotator
~~~

每个改动从最新 `main` 创建独立分支，在项目根目录运行测试，然后提交 Pull Request 供同学复核。前端测试使用带内置测试器的 Node.js。

~~~sh
python3 -m unittest -q
node --test annotator/*.test.mjs
~~~
