<div align="center">

# dsh-acp-a2a

**Verbinde DeepSeek Harness mit Zed (ACP stdio) und Multi-Agenten-Netzen (A2A v1.0.1) — ohne Abhängigkeiten, mit DNS-SSRF-Schutz und Fail-Closed-Konstantzeit-Auth.**

Aktuelle Version `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · **Deutsch** · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Kompatibilität: DSH `^0.4.1-alpha.1` (abgestimmt auf Standard-PTC-Modus) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Keine externen Laufzeitabhängigkeiten
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="dsh-acp-a2a Dual-Protokoll-Architektur ACP + A2A v1.0.1" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## Warum `dsh-acp-a2a`?

Wer DSH aus **ACP-Editoren wie Zed** steuert oder Streaming-Tasks mit **entfernten A2A-v1.0.1-Agenten** austauscht, riskiert bei selbstgebauten Bridges SSE-Injection, DNS-Rebinding-SSRF und Klartext-Tokens.

| Problem | Selbstgebaute Bridge-Skripte | Mit `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **Editor- & Agenten-Interop** | Getrennte ACP-stdio- und A2A-HTTP-Stacks pflegen | **Dual-Protokoll in einem Paket**: ACP-NDJSON-Bridge + A2A-v1.0.1-Server/-Client |
| **Ausgehendes SSRF-Risiko** | Abruf fremder AgentCards erlaubt Weiterleitungen ins interne Netz | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` blockt private IPs & Metadaten |
| **Eingehende Auth & Klartext-Keys** | Hartcodierte Tokens oder Bypass bei leerem Secret | Nur `${credential:REF}` (via `dsh-keyseam`), `timingSafeEqual` & Fail-Closed |
| **Unbegrenztes Wachstum** | Streaming-Events und Verlauf wachsen endlos | Limit von 200 für `transitions`/`history`/`artifacts`; sofort `413` bei Übergröße |

## Schnellstart (3 Schritte)

### 1. Installieren

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. Credential-Referenz & Allowlist in `cordis.patch.yml` setzen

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

### 3. Erste Anfrage prüfen

Nach dem Start des A2A-HTTP-Servers die AgentCard abrufen:

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

Beispielantwort (gekürzt):

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## Kernfunktionen und Exporte

- **Bidirektionale A2A-v1.0.1-Runtime (`dsh-acp-a2a/a2a`)**: Stellt `GET /.well-known/agent-card.json` bereit, prüft `A2A-Version: 1.0`, unterstützt `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (SSE ohne `\r`/`\n`) und `TASK_STATE_INPUT_REQUIRED`.
- **ACP-(Zed)-stdio-JSON-RPC-Bridge (`dsh-acp-a2a/acp`)**: Implementiert `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, `AbortController`-Abbruch und `session.commands.skill` (`dsh-skill-graft`-kompatibel).
- **Abhängigkeitsfreier Sicherheitskern (`dsh-acp-a2a/security`)**: Bietet `assertSafeOutboundUrlWithDns` (inkl. Hex-IPv4-mapped-IPv6), `${credential:REF}`-Prüfung und Konstantzeit-Bearer/HMAC-SHA256.

| Exportpfad | Beschreibung |
| :--- | :--- |
| `dsh-acp-a2a` | Cordis-Plugin-Einstieg mit `ctx.provide('acpA2a', service)` |
| `dsh-acp-a2a/a2a` | A2A-v1.0.1-Server, Client, begrenzter Task-Store und SSE-Helfer |
| `dsh-acp-a2a/acp` | ACP-stdio-NDJSON-Session-Bridge und Skill-Befehlsankündigung |
| `dsh-acp-a2a/security` | Asynchroner DNS-SSRF-Guard, Credential-Validator und Konstantzeit-Auth |

## Konfiguration

| Schlüssel | Typ | Standard | Beschreibung |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | Anzeigename des Agenten in der AgentCard |
| `agentUrl` | `string` | Automatisch | Basis-URL in der AgentCard |
| `bindHost` | `string` | `'127.0.0.1'` | Bind-Host des A2A-HTTP-Servers (Standard: nur Loopback) |
| `bindPort` | `number` | `0` | Listen-Port (`0` weist freien OS-Port zu) |
| `allowLoopbackOutbound` | `boolean` | `false` | Erlaubt `A2AClient`-Zugriff auf Loopback (nur für lokale Tests) |
| `allowedHosts` | `string[]` | `[]` | Optionale Allowlist für ausgehende Hosts |
| `authCredentialRef` | `string` | `undefined` | Eingehende Auth-Referenz (nur `${credential:REF}`, kein Klartext) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | Eingehender Authentifizierungsmodus |

## Sicherheitsgrenzen

1. **Ausgehender DNS-SSRF-Guard**: Jeder `A2AClient`-Aufruf prüft `assertSafeOutboundUrlWithDns` mit `redirect: 'error'` und blockt private IPv4/IPv6, `::ffff:xxxx:xxxx`, `169.254.169.254` sowie Nicht-HTTPS.
2. **Fail-Closed-Auth eingehend**: Bei gesetztem `authCredentialRef` oder `policy.required === true` werden leere Secrets oder ungültige Signaturen per `crypto.timingSafeEqual` abgelehnt.
3. **Keine Klartext-Secrets**: Nur `${credential:REF}` erlaubt, Laufzeit-Hydration über `dsh-keyseam`.
4. **DoS- & SSE-Injection-Schutz**: Maximal 200 Einträge für `transitions`/`history`/`artifacts`; `413` bei Übergröße; `\r`/`\n` in SSE entfernt.

## FAQ und Entwicklung

**Warum kann kein Klartext-Bearer-Token direkt in die Konfiguration?**
Um Leaks in `cordis.patch.yml` oder Git zu verhindern. In `dsh-keyseam` ablegen und `${credential:REF}` nutzen.

**Wird standardmäßig ein öffentlicher Port geöffnet?**
Nein. `bindHost` ist standardmäßig `127.0.0.1`.

**Entwicklung & Prüfung**:

```bash
npm test
node scripts/check-readme-sync.mjs
```

Veröffentlicht unter der [Apache-2.0](LICENSE)-Lizenz.
