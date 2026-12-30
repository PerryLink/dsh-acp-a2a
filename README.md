# dsh-acp-a2a

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)

简体中文 | [English](README-en.md)

**DeepSeek Harness（DSH）零第三方依赖的 ACP（Zed stdio JSON-RPC）+ A2A v1.0.1 双协议运行时桥接插件。**

> 兼容性：DSH `^0.4.1-alpha.1` · Node `^24.22.3 || >=26.13.1` · 版本 `0.1.0` · Apache-2.0 · PerryLink 社区插件，与 DeepSeek 无官方关联。

## 安装与卸载

```sh
# 安装到指定 DSH profile
dsh plugin --profile <name> add dsh-acp-a2a

# 卸载
dsh plugin --profile <name> remove dsh-acp-a2a
```

## 核心能力

- **A2A v1.0.1 双向运行时（`dsh-acp-a2a/a2a`）**
  - **服务端**：托管 `GET /.well-known/agent-card.json`，强制校验 `A2A-Version: 1.0` 请求头；完整支持 JSON-RPC 2.0 `SendMessage`、`GetTask`、`CancelTask`、`SendStreamingMessage`（SSE `TaskArtifactUpdateEvent` / `TaskStatusUpdateEvent`）与 `TASK_STATE_INPUT_REQUIRED` 多轮恢复。
  - **客户端**：发现外部 AgentCard 并发起任务调用，默认内置 SSRF 门禁（阻断私网 IPv4/IPv6、云元数据 `169.254.169.254`、非 HTTPS 外链）。
- **ACP（Zed）stdio JSON-RPC 桥（`dsh-acp-a2a/acp`）**
  - 支持 `initialize`、`session/new`、`session/prompt`、`session/cancel`、`session/update` 流式通知与 `AbortController` 中断取消。
  - 内置 `session.commands.skill` 技能斜杠命令通告，可与 `dsh-skill-graft` 衔接。
- **安全不变量（`dsh-acp-a2a/security`）**
  - 入站 Bearer / HMAC-SHA256 鉴权采用 `crypto.timingSafeEqual`，防止时序侧信道。
  - 配置层仅接受 `${credential:REF}` 凭据引用并交由 `dsh-keyseam` 注水，拒绝明文密钥。

## 导出入口

| 导出路径 | 说明 |
| :--- | :--- |
| `dsh-acp-a2a` | Cordis 插件主入口（注册 `dshAcpA2a` 服务） |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 服务端、客户端与 SSE 协议工具 |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON 会话桥与技能命令通告 |
| `dsh-acp-a2a/security` | SSRF 校验器、凭据引用校验与常量时间鉴权 |

## 本地开发与验收

```powershell
cd D:\DSHproject\repos\dsh-acp-a2a
npm.cmd test
```

## 变更日志与许可

详见 [CHANGELOG.md](CHANGELOG.md)。本仓库采用 Apache-2.0 许可证。
