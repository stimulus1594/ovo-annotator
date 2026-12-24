# OVO 视频标注台 1.3.3

[下载 Windows、Mac 和 Linux 整包](https://github.com/stimulus1594/ovo-annotator/archive/refs/heads/codex/ovo-1.3.3-downloads.zip) · [快速标注指南](数据标注快速指南.md) · [查看源码](https://github.com/stimulus1594/ovo-annotator/tree/codex/keep-linked-guidance)

## 删除有关联提示的步骤

在行为树或标注列表中删除细步骤时，点列出的时段回看视频。可以仅解除与该步骤的关联，也可以把关联转给其他细步骤。点 **保留记录并删除步骤** 后，相关提示会转为草稿，原时段、文字和画面位置都会保留。在右侧 **提示** 中双击草稿，核对目标后重新确认。误删可在时间轴上点 **撤销**。

[查看操作示例](delete-guidance.png)

## 长视频预标

打开目录或 ZIP 后，点「GPT-6.3 预标 → 参考标注」，可选 96、192、300 帧或每秒 1 帧，也可以输入 1 至 600 之间的整数。单次最长 600 秒。

## 组合依赖条件

按住 **Shift** 依次点选两张或更多步骤卡片，松开后点 **或 OR** 或 **与 AND**。选中的步骤将汇入同一个独立菱形。[查看示例](step-or.png)

## 打开软件

下载后先完整解压。手工标注无需安装 Python 或 Node.js。

| 平台 | 打开文件 |
| --- | --- |
| Windows x64 | `Windows/OVO.exe` |
| macOS 13 及以上，Intel 或 Apple 芯片 | `Mac/OVO.app` |
| Linux x86_64 或 ARM64 | `Linux/OVO-x86_64` 或 `Linux/OVO-arm64` |
| 只做离线手标 | 在 Chrome 或 Edge 中打开 `OVO-Offline.html` |

程序在本机浏览器中打开。标注保存在当前浏览器，换电脑、换入口或清理数据前请先导出备份。使用自动预标需要桌面版和可用的模型账号。请只发送已获授权的素材。

Mac 应用使用本地签名，Windows 程序未做发布者签名。可用 [SHA256SUMS.txt](SHA256SUMS.txt) 校验解压后的文件。教学样片的许可见 [Licenses](Licenses)。

![标注界面](annotation-workspace.png)
