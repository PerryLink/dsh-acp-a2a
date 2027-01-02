<div align="center">

# dsh-acp-a2a

**把 DeepSeek Harness 接入 Zed（ACP stdio）與多 Agent 網路（A2A v1.0.1）——零第三方相依、內建 DNS 級 SSRF 防護與 Fail-Closed 常數時間驗證。**

目前版本 `v0.1.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · **繁體中文** · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 相容性：DSH `^0.4.1-alpha.1`（相容 PTC 預設模式） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 零第三方執行期相依
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="dsh-acp-a2a ACP 與 A2A v1.0.1 雙協定橋接架構圖" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## 為什麼需要 `dsh-acp-a2a`？

當你想在 **Zed 等 ACP 編輯器**裡直接驅動 DSH，或讓 DSH 與**外部 A2A v1.0.1 Agent** 互相探索並派發串流任務時，自行手寫協定橋極易踩中 SSE 注入、DNS 重綁定 SSRF 與明文金鑰設定陷阱。

| 場景痛點 | 自行拼裝協定腳本 | 使用 `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **編輯器與跨 Agent 互通** | 分別維護 ACP stdio 與 A2A HTTP 兩套橋接 | **雙協定同倉**：內建 ACP NDJSON 工作階段橋 + A2A v1.0.1 伺服端/用戶端 |
| **外連探索 SSRF 風險** | 拉取遠端 AgentCard 時易被重新導向或 DNS 重綁定打到內網 | 內建 `assertSafeOutboundUrlWithDns` + `redirect: 'error'`，阻斷私網與雲端中繼資料 |
| **入站驗證與明文金鑰** | 設定檔寫死 Token 或空金鑰繞過 | 僅接受 `${credential:REF}`（交 `dsh-keyseam` 注水），`timingSafeEqual` + Fail-Closed |
| **長任務記憶體膨脹** | 串流事件與任務歷史無限成長 | `transitions`/`history`/`artifacts` 硬上限 200 筆，請求體超限直接 413 暫停讀取 |

## 三步上手

### 1. 安裝外掛

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. 在 `cordis.patch.yml` 中宣告憑證參考與白名單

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

### 3. 啟動驗證與首條請求範例

啟動 A2A HTTP 服務後，可用標準請求探測 AgentCard：

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

典型回傳（精簡）：

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## 核心能力與匯出入口

- **A2A v1.0.1 雙向執行環境（`dsh-acp-a2a/a2a`）**：伺服端託管 `GET /.well-known/agent-card.json`、強制校驗 `A2A-Version: 1.0`，支援 `SendMessage`、`GetTask`、`CancelTask`、`SendStreamingMessage`（SSE 串流更新，自動清除 `\r`/`\n` 防注入）與 `TASK_STATE_INPUT_REQUIRED` 多輪恢復；用戶端內建 DNS 級 SSRF 校驗。
- **ACP（Zed）stdio JSON-RPC 橋（`dsh-acp-a2a/acp`）**：完整支援 `initialize`、`session/new`、`session/prompt`、`session/cancel`、`session/update` 與 `AbortController` 取消，並向編輯器通告 `session.commands.skill`（可銜接 `dsh-skill-graft`）。
- **零相依安全核心（`dsh-acp-a2a/security`）**：提供 `assertSafeOutboundUrlWithDns`（含十六進位 IPv4-mapped IPv6 解碼）、`${credential:REF}` 校驗與常數時間 Bearer / HMAC-SHA256 驗簽。

| 匯出路徑 | 說明 |
| :--- | :--- |
| `dsh-acp-a2a` | Cordis 外掛主入口，透過 `ctx.provide('acpA2a', service)` 註冊服務 |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 伺服端、用戶端、任務儲存與 SSE 協定工具 |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON 工作階段橋與技能斜線指令通告 |
| `dsh-acp-a2a/security` | 非同步 DNS SSRF 校驗器、憑證參考校驗與常數時間驗證 |

## 設定

| 鍵 | 型別 | 預設值 | 說明 |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | 對外暴露在 AgentCard 中的 Agent 名稱 |
| `agentUrl` | `string` | 自動拼接 | AgentCard 宣告的對外存取基址 |
| `bindHost` | `string` | `'127.0.0.1'` | A2A HTTP 伺服端監聽位址（預設僅本機迴環） |
| `bindPort` | `number` | `0` | 監聽連接埠；`0` 表示由作業系統分配隨機空閒埠 |
| `allowLoopbackOutbound` | `boolean` | `false` | 是否允許 `A2AClient` 存取本機迴環位址（僅建議本機聯調開啟） |
| `allowedHosts` | `string[]` | `[]` | 可選出站網域白名單；非空時僅放行清單內目標 |
| `authCredentialRef` | `string` | `undefined` | 入站驗證憑證參考（僅接受 `${credential:REF}`，拒絕明文） |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | 入站驗證模式 |

## 安全邊界

1. **DNS 級出站 SSRF 防護**：`A2AClient` 每次探索 AgentCard 與發起 RPC 均經 `assertSafeOutboundUrlWithDns` 校驗並設 `redirect: 'error'`，阻斷私網 IPv4/IPv6、十六進位 IPv4-mapped IPv6（`::ffff:xxxx:xxxx`）、雲端中繼資料 `169.254.169.254` 及非 HTTPS 外連。
2. **Fail-Closed 入站驗證**：設定 `authCredentialRef` 或 `policy.required === true` 時，空金鑰或無效簽章一律拒絕，且採用 `crypto.timingSafeEqual` 防時序側通道。
3. **拒絕明文金鑰**：設定層強制校驗 `${credential:REF}` 格式，交由 `dsh-keyseam` 於執行期注水。
4. **防 DoS 與 SSE 注入**：任務 `transitions`/`history`/`artifacts` 各自上限 200 筆；超限請求體立即暫停串流並回傳 `413`；SSE 事件欄位剝離 `\r`/`\n`。

## FAQ 與開發

**為什麼不能直接在設定裡填明文 Bearer Token？**
避免金鑰進入 `cordis.patch.yml` 或被提交到 Git。請透過 `dsh-keyseam` 儲存後填 `${credential:REF}`。

**預設會對外暴露公網連接埠嗎？**
不會。預設 `bindHost` 為 `127.0.0.1`，僅本機可存取。

**本機開發與驗證**：

```bash
npm test
node scripts/check-readme-sync.mjs
```

基於 [Apache-2.0](LICENSE) 授權條款開源。
