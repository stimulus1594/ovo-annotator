# OVO 视频标注台 1.3.3

[下载 Windows、Mac、Linux 三平台包](https://github.com/stimulus1594/ovo-annotator/archive/refs/heads/codex/ovo-1.3.3-downloads.zip) · [标注快速指南](annotator/docs/数据标注快速指南.md) · [Astra 数据集说明](Astra-Guide.md) · [文件校验值](https://github.com/stimulus1594/ovo-annotator/blob/codex/ovo-1.3.3-downloads/SHA256SUMS.txt)

在同一窗口查看案例进度、行为树、依赖图、视频与时间轴。手工标注无需安装 Python、Node.js 或配置模型账号。顶部的下载链接指向独立的 1.3.3 下载分支。下载后先完整解压。

| 平台 | 入口 |
| --- | --- |
| Windows x64 | `Windows/OVO.exe` |
| macOS 13 及以上，Intel 与 Apple 芯片 | `Mac/OVO.app` |
| Linux | `Linux/OVO-x86_64` 或 `Linux/OVO-arm64` |
| 浏览器离线标注 | 用 Chrome 或 Edge 打开包内的 `OVO-Offline.html` |

![案例列表、行为树和依赖图同屏](annotator/docs/annotation-workspace.png)

## 删除有关联提示的步骤

在行为树或标注列表中删除细步骤时，点列出的时段回看视频。可以仅解除与该步骤的关联，也可以把关联转给其他细步骤。点 **保留记录并删除步骤** 后，相关提示会转为草稿，原时段、文字和画面位置都会保留。在右侧 **提示** 中双击草稿，核对目标后重新确认。误删可在时间轴上点 **撤销**。

[查看操作示例](annotator/docs/delete-guidance.png)

## 长视频预标

用「选择目录」或「打开 ZIP」载入数据集。进入 **GPT-6.3 预标 → 参考标注**，在选段时间下方设置 **采样帧数上限**。初始为 96 帧，可填 1 至 600 的整数。点 **每秒 1 帧** 可按秒抽取当前选段，单次最多 600 秒。界面会显示预计帧数和平均间隔。附加人声可选，单独转写豆包声不抽帧。

![Astra 采样帧数上限和间隔预览](annotator/docs/astra-sampling.png)

## 开始标注

1. 点 **选择目录** 或 **打开 ZIP** 载入案例。顶部 **案例列表** 可随时展开。换电脑、浏览器或入口前请先导出原稿。
2. 在右上角选择稿件。用 **I / O** 标记时间段，按 **N** 新增标注。单击列表定位视频，双击编辑。按 **E** 记录操作报错，按 **M** 添加多模态提示。
3. 在行为树里把细步骤直接拖进目标阶段色框。若该阶段没有覆盖步骤时间，确认后可扩展阶段。原步骤的起止时间保持不变。
4. 在依赖图里拖动卡片排版，从蓝点拉线。目标已有前置时，在「与」或「或」上松开即可组合。按住 **Shift** 点选两张或更多步骤卡片，松开后点 **或 OR** 或 **与 AND**。新菱形可独立保存，也可以从菱形下方的蓝点继续连到后续步骤。选中已有连线可拖白色端点改接。误操作可以撤销。
5. 保存后用 **导出标注** 下载 JSON、JSONL 或 Astra 包。红色表示未开始，黄色表示有缺项，绿色表示标注完成。独立审核入口是在原网址末尾加 `?review=1`，审核状态单独保存。

[查看两张卡片汇入 OR 的示例](annotator/docs/step-or.png)

## 数据与预标

- 手稿保存在当前浏览器，刷新后会尝试恢复上次的案例和编辑位置。音视频、目录映射和含证据的审核包由团队单独管理。请勿上传真实数据集、审核映射、个人稿件或凭证。
- 桌面版和本地服务通过 Codex CLI 或 `OPENAI_API_KEY` 请求预标。点击开始预标后才会发送目标、时间、抽样画面及明确勾选的音频。离线 HTML 不发送模型请求。
- 新候选参照 HoloAssist 的动宾命名方式，合并同一结果的连续尝试。手势、位置及本次结果保留在证据中。模型输出请对照原片确认。
- 内置四段 [HoloAssist](https://holoassist.github.io/) 教学样片，许可见 [CDLA-Permissive-2.0](CDLA-Permissive-2.0.txt)。Mac 应用使用本地签名，Windows 程序未做发布者签名。

## 开发与验证

在仓库根目录运行 `python3 -m annotator`，用浏览器打开[本机工作台](http://127.0.0.1:8765/)。代码和样例在 `annotator/`。每个改动从最新 `main` 创建独立分支，测试后提交 Pull Request 供同学复核。

~~~sh
python3 -m unittest discover -s annotator -t . -p 'test_*.py'
node --test annotator/*.test.mjs
python3 -m annotator.desktop.build --html-only
~~~

界面测试使用 Playwright 和本机的 Chrome。启动本地服务后可运行 `node annotator/test-annotation.cjs`、`node annotator/test-node-tools.cjs` 和 `node annotator/test-graph-canvas.cjs`。长视频采样测试使用 FFmpeg 生成合成视频，并拦截模型请求。将 FFmpeg 加到 PATH 或设置 `FFMPEG` 后，运行 `node annotator/test-astra-sampling.cjs`。构建三平台应用的方法见[开发说明](annotator/README.md)。其他资料包括[快速入门](Quickstart.txt)、[通用手册 PDF](OVO-1.0-Manual.pdf)、[手册 Word 源文件](OVO-1.0-Manual.docx)和[在线评测接口](Online-Guide.md)。

## C017 教学实录（1.2.3）

**[下载完整教学包](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/OVO-C017-Full.zip)**　·　[单独下载实录 MP4](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Tutorial.mp4)　·　[标注检查报告](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Check.html)

用「科学计算器单位错误更正」演示从空白稿到交付的全过程。解压完整包后打开 `C017-观看与复核.html`，即可按章节播放 8 分 07 秒的中文实录、查看九个逐秒框。04:31 开始画框，07:01 开始标后复查。

在标注台中打开原数据集 `已完成.zip`，搜索并选中 C017，然后按用途导入。

| 用途 | 下载和操作 |
| --- | --- |
| 继续编辑 | [OVO 原稿 JSON](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-OVO.json)　选择「导入 → 同一视频的标注稿」，恢复原稿状态 |
| 独立复核 | [Astra 审核包](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Astra.zip)　选择「导入 → 导入当前案例的 Astra 标注包」，系统会另建待审稿 |
| 汇总与校验 | [单行 JSONL](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-OVO.jsonl)　·　[独立字幕](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Tutorial.srt)　·　[附件 SHA-256](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-SHA256SUMS.txt) |

本例用于标注方法教学，含画面证据、对话和原声节选，采用自动化操作实录与合成讲解。原片约 41.5 秒的一个音节已标为「听不清」，可在检查报告中回听。正式入库前请独立复听并审核。
