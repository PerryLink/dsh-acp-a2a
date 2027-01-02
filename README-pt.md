<div align="center">

# dsh-acp-a2a

**Conecte o DeepSeek Harness ao Zed (ACP stdio) e a redes multi-agente (A2A v1.0.1) — zero dependências, guarda SSRF com DNS e autenticação fail-closed em tempo constante.**

Versão atual `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · **Português** · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilidade: DSH `^0.4.1-alpha.1` (alinhado ao modo PTC padrão) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Zero dependências de execução de terceiros
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="Arquitetura de protocolo dual ACP + A2A v1.0.1 do dsh-acp-a2a" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## Por que `dsh-acp-a2a`?

Ao acionar o DSH a partir de **editores ACP como Zed** ou trocar tarefas em streaming com **agentes A2A v1.0.1 remotos**, scripts manuais costumam expor a injeção SSE, SSRF por DNS rebinding e tokens em texto plano.

| Desafio | Scripts manuais de ponte | Com `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **Interoperabilidade editor/agente** | Manter pilhas ACP stdio e A2A HTTP separadas | **Protocolo dual em um pacote**: ponte ACP NDJSON + servidor/cliente A2A v1.0.1 |
| **Risco SSRF de saída** | Buscar AgentCards remotos permite redirecionamentos para rede privada | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` bloqueia IPs privados e metadados |
| **Auth de entrada e chaves planas** | Tokens fixos em config ou bypass por segredo vazio | Apenas `${credential:REF}` (via `dsh-keyseam`), `timingSafeEqual` e fail-closed |
| **Crescimento ilimitado** | Eventos e históricos crescem sem limite | Limite de 200 em `transitions`/`history`/`artifacts`; `413` imediato em corpos grandes |

## Início rápido (3 passos)

### 1. Instalar

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. Configurar referência de credencial e lista de permissão em `cordis.patch.yml`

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

### 3. Verificar a primeira requisição

Com o servidor HTTP A2A ativo, consulte o AgentCard:

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

Resposta típica (resumida):

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## Recursos principais e exportações

- **Runtime bidirecional A2A v1.0.1 (`dsh-acp-a2a/a2a`)**: Serve `GET /.well-known/agent-card.json`, exige `A2A-Version: 1.0`, suporta `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (SSE higienizado de `\r`/`\n`) e retomada `TASK_STATE_INPUT_REQUIRED`.
- **Ponte ACP (Zed) stdio JSON-RPC (`dsh-acp-a2a/acp`)**: Implementa `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, cancelamento via `AbortController` e `session.commands.skill` (integrável com `dsh-skill-graft`).
- **Núcleo de segurança sem dependências (`dsh-acp-a2a/security`)**: Fornece `assertSafeOutboundUrlWithDns` (com decodificação hex IPv4-mapped IPv6), validação `${credential:REF}` e verificação Bearer / HMAC-SHA256 em tempo constante.

| Caminho de exportação | Descrição |
| :--- | :--- |
| `dsh-acp-a2a` | Entrada do plugin Cordis registrando `ctx.provide('acpA2a', service)` |
| `dsh-acp-a2a/a2a` | Servidor, cliente, armazenamento limitado de tarefas e utilitários SSE A2A v1.0.1 |
| `dsh-acp-a2a/acp` | Ponte de sessão ACP stdio NDJSON e anunciador de comandos de skills |
| `dsh-acp-a2a/security` | Guarda SSRF DNS assíncrono, validador de credenciais e auth em tempo constante |

## Configuração

| Chave | Tipo | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | Nome do agente exibido no AgentCard |
| `agentUrl` | `string` | Automático | URL base anunciada no AgentCard |
| `bindHost` | `string` | `'127.0.0.1'` | Host de escuta HTTP A2A (apenas loopback por padrão) |
| `bindPort` | `number` | `0` | Porta de escuta (`0` solicita porta livre ao SO) |
| `allowLoopbackOutbound` | `boolean` | `false` | Permite ao `A2AClient` acessar loopback (apenas testes locais) |
| `allowedHosts` | `string[]` | `[]` | Lista de permissão opcional de hosts de saída |
| `authCredentialRef` | `string` | `undefined` | Referência de credencial de entrada (apenas `${credential:REF}`) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | Modo de autenticação de entrada |

## Limites de segurança

1. **Guarda SSRF de saída com DNS**: Toda descoberta e RPC no `A2AClient` executa `assertSafeOutboundUrlWithDns` com `redirect: 'error'`, bloqueando IPv4/IPv6 privados, `::ffff:xxxx:xxxx`, `169.254.169.254` e destinos não HTTPS.
2. **Auth de entrada Fail-Closed**: Com `authCredentialRef` ou `policy.required === true`, segredos vazios ou assinaturas inválidas são rejeitados com `crypto.timingSafeEqual`.
3. **Zero segredos em texto plano**: Aceita apenas `${credential:REF}` hidratado em tempo de execução via `dsh-keyseam`.
4. **Proteção DoS e injeção SSE**: Limite de 200 itens em `transitions`/`history`/`artifacts`; `413` para corpos excessivos; `\r`/`\n` removidos no SSE.

## FAQ e desenvolvimento

**Por que não posso colocar um Bearer token em texto plano na configuração?**
Para evitar vazamento no `cordis.patch.yml` ou Git. Armazene no `dsh-keyseam` e informe `${credential:REF}`.

**Expõe alguma porta pública por padrão?**
Não. `bindHost` usa `127.0.0.1` por padrão.

**Desenvolvimento e verificação**:

```bash
npm test
node scripts/check-readme-sync.mjs
```

Licenciado sob [Apache-2.0](LICENSE).
