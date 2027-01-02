<div align="center">

# dsh-acp-a2a

**DeepSeek Harness を Zed（ACP stdio）およびマルチエージェント網（A2A v1.0.1）へ接続——ゼロ依存、DNS 解決付き SSRF 防御、Fail-Closed 定数時間認証。**

現在バージョン `v0.1.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · **日本語** · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 互換性：DSH `^0.4.1-alpha.1`（PTC 既定モード対応） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · サードパーティ実行時依存ゼロ
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="dsh-acp-a2a ACP + A2A v1.0.1 デュアルプロトコル構成図" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## なぜ `dsh-acp-a2a` が必要か？

Zed などの **ACP エディタ**から DSH を操作したり、外部の **A2A v1.0.1 エージェント**とストリーミングタスクを連携させる際、自作ブリッジでは SSE インジェクション、DNS リバインディング SSRF、平文トークン混入などの脆弱性を踏みやすくなります。

| 課題 | 自作ブリッジスクリプト | `dsh-acp-a2a` を使う場合 |
| :--- | :--- | :--- |
| **エディタ＆エージェント連携** | ACP stdio と A2A HTTP を別々に保守 | **1 パッケージで両対応**：ACP NDJSON ブリッジ + A2A v1.0.1 サーバ／クライアント |
| **アウトバウンド SSRF** | AgentCard 取得時のリダイレクトや DNS 再解決で内部網へ到達 | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` で私設 IP・メタデータを遮断 |
| **インバウンド認証と平文鍵** | 設定へ平文トークン記載や空シークレット通過 | `${credential:REF}` のみ許可（`dsh-keyseam` 注入）、`timingSafeEqual` + Fail-Closed |
| **長時間タスクのメモリ増大** | イベントや履歴が無制限に蓄積 | `transitions`/`history`/`artifacts` 各 200 件上限、過大ボディは `413` で即停止 |

## 3 ステップですぐ開始

### 1. インストール

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. `cordis.patch.yml` で認証参照と許可ホストを設定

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

### 3. 起動確認と最初のリクエスト

A2A HTTP サーバ起動後、AgentCard を確認します：

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

レスポンス例（抜粋）：

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## 主な機能とエクスポート

- **A2A v1.0.1 双方向ランタイム（`dsh-acp-a2a/a2a`）**：`GET /.well-known/agent-card.json` 提供、`A2A-Version: 1.0` 強制、`SendMessage` / `GetTask` / `CancelTask` / `SendStreamingMessage`（`\r`/`\n` 除去済み SSE）および `TASK_STATE_INPUT_REQUIRED` 再開に対応。クライアントは DNS 解決 SSRF チェックを実行。
- **ACP（Zed）stdio JSON-RPC ブリッジ（`dsh-acp-a2a/acp`）**：`initialize` / `session/new` / `session/prompt` / `session/cancel` / `session/update`、`AbortController` キャンセル、`session.commands.skill` 通知（`dsh-skill-graft` 連携）を実装。
- **ゼロ依存セキュリティコア（`dsh-acp-a2a/security`）**：`assertSafeOutboundUrlWithDns`（16 進 IPv4-mapped IPv6 復号含む）、`${credential:REF}` 検証、定数時間 Bearer / HMAC-SHA256 認証を提供。

| エクスポート | 説明 |
| :--- | :--- |
| `dsh-acp-a2a` | `ctx.provide('acpA2a', service)` を登録する Cordis プラグイン本体 |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 サーバ、クライアント、上限付きタスクストア、SSE ユーティリティ |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON セッションブリッジとスキルコマンド通知 |
| `dsh-acp-a2a/security` | 非同期 DNS SSRF ガード、認証参照バリデータ、定数時間認証 |

## 設定

| キー | 型 | デフォルト | 説明 |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | AgentCard に公開するエージェント名 |
| `agentUrl` | `string` | 自動生成 | AgentCard に記載するベース URL |
| `bindHost` | `string` | `'127.0.0.1'` | A2A HTTP サーバのバインド先（デフォルトはループバックのみ） |
| `bindPort` | `number` | `0` | リッスンポート（`0` で OS が空きポートを自動割当） |
| `allowLoopbackOutbound` | `boolean` | `false` | `A2AClient` によるループバック送信を許可（ローカル検証用） |
| `allowedHosts` | `string[]` | `[]` | アウトバウンド許可ホスト一覧（非空時は一覧内のみ許可） |
| `authCredentialRef` | `string` | `undefined` | インバウンド認証参照（`${credential:REF}` のみ、平文拒否） |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | インバウンド認証方式 |

## セキュリティ境界

1. **DNS 解決付きアウトバウンド SSRF 防御**：`A2AClient` の全 AgentCard 取得・RPC で `assertSafeOutboundUrlWithDns` と `redirect: 'error'` を適用し、私設 IPv4/IPv6、16 進 `::ffff:xxxx:xxxx`、クラウドメタデータ `169.254.169.254`、非 HTTPS を遮断。
2. **Fail-Closed インバウンド認証**：`authCredentialRef` または `policy.required === true` 設定時、空シークレットや不正署名を `crypto.timingSafeEqual` で厳格拒否。
3. **平文シークレット禁止**：設定層で `${credential:REF}` を強制し、実行時に `dsh-keyseam` で注入。
4. **DoS・SSE インジェクション対策**：`transitions` / `history` / `artifacts` 各 200 件上限、サイズ超過時はストリーム停止＋`413` 返却、SSE フィールドから `\r`/`\n` を除去。

## FAQ と開発

**設定に平文の Bearer トークンを直接書けないのはなぜですか？**
`cordis.patch.yml` や Git への鍵漏洩を防ぐためです。`dsh-keyseam` に保存し `${credential:REF}` を指定してください。

**デフォルトで外部公開ポートが開きますか？**
いいえ。`bindHost` のデフォルトは `127.0.0.1` です。

**開発と検証**：

```bash
npm test
node scripts/check-readme-sync.mjs
```

[Apache-2.0](LICENSE) ライセンスのもとで公開されています。
