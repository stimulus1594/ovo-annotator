# OVO 视频标注台 1.2.3

在同一个窗口核对案例进度、行为树、视频和标注。支持 Windows、Mac、Linux，手工标注无需 Python、Node.js 或模型账号。

**[下载三平台软件包](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/OVO-1.2.3-Windows-Mac-Linux.zip)**　·　**[阅读 Astra 数据集标注指南](Astra-Guide.md)**　·　[查看 1.2.3 发布说明](https://github.com/stimulus1594/ovo-annotator/releases/tag/v1.2.3)

## C017 完整标注示范

**[下载完整教学包](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/OVO-C017-Full.zip)**　·　[单独下载实录 MP4](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Tutorial.mp4)　·　[标注检查报告](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Check.html)

用「科学计算器单位错误更正」演示从空白稿到交付的全过程。解压完整包后打开 `C017-观看与复核.html`，即可按章节播放 8 分 07 秒的中文实录、查看九个逐秒框。04:31 开始画框，07:01 开始标后复查。

在标注台中打开原数据集 `已完成.zip`，搜索并选中 C017，然后按用途导入。

| 用途 | 下载和操作 |
| --- | --- |
| 继续编辑 | [OVO 原稿 JSON](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-OVO.json)　选择「导入 → 同一视频的标注稿」，恢复原稿状态 |
| 独立复核 | [Astra 审核包](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Astra.zip)　选择「导入 → 导入当前案例的 Astra 审核 ZIP」，系统会另建待审稿 |
| 汇总与校验 | [单行 JSONL](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-OVO.jsonl)　·　[独立字幕](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-Tutorial.srt)　·　[附件 SHA-256](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/C017-SHA256SUMS.txt) |

本例用于标注方法教学，含画面证据、对话和原声节选，采用自动化操作实录与合成讲解。原片约 41.5 秒的一个音节已标为「听不清」，可在检查报告中回听。正式入库前请独立复听并审核。

## 1.2.3 更新

- **单击定位，双击编辑**　右侧标注和多模态提示列表中，单击条目会暂停视频并跳到它的起点，保留筛选和滚动位置。双击或按 Enter 编辑。播放时间变化后继续自动跟随。左侧行为树和时间轴仍可单击编辑。

## 1.2.2 功能

- **逐秒视觉标注**　保存细标后点“新建逐秒视觉标注”。从选段起点每隔 1 秒独立标点、画框或选“不可见”。画面移动时不沿用旧位置，也不插值。全部完成后确认复核。
- **多模态提示**　按 M 编辑文字和语音，保存后可以逐秒补图示。细标下的独立位置记录单独导出到 `visuals.jsonl`，保留同一时段的提醒和等待。
- **预标进度**　查看处理阶段、用时和可用的生成字数。可在同一页后台运行或取消，结果另存待审稿。
- **审核与草稿**　行为树按节点暂存编辑，单独核对完成标准、执行结果和人工审核状态。

## 开始标注

1. 解压软件。Windows x64 打开 `Windows/OVO.exe`，Mac 打开 `Mac/OVO.app`，Linux 按架构选择 `Linux/OVO-x86_64` 或 `Linux/OVO-arm64`。也可[下载离线 HTML](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/OVO-Offline.html)，用新版 Chrome 或 Edge 打开。
2. 点击左上角的 **选择目录**，选团队单独分发的“已完成”目录。也可以 **打开 ZIP** 直接读取压缩包。每例需要一个 MP4、`人声.wav` 和 `豆包声.wav`。
3. 右上角新建署名稿。先观察画面、听人声，独立判断理想指导，再切换到豆包声核对实际回答。I、O 选区间，N 新增，E 报错，M 标多模态提示。
4. 案例列表中，红色表示未开始，黄色表示部分完成，绿色表示标注齐全且已复核。点缺项标签直接定位。**逐条审核 → 八项核对** 显示证据与文件的对应关系。
5. 用 **案例核对** 记录同步依据和结局。导出 JSON 或 JSONL 留作完整备份。Astra 审核 ZIP、证据图、进度表和映射仅供内部审核。注意汇总包包含已开始的草稿。

| 资料 | 用途 |
| --- | --- |
| [Astra 1.2.3 指南](Astra-Guide.md) | 双轨数据、GPT 预标、八项核对、审核与交付 |
| [快速入门](Quickstart.txt) | 各平台启动方式与快捷键 |
| [通用图文手册 PDF](OVO-1.0-Manual.pdf) · [Word](OVO-1.0-Manual.docx) | 1.0 基础功能与样片，新增操作以 1.2.3 指南为准 |
| [在线评测接口](Online-Guide.md) | 外部逐拍轨迹、回放与评分规则 |
| [完整源码 ZIP](https://github.com/stimulus1594/ovo-annotator/releases/download/v1.2.3/OVO-1.2.3-Source.zip) | 包含源码、测试、四段教学样片和手册 |

![通用标注界面示例](OVO-Preview.jpg)

## 数据与预标

标注稿保存在当前浏览器。换电脑、浏览器或入口前请导出备份。仓库只提供四段 [HoloAssist](https://holoassist.github.io/) 教学样片，许可见 [CDLA-Permissive-2.0](CDLA-Permissive-2.0.txt)。请勿提交真实数据集、审核映射、个人稿件或密钥。

桌面版通过本机 Codex CLI 或 `OPENAI_API_KEY` 调用 GPT-6.3 Astra。点击开始预标后，软件才会发送目标、时间与抽样画面，可选附加人声。豆包声单独转写。请只提交获授权的脱敏素材。离线 HTML 不发起模型请求。

Mac 应用和离线版已实测。Windows 和 Linux 已交叉编译，仍需在对应设备验证。Mac 仅本地签名，Windows 未做发布者签名。

## 协作开发

### 编辑保护与核验状态改进

- 行为树按节点保留未保存的完成标准、前置条件和计划设置。切换节点、时间点或页签不会清空输入。关闭窗口和离开页面时会提醒。每个节点仍需点击 **保存节点**。
- 粗标与细标互换时保留完成标准及原始证据编号。切换类型需要丢弃其他字段时先确认。
- 粗标、细标的 **完成标准** 在确认前必填，缺失会显示在质检中。旧稿仍可导入和保存草稿，补齐标准后再确认。
- **确认标注** 修改的是审核状态。**动作结束时的结果** 决定结束后的动作状态。新增 **查看动作结束时状态**，避免停在开始帧时误以为状态未保存。已确认标注可点击 **改为待复核** 保存修改并撤回审核确认。多片段动作通过 **编辑行为树 → 状态记录** 记录结果。

时间轴的视觉轨按实际标记的时刻回放。自动预标支持点和矩形框，手工提示仍支持箭头。

在仓库根目录用 Python 3.9 或更新版本启动，打开 [本机工作台](http://127.0.0.1:8765/)。代码集中在 `annotator/`。

~~~sh
python3 -m annotator
~~~

每个改动从最新 `main` 创建独立分支，在项目根目录运行测试，然后提交 Pull Request 供同学复核。前端测试使用带内置测试器的 Node.js。

~~~sh
python3 -m unittest -q
node --test annotator/*.test.mjs
~~~
