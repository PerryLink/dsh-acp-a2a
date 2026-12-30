# dsh-acp-a2a

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)

[简体中文](README.md) | English

**Zero-dependency ACP (Zed stdio JSON-RPC) and A2A v1.0.1 dual-protocol runtime bridge for DeepSeek Harness (DSH).**

> Compatibility: DSH `^0.4.1-alpha.1` · Node `^24.22.3 || >=26.13.1` · Version `0.1.0` · Apache-2.0 · Community plugin by PerryLink (not affiliated with DeepSeek).

## Install & Uninstall

```sh
# Install into a DSH profile
dsh plugin --profile <name> add dsh-acp-a2a

# Uninstall
dsh plugin --profile <name> remove dsh-acp-a2a
```

## Capabilities

- **Bidirectional A2A v1.0.1 Runtime (`dsh-acp-a2a/a2a`)**
  - **Server**: serves `GET /.well-known/agent-card.json`, enforces `A2A-Version: 1.0`, and implements JSON-RPC 2.0 `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (SSE `TaskArtifactUpdateEvent` / `TaskStatusUpdateEvent`), and `TASK_STATE_INPUT_REQUIRED` multi-turn resumption.
  - **Client**: discovers remote AgentCards and dispatches tasks behind a built-in SSRF guard (blocks private IPv4/IPv6, cloud metadata `169.254.169.254`, and non-HTTPS remotes).
- **ACP (Zed) stdio JSON-RPC Bridge (`dsh-acp-a2a/acp`)**
  - Implements `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update` streaming notifications, and `AbortController`-backed cancellation.
  - Advertises `session.commands.skill` slash commands for interoperability with `dsh-skill-graft`.
- **Security Invariants (`dsh-acp-a2a/security`)**
  - Inbound Bearer and HMAC-SHA256 authentication uses `crypto.timingSafeEqual`.
  - Configuration accepts only `${credential:REF}` placeholders hydrated by `dsh-keyseam` and rejects plaintext secrets.

## Package Exports

| Subpath | Purpose |
| :--- | :--- |
| `dsh-acp-a2a` | Cordis plugin entry registering the `dshAcpA2a` service |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 server, client, and SSE helpers |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON session bridge and skill command advertisement |
| `dsh-acp-a2a/security` | SSRF guard, credential reference validator, and timing-safe auth |

## Local Verification

```powershell
cd D:\DSHproject\repos\dsh-acp-a2a
npm.cmd test
```

## Changelog & License

See [CHANGELOG.md](CHANGELOG.md). Licensed under Apache-2.0.
