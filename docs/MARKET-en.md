# ACP / A2A Bridge (`dsh-acp-a2a`)

Zero-dependency ACP (Zed stdio JSON-RPC) and A2A v1.0.1 runtime bridge for DeepSeek Harness—with DNS-level SSRF protection, SSE framing guards, and Fail-Closed constant-time authentication.

## Trust & Resource Footprint

| Dimension | Specification |
| :--- | :--- |
| Runtime dependencies | Zero third-party runtime dependencies |
| Default bind boundary | A2A HTTP server binds strictly to `127.0.0.1` (port `0`) by default |
| Inbound authentication | Rejects plaintext secrets; requires `${credential:REF}` hydrated by `dsh-keyseam`, `timingSafeEqual` + Fail-Closed |
| Outbound SSRF guard | Every AgentCard discovery and RPC runs `assertSafeOutboundUrlWithDns` + `redirect: 'error'` |
| DoS & injection caps | Caps `transitions` / `history` / `artifacts` at 200; returns 413 on oversized bodies; strips `\r`/`\n` in SSE |

![dsh-acp-a2a ACP and A2A v1.0.1 bridge architecture](docs/assets/dsh-acp-a2a-flow-light.svg)

## Why a Dual-Protocol Bridge

- **Editor + multi-agent interop in one package**: Ships both the Zed ACP stdio NDJSON session bridge (`initialize`, `session/new`, `session/prompt`, `session/cancel`, `session.commands.skill`) and the A2A v1.0.1 server/client (`/.well-known/agent-card.json`, `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage`, `TASK_STATE_INPUT_REQUIRED`).
- **Hardened outbound discovery**: Decodes hex IPv4-mapped IPv6 (`::ffff:xxxx:xxxx`), blocks private networks, cloud metadata (`169.254.169.254`), and non-HTTPS targets, with optional `allowedHosts` allowlist.

## Quick Install

### Option 1: DSH Official Market (Recommended)

Open **Discover** in DeepSeek Harness, search for `dsh-acp-a2a` or `ACP / A2A Bridge`, click **Install**, and restart the profile when prompted.

### Option 2: CLI

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

## Minimal Configuration (`cordis.patch.yml`)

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

## Core Configuration

| Key | Default | Description |
| :--- | :--- | :--- |
| `agentName` | `DeepSeek Harness` | Agent name advertised in AgentCard |
| `bindHost` | `127.0.0.1` | A2A HTTP bind host (loopback by default) |
| `bindPort` | `0` | Listen port (`0` allocates an ephemeral port) |
| `allowLoopbackOutbound` | `false` | Allow `A2AClient` to reach loopback targets (local testing only) |
| `allowedHosts` | `[]` | Optional outbound domain allowlist |
| `authCredentialRef` | `undefined` | Inbound secret reference (`${credential:REF}` only) |
| `authMode` | `either` | Inbound auth mode: `bearer`, `hmac`, or `either` |

## Security & Privacy Boundaries

- **DNS-level outbound SSRF protection**: Every `A2AClient` AgentCard discovery and RPC request runs `assertSafeOutboundUrlWithDns` with `redirect: 'error'`, blocking private IPv4/IPv6 ranges, hex IPv4-mapped IPv6 (`::ffff:xxxx:xxxx`), cloud metadata (`169.254.169.254`), and non-HTTPS targets.
- **No plaintext secrets & Fail-Closed auth**: Configuration enforces `${credential:REF}` references hydrated by `dsh-keyseam` at runtime and rejects plaintext Bearer tokens; inbound verification uses `crypto.timingSafeEqual` and fails closed on empty or invalid credentials.
- **Loopback bind default & DoS caps**: The A2A HTTP server binds to `127.0.0.1` on an ephemeral port by default; `transitions`, `history`, and `artifacts` are capped at 200 entries each, oversized bodies return 413 immediately, and SSE fields strip `\r` / `\n`.
