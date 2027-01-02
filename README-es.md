<div align="center">

# dsh-acp-a2a

**Conecta DeepSeek Harness con Zed (ACP stdio) y redes multi-agente (A2A v1.0.1) — cero dependencias, guardia SSRF con DNS y autenticación fail-closed en tiempo constante.**

Versión actual `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · **Español** · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilidad: DSH `^0.4.1-alpha.1` (alineado con el modo PTC predeterminado) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Cero dependencias de ejecución de terceros
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="Arquitectura de protocolo dual ACP + A2A v1.0.1 de dsh-acp-a2a" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## ¿Por qué `dsh-acp-a2a`?

Al controlar DSH desde **editores ACP como Zed** o intercambiar tareas en streaming con **agentes A2A v1.0.1 remotos**, escribir puentes manuales suele exponer a inyección SSE, SSRF por DNS rebinding y tokens en texto plano.

| Problema | Scripts de puente manuales | Con `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **Interoperabilidad editor/agente** | Mantener pilas ACP stdio y A2A HTTP separadas | **Protocolo dual en un paquete**: puente ACP NDJSON + servidor/cliente A2A v1.0.1 |
| **Riesgo SSRF saliente** | Obtener AgentCards remotos permite redirecciones a redes privadas | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` bloquea IPs privadas y metadatos |
| **Auth entrante y claves planas** | Tokens fijos en config o evasión con secreto vacío | Solo `${credential:REF}` (vía `dsh-keyseam`), `timingSafeEqual` y fail-closed |
| **Crecimiento sin límite** | Eventos e historiales crecen indefinidamente | Límite de 200 en `transitions`/`history`/`artifacts`; `413` inmediato en cuerpos grandes |

## Inicio rápido (3 pasos)

### 1. Instalar

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. Configurar referencia de credencial y lista blanca en `cordis.patch.yml`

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

### 3. Verificar la primera petición

Con el servidor HTTP A2A activo, inspecciona su AgentCard:

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

Respuesta típica (resumida):

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## Capacidades principales y exportaciones

- **Runtime bidireccional A2A v1.0.1 (`dsh-acp-a2a/a2a`)**: Sirve `GET /.well-known/agent-card.json`, exige `A2A-Version: 1.0`, soporta `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (SSE saneado de `\r`/`\n`) y recuperación `TASK_STATE_INPUT_REQUIRED`.
- **Puente ACP (Zed) stdio JSON-RPC (`dsh-acp-a2a/acp`)**: Implementa `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, cancelación con `AbortController` y `session.commands.skill` (integrable con `dsh-skill-graft`).
- **Núcleo de seguridad sin dependencias (`dsh-acp-a2a/security`)**: Incluye `assertSafeOutboundUrlWithDns` (con decodificación hex IPv4-mapped IPv6), validación `${credential:REF}` y verificación Bearer / HMAC-SHA256 en tiempo constante.

| Ruta de exportación | Descripción |
| :--- | :--- |
| `dsh-acp-a2a` | Entrada de plugin Cordis que registra `ctx.provide('acpA2a', service)` |
| `dsh-acp-a2a/a2a` | Servidor, cliente, almacén acotado de tareas y utilidades SSE A2A v1.0.1 |
| `dsh-acp-a2a/acp` | Puente de sesión ACP stdio NDJSON y anunciador de comandos de skills |
| `dsh-acp-a2a/security` | Guardia SSRF DNS asíncrono, validador de credenciales y auth en tiempo constante |

## Configuración

| Clave | Tipo | Por defecto | Descripción |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | Nombre del agente anunciado en el AgentCard |
| `agentUrl` | `string` | Automático | URL base anunciada en el AgentCard |
| `bindHost` | `string` | `'127.0.0.1'` | Host de escucha HTTP A2A (solo loopback por defecto) |
| `bindPort` | `number` | `0` | Puerto de escucha (`0` asigna un puerto libre del SO) |
| `allowLoopbackOutbound` | `boolean` | `false` | Permite a `A2AClient` conectar a loopback (solo pruebas locales) |
| `allowedHosts` | `string[]` | `[]` | Lista blanca opcional de hosts salientes |
| `authCredentialRef` | `string` | `undefined` | Referencia de credencial entrante (solo `${credential:REF}`) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | Modo de autenticación entrante |

## Límites de seguridad

1. **Guardia SSRF saliente con DNS**: Cada descubrimiento y RPC en `A2AClient` ejecuta `assertSafeOutboundUrlWithDns` con `redirect: 'error'`, bloqueando IPv4/IPv6 privadas, `::ffff:xxxx:xxxx`, `169.254.169.254` y destinos no HTTPS.
2. **Auth entrante Fail-Closed**: Con `authCredentialRef` o `policy.required === true`, secretos vacíos o firmas inválidas se rechazan con `crypto.timingSafeEqual`.
3. **Cero secretos en texto plano**: Solo se acepta `${credential:REF}` hidratado en tiempo de ejecución vía `dsh-keyseam`.
4. **Protección DoS e inyección SSE**: Tope de 200 elementos en `transitions`/`history`/`artifacts`; `413` al exceder tamaño; `\r`/`\n` eliminados en SSE.

## FAQ y desarrollo

**¿Por qué no puedo escribir un Bearer token en texto plano en la configuración?**
Para evitar fugas en `cordis.patch.yml` o Git. Guárdalo en `dsh-keyseam` y usa `${credential:REF}`.

**¿Expone un puerto público por defecto?**
No. `bindHost` es `127.0.0.1` por defecto.

**Desarrollo y verificación**:

```bash
npm test
node scripts/check-readme-sync.mjs
```

Publicado bajo licencia [Apache-2.0](LICENSE).
