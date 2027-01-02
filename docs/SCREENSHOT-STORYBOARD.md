# dsh-acp-a2a 3-Shot 实拍分镜与无头采集方案

> 本文档为内部视觉采集脚本（已在 `package.json#files` 中通过 `!docs/SCREENSHOT-STORYBOARD.md` 排除发包）。在 3 张真实 `1440×900` 截图完成采集、脱敏与验收前，**严禁**向 11 语 `README*.md` 写入不存在的图片路径。

## 隔离实拍环境规范（Windows）

- **独立隔离目录**：`C:\dshcap\dsh-acp-a2a\`（严禁使用 `D:\DSHproject` 或默认 `~/.dsh` 个人配置目录，防止真实共享密钥、真实端口服务或个人会话入镜）。
- **视口与主题**：统一 `1440×900`（`deviceScaleFactor: 1`），DSH Web UI 桌面端亮色主题，禁用无关浏览器扩展。
- **数据脱敏**：
  - `authCredentialRef` 仅使用示例引用 `${credential:a2a-demo-secret}`，严禁展示任何真实明文 Bearer Token 或 HMAC 密钥。
  - A2A 服务端仅绑定本机回环 `127.0.0.1` 随机端口；演示 SSRF 拦截时仅使用标准测试目标（`169.254.169.254` 或 `::ffff:7f00:0001`）。
- **落盘路径与 `package.json#files` 同步**：
  - 实拍验收通过后保存至 `docs/assets/`：
    1. `docs/assets/dsh-acp-a2a-shot01-runtime.png`
    2. `docs/assets/dsh-acp-a2a-shot02-config.png`
    3. `docs/assets/dsh-acp-a2a-shot03-market.png`
  - 落盘后在 `package.json#files` 中补充 `"docs/assets/*.png"`，再按规范在 11 语 `README*.md` 第 11 行 `</div>` 后嵌入全宽 `shot01` + 双栏 `shot02`/`shot03`（不新增 `## ` 标题）。

## 3-Shot 分镜矩阵

| 镜号 | 目标文件名 | 核心展示内容 | 验收要点 |
| :--- | :--- | :--- | :--- |
| **Shot 01（主图·全宽）** | `dsh-acp-a2a-shot01-runtime.png` | DSH 运行态与 `/.well-known/agent-card.json`（`A2A-Version: 1.0`）响应 / ACP stdio 会话桥接演示（含 `SendStreamingMessage` 或 `TASK_STATE_INPUT_REQUIRED` 状态回显） | 清晰展示双协议能力与回环端口绑定；无真实主机名或凭据明文泄露 |
| **Shot 02（左副图）** | `dsh-acp-a2a-shot02-config.png` | DSH 插件配置或 `cordis.patch.yml` 视图，清晰展示 `bindHost: 127.0.0.1`、`bindPort: 0`、`authCredentialRef: "${credential:a2a-demo-secret}"`、`authMode: either`、`allowedHosts` 等核心配置 | 凭据引用占位清晰；配置字段无截断 |
| **Shot 03（右副图）** | `dsh-acp-a2a-shot03-market.png` | DSH Discover 插件详情页渲染 `dsh-acp-a2a`（展示 `icon.svg`、`ACP / A2A 双协议桥` 标题、信任与资源边界表及一键 Install 入口） | 验证 `docs/MARKET-zh.md` 纯 Markdown 渲染无 HTML 残留、无坏图 |

## 无头 Playwright 采集步骤概要

1. 在 `C:\dshcap\dsh-acp-a2a\` 初始化干净的 DSH `0.4.1-alpha.1` profile，仅安装 `dsh-acp-a2a` 并配置回环监听与 `${credential:a2a-demo-secret}`。
2. 启动独立端口的 DSH Web 服务，使用无头 Chromium（`viewport: { width: 1440, height: 900 }`）访问对应页面。
3. 依次截取 Discover 详情页（Shot 03）、插件配置视图（Shot 02）与双协议联调/AgentCard 响应页（Shot 01），人工核查像素尺寸、清晰度与脱敏后再合入 `docs/assets/` 并更新 11 语 README。
