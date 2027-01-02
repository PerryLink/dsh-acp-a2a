# ACP / A2A 双协议桥（dsh-acp-a2a）

把 DeepSeek Harness 接入 Zed（ACP stdio JSON-RPC）与多 Agent 网络（A2A v1.0.1）——零第三方运行时依赖、DNS 级 SSRF 防护与 Fail-Closed 常量时间鉴权。

## 信任与资源边界

| 维度 | 当前规格 |
| :--- | :--- |
| 运行时依赖 | 零第三方运行时依赖，纯 Node.js 原生实现 |
| 默认监听边界 | A2A HTTP 服务端默认绑定本机回环 `127.0.0.1`（随机端口 `0`），不暴露公网 |
| 入站鉴权安全 | 拒绝明文密钥，仅接受 `${credential:REF}`（交 `dsh-keyseam` 注水），`timingSafeEqual` + Fail-Closed |
| 出站 SSRF 防护 | `A2AClient` 每次发现 AgentCard 与 RPC 均走 `assertSafeOutboundUrlWithDns` + `redirect: 'error'` |
| 防 DoS 与注入 | `transitions` / `history` / `artifacts` 上限 200 条；超限请求体返回 413；SSE 剥离 `\r`/`\n` |

![dsh-acp-a2a ACP 与 A2A v1.0.1 双协议桥接架构](docs/assets/dsh-acp-a2a-flow-light.svg)

## 为什么选原生双协议桥

- **编辑器与跨 Agent 互通同仓覆盖**：同时提供 Zed ACP stdio NDJSON 会话桥（支持 `initialize`、`session/new`、`session/prompt`、`session/cancel` 与 `session.commands.skill`）以及 A2A v1.0.1 双向运行时（托管 `GET /.well-known/agent-card.json`、支持 `SendMessage` / `GetTask` / `CancelTask` / `SendStreamingMessage` 与 `TASK_STATE_INPUT_REQUIRED` 多轮恢复）。
- **纵深出站安全**：自动解码十六进制 IPv4-mapped IPv6（`::ffff:xxxx:xxxx`），阻断私网、云元数据 `169.254.169.254` 与非 HTTPS 外链，支持可选 `allowedHosts` 白名单。

## 快速安装

### 方式一：DSH 官方市场（推荐）

在 DeepSeek Harness 打开 **Discover（插件市场）**，搜索 `dsh-acp-a2a` 或 `ACP / A2A 双协议桥`，点击 **Install** 并按提示重启 profile 生效。

### 方式二：CLI 命令安装

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

## 最小配置示例（`cordis.patch.yml`）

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

## 常用配置项

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `agentName` | `DeepSeek Harness` | AgentCard 对外展示的 Agent 名称 |
| `bindHost` | `127.0.0.1` | A2A HTTP 服务端监听地址（默认仅本机回环） |
| `bindPort` | `0` | 监听端口（`0` 由系统分配空闲端口） |
| `allowLoopbackOutbound` | `false` | 是否允许 `A2AClient` 访问本机回环地址 |
| `allowedHosts` | `[]` | 可选出站域名白名单 |
| `authCredentialRef` | `undefined` | 入站鉴权凭据引用（仅接受 `${credential:REF}`） |
| `authMode` | `either` | 入站鉴权方式：`bearer` / `hmac` / `either` |

## 安全与隐私边界

- **DNS 级出站 SSRF 防护**：`A2AClient` 每次发现 AgentCard 与发起 RPC 均通过 `assertSafeOutboundUrlWithDns` 校验并设置 `redirect: 'error'`，阻断私网 IPv4/IPv6、十六进制 IPv4-mapped IPv6（`::ffff:xxxx:xxxx`）、云元数据 `169.254.169.254` 及非 HTTPS 外链。
- **拒绝明文密钥与 Fail-Closed 鉴权**：配置层强制校验 `${credential:REF}` 引用格式（交 `dsh-keyseam` 在运行时注水），拒绝明文 Bearer Token；入站鉴权采用 `crypto.timingSafeEqual` 常量时间比对并在空密钥或签名失效时直接拒绝。
- **回环默认绑定与防 DoS**：A2A HTTP 服务端默认仅监听 `127.0.0.1` 随机空闲端口；`transitions` / `history` / `artifacts` 各自上限 200 条，超限请求体立即暂停流并返回 413，SSE 事件字段剥离 `\r` / `\n`。
