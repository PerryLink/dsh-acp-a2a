<div align="center">

# dsh-acp-a2a

**Connect DeepSeek Harness to Zed (ACP stdio) and multi-agent networks (A2A v1.0.1) — zero dependencies, DNS-resolved SSRF guard, and fail-closed constant-time auth.**

Current version `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · **English** · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibility: DSH `^0.4.1-alpha.1` (aligned with default PTC mode) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Zero third-party runtime dependencies
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="dsh-acp-a2a ACP + A2A v1.0.1 Dual-Protocol Architecture" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## Why `dsh-acp-a2a`?

When driving DSH from **ACP editors like Zed** or exchanging streaming tasks with **remote A2A v1.0.1 agents**, hand-rolled bridge scripts easily fall prey to SSE injection, DNS-rebinding SSRF, and plaintext tokens in config files.

| Pain Point | Hand-Rolled Bridge Scripts | With `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **Editor & agent interop** | Maintain separate ACP stdio and A2A HTTP stacks | **Dual-protocol in one package**: ACP NDJSON bridge + A2A v1.0.1 server & client |
| **Outbound discovery SSRF** | Fetching remote AgentCards risks redirects or DNS rebinding to private IPs | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` blocks private IPs & metadata |
| **Inbound auth & plaintext keys** | Hardcoded tokens or empty-secret bypasses | Enforces `${credential:REF}` (via `dsh-keyseam`), `timingSafeEqual` & fail-closed auth |
| **Unbounded task growth** | Streaming events and task histories grow without limit | Caps `transitions`/`history`/`artifacts` at 200; pauses and returns `413` on oversize body |

## Quick Start (3 Steps)

### 1. Install

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. Configure Credential Reference & Allowlist in `cordis.patch.yml`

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

### 3. Verify Your First Request

Once the A2A HTTP server is listening, inspect its AgentCard:

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

Sample response (trimmed):

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## Core Capabilities & Exports

- **A2A v1.0.1 Bidirectional Runtime (`dsh-acp-a2a/a2a`)**: Serves `GET /.well-known/agent-card.json`, enforces `A2A-Version: 1.0`, supports `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (SSE with `\r`/`\n` sanitization), and `TASK_STATE_INPUT_REQUIRED` multi-turn recovery; client enforces DNS-resolved SSRF checks.
- **ACP (Zed) stdio JSON-RPC Bridge (`dsh-acp-a2a/acp`)**: Implements `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update` streaming notifications, `AbortController` cancellation, and `session.commands.skill` announcements (integrates with `dsh-skill-graft`).
- **Zero-Dependency Security Core (`dsh-acp-a2a/security`)**: Provides `assertSafeOutboundUrlWithDns` (including hex IPv4-mapped IPv6 decoding), `${credential:REF}` validation, and constant-time Bearer / HMAC-SHA256 verification.

| Export Path | Description |
| :--- | :--- |
| `dsh-acp-a2a` | Cordis plugin entry point registering `ctx.provide('acpA2a', service)` |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 server, client, bounded task store, and SSE utilities |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON session bridge and skill command announcer |
| `dsh-acp-a2a/security` | Async DNS SSRF guard, credential ref validator, and constant-time auth |

## Configuration

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | Agent display name advertised in the AgentCard |
| `agentUrl` | `string` | Auto-built | Base URL advertised in the AgentCard |
| `bindHost` | `string` | `'127.0.0.1'` | Bind host for the A2A HTTP server (loopback only by default) |
| `bindPort` | `number` | `0` | Bind port (`0` asks the OS for an ephemeral port) |
| `allowLoopbackOutbound` | `boolean` | `false` | Allow `A2AClient` to target loopback addresses (local testing only) |
| `allowedHosts` | `string[]` | `[]` | Optional outbound host allowlist; when non-empty, only listed hosts are allowed |
| `authCredentialRef` | `string` | `undefined` | Inbound auth credential ref (`${credential:REF}` only; plaintext rejected) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | Accepted inbound authentication scheme |

## Security Boundaries

1. **DNS-Resolved Outbound SSRF Guard**: Every `A2AClient` AgentCard discovery and RPC call runs `assertSafeOutboundUrlWithDns` with `redirect: 'error'`, blocking private IPv4/IPv6, hex IPv4-mapped IPv6 (`::ffff:xxxx:xxxx`), cloud metadata `169.254.169.254`, and non-HTTPS targets.
2. **Fail-Closed Inbound Auth**: When `authCredentialRef` or `policy.required === true` is set, empty secrets or invalid signatures are rejected using `crypto.timingSafeEqual`.
3. **Zero Plaintext Secrets**: Config strictly enforces `${credential:REF}` and hydrates secrets at runtime via `dsh-keyseam`.
4. **DoS & SSE Injection Guards**: Task `transitions`, `history`, and `artifacts` are capped at 200 items each; oversized bodies pause the stream and return `413`; SSE fields strip `\r`/`\n`.

## FAQ & Development

**Why can't I put a plaintext Bearer token directly in config?**
To prevent secrets from leaking into `cordis.patch.yml` or Git. Store it in `dsh-keyseam` and pass `${credential:REF}`.

**Does it expose a public port by default?**
No. `bindHost` defaults to `127.0.0.1` (loopback only).

**Development & Verification**:

```bash
npm test
node scripts/check-readme-sync.mjs
```

Licensed under [Apache-2.0](LICENSE).
