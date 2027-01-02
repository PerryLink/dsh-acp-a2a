<div align="center">

# dsh-acp-a2a

**Connectez DeepSeek Harness à Zed (ACP stdio) et aux réseaux multi-agents (A2A v1.0.1) — zéro dépendance, garde SSRF avec DNS et authentification fail-closed en temps constant.**

Version actuelle `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · **Français** · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilité : DSH `^0.4.1-alpha.1` (aligné sur le mode PTC par défaut) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Zéro dépendance d'exécution tierce
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="Architecture double protocole ACP + A2A v1.0.1 de dsh-acp-a2a" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## Pourquoi `dsh-acp-a2a` ?

Piloter DSH depuis **des éditeurs ACP comme Zed** ou échanger des tâches en streaming avec des **agents A2A v1.0.1 distants** via des scripts maison expose rapidement aux injections SSE, au SSRF par DNS rebinding et aux jetons en clair.

| Problème | Scripts de pont maison | Avec `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **Interop éditeur / agent** | Maintenir séparément ACP stdio et A2A HTTP | **Double protocole en un paquet** : pont ACP NDJSON + serveur/client A2A v1.0.1 |
| **Risque SSRF sortant** | Récupérer un AgentCard distant risque redirection ou DNS rebinding | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` bloque IP privées et métadonnées |
| **Auth entrante et clés en clair** | Jetons codés en dur ou contournement par secret vide | Uniquement `${credential:REF}` (via `dsh-keyseam`), `timingSafeEqual` et fail-closed |
| **Croissance mémoire non bornée** | Événements et historiques grossissent sans fin | Plafond de 200 sur `transitions`/`history`/`artifacts` ; `413` immédiat si corps trop grand |

## Démarrage rapide (3 étapes)

### 1. Installer

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. Configurer la référence d'identifiant et la liste blanche dans `cordis.patch.yml`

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

### 3. Vérifier la première requête

Une fois le serveur HTTP A2A démarré, inspectez son AgentCard :

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

Réponse type (résumée) :

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## Capacités principales et exports

- **Runtime bidirectionnel A2A v1.0.1 (`dsh-acp-a2a/a2a`)** : Sert `GET /.well-known/agent-card.json`, impose `A2A-Version: 1.0`, gère `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (SSE nettoyé des `\r`/`\n`) et reprise `TASK_STATE_INPUT_REQUIRED`.
- **Pont ACP (Zed) stdio JSON-RPC (`dsh-acp-a2a/acp`)** : Implémente `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, annulation `AbortController` et `session.commands.skill` (compatible `dsh-skill-graft`).
- **Noyau sécurité zéro dépendance (`dsh-acp-a2a/security`)** : Fournit `assertSafeOutboundUrlWithDns` (avec décodage hex IPv4-mapped IPv6), validation `${credential:REF}` et vérification Bearer / HMAC-SHA256 en temps constant.

| Chemin d'export | Description |
| :--- | :--- |
| `dsh-acp-a2a` | Point d'entrée Cordis enregistrant `ctx.provide('acpA2a', service)` |
| `dsh-acp-a2a/a2a` | Serveur, client, stockage borné de tâches et utilitaires SSE A2A v1.0.1 |
| `dsh-acp-a2a/acp` | Pont de session ACP stdio NDJSON et annonceur de commandes de skills |
| `dsh-acp-a2a/security` | Garde SSRF DNS asynchrone, validateur de références et auth en temps constant |

## Configuration

| Clé | Type | Défaut | Description |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | Nom d'agent publié dans l'AgentCard |
| `agentUrl` | `string` | Automatique | URL de base publiée dans l'AgentCard |
| `bindHost` | `string` | `'127.0.0.1'` | Hôte d'écoute HTTP A2A (loopback uniquement par défaut) |
| `bindPort` | `number` | `0` | Port d'écoute (`0` laisse l'OS attribuer un port libre) |
| `allowLoopbackOutbound` | `boolean` | `false` | Autorise `A2AClient` vers loopback (tests locaux uniquement) |
| `allowedHosts` | `string[]` | `[]` | Liste blanche optionnelle d'hôtes sortants |
| `authCredentialRef` | `string` | `undefined` | Référence d'identifiant entrante (`${credential:REF}` uniquement) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | Mode d'authentification entrant |

## Limites de sécurité

1. **Garde SSRF sortant avec DNS** : Chaque découverte et RPC `A2AClient` exécute `assertSafeOutboundUrlWithDns` avec `redirect: 'error'`, bloquant IPv4/IPv6 privées, `::ffff:xxxx:xxxx`, `169.254.169.254` et cibles non HTTPS.
2. **Auth entrante Fail-Closed** : Avec `authCredentialRef` ou `policy.required === true`, secrets vides et signatures invalides sont rejetés via `crypto.timingSafeEqual`.
3. **Zéro secret en clair** : La configuration impose `${credential:REF}`, hydraté à l'exécution via `dsh-keyseam`.
4. **Protection DoS et injection SSE** : Plafond de 200 entrées sur `transitions`/`history`/`artifacts` ; `413` si corps trop volumineux ; `\r`/`\n` retirés du SSE.

## FAQ et développement

**Pourquoi ne puis-je pas mettre un Bearer token en clair dans la configuration ?**
Pour éviter toute fuite dans `cordis.patch.yml` ou Git. Stockez-le dans `dsh-keyseam` et utilisez `${credential:REF}`.

**Un port public est-il exposé par défaut ?**
Non. `bindHost` vaut `127.0.0.1` par défaut.

**Développement et vérification** :

```bash
npm test
node scripts/check-readme-sync.mjs
```

Publié sous licence [Apache-2.0](LICENSE).
