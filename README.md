<div align="center">

# dsh-acp-a2a

**把 DeepSeek Harness 接入 Zed（ACP stdio）与多 Agent 网络（A2A v1.0.1）——零第三方依赖、内置 DNS 级 SSRF 防护与 Fail-Closed 常量时间鉴权。**

当前版本 `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

**简体中文** · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 兼容性：DSH `^0.4.1-alpha.1`（兼容 PTC 默认模式） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 零第三方运行时依赖
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="dsh-acp-a2a ACP 与 A2A v1.0.1 双协议桥接架构图" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## 为什么需要 `dsh-acp-a2a`？

DSH 本身是独立的 Agent 运行时，当你想在 **Zed 等 ACP 编辑器**里直接驱动 DSH，或让 DSH 与**外部 A2A v1.0.1 Agent** 互相发现并派发流式任务时，自己手写协议桥极易踩中 SSE 注入、DNS 重绑定 SSRF 与明文密钥配置陷阱。

| 场景痛点 | 自行拼装协议脚本 | 使用 `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **编辑器与跨 Agent 互通** | 分别维护 ACP stdio 与 A2A HTTP 两套桥接 | **双协议同仓**：内置 ACP NDJSON 会话桥 + A2A v1.0.1 服务端/客户端 |
| **外联发现 SSRF 风险** | 拉取远程 AgentCard 时易被重定向或 DNS 重绑定打到内网 | 内置 `assertSafeOutboundUrlWithDns` + `redirect: 'error'`，阻断私网与云元数据 |
| **入站鉴权与明文密钥** | 配置文件写死 Token 或空密钥绕过 | 仅接受 `${credential:REF}`（交 `dsh-keyseam` 注水），`timingSafeEqual` + Fail-Closed |
| **长任务内存膨胀** | 流式事件与任务历史无限增长 | `transitions`/`history`/`artifacts` 硬上限 200 条，请求体超限直接 413 暂停读取 |

## 三步上手

### 1. 安装插件

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. 在 `cordis.patch.yml` 中声明凭据引用与白名单

```yaml
- insert:
    - id: perrylink-acp-a2a
      name: dsh-acp-a2a
      config:
        agentName: DeepSeek Harness
        bindHost: 127.0.0.1
        bindPort: 0
        authCredentialRef: "${credential:a2a-shared-secret}"
        authMode: either
        allowedHosts: []
```

### 3. 启动验证与首条请求示例

启动 A2A HTTP 服务后，可用标准 `A2A-Version: 1.0` 探测 AgentCard：

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

典型返回（精简）：

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## 核心能力与导出入口

- **A2A v1.0.1 双向运行时（`dsh-acp-a2a/a2a`）**：服务端托管 `GET /.well-known/agent-card.json`、强制校验 `A2A-Version: 1.0`，支持 `SendMessage`、`GetTask`、`CancelTask`、`SendStreamingMessage`（SSE 流式更新，自动清除 `\r`/`\n` 防注入）与 `TASK_STATE_INPUT_REQUIRED` 多轮恢复；客户端内置 DNS 级 SSRF 校验。
- **ACP（Zed）stdio JSON-RPC 桥（`dsh-acp-a2a/acp`）**：完整支持 `initialize`、`session/new`、`session/prompt`、`session/cancel`、`session/update` 与 `AbortController` 取消，并向编辑器通告 `session.commands.skill`（可衔接 `dsh-skill-graft`）。
- **零依赖安全内核（`dsh-acp-a2a/security`）**：提供 `assertSafeOutboundUrlWithDns`（含十六进制 IPv4-mapped IPv6 解码）、`${credential:REF}` 校验与常量时间 Bearer / HMAC-SHA256 验签。

| 导出路径 | 说明 |
| :--- | :--- |
| `dsh-acp-a2a` | Cordis 插件主入口，通过 `ctx.provide('acpA2a', service)` 注册服务 |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 服务端、客户端、任务存储与 SSE 协议工具 |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON 会话桥与技能斜杠命令通告 |
| `dsh-acp-a2a/security` | 异步 DNS SSRF 校验器、凭据引用校验与常量时间鉴权 |

## 配置

| 键 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | 对外暴露在 AgentCard 中的 Agent 名称 |
| `agentUrl` | `string` | 自动拼接 | AgentCard 声明的对外访问基地址 |
| `bindHost` | `string` | `'127.0.0.1'` | A2A HTTP 服务端监听地址（默认仅本机回环） |
| `bindPort` | `number` | `0` | 监听端口；`0` 表示由操作系统分配随机空闲端口 |
| `allowLoopbackOutbound` | `boolean` | `false` | 是否允许 `A2AClient` 访问本机回环地址（仅建议本地联调开启） |
| `allowedHosts` | `string[]` | `[]` | 可选出站域名白名单；非空时仅放行列表内目标 |
| `authCredentialRef` | `string` | `undefined` | 入站鉴权凭据引用（仅接受 `${credential:REF}`，拒绝明文） |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | 入站鉴权模式 |

## 安全边界

1. **DNS 级出站 SSRF 防护**：`A2AClient` 每次发现 AgentCard 与发起 RPC 均经 `assertSafeOutboundUrlWithDns` 校验并设 `redirect: 'error'`，阻断私网 IPv4/IPv6、十六进制 IPv4-mapped IPv6（`::ffff:xxxx:xxxx`）、云元数据 `169.254.169.254` 及非 HTTPS 外链。
2. **Fail-Closed 入站鉴权**：配置 `authCredentialRef` 或 `policy.required === true` 时，空密钥或无效签名一律拒绝，且采用 `crypto.timingSafeEqual` 防时序侧信道。
3. **拒绝明文密钥**：配置层强制校验 `${credential:REF}` 格式，交由 `dsh-keyseam` 在运行时注水。
4. **防 DoS 与 SSE 注入**：任务 `transitions`/`history`/`artifacts` 各自上限 200 条；超限请求体立即暂停流并返回 `413`；SSE 事件字段剥离 `\r`/`\n`。

## FAQ 与开发

**为什么不能直接在配置里填明文 Bearer Token？**
避免密钥进入 `cordis.patch.yml` 或被提交到 Git。请通过 `dsh-keyseam` 保存后填 `${credential:REF}`。

**默认会对外暴露公网端口吗？**
不会。默认 `bindHost` 为 `127.0.0.1`，仅本机可访问。

**本地开发与验收**：

```bash
npm test
node scripts/check-readme-sync.mjs
```

基于 [Apache-2.0](LICENSE) 许可证开源。
