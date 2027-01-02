<div align="center">

# dsh-acp-a2a

**Подключите DeepSeek Harness к Zed (ACP stdio) и мультиагентным сетям (A2A v1.0.1) — без зависимостей, с DNS-защитой от SSRF и fail-closed аутентификацией за постоянное время.**

Текущая версия `v0.1.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · **Русский**

</div>

<!-- automd:compat -->
> Совместимость: DSH `^0.4.1-alpha.1` (выровнено под PTC по умолчанию) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Без сторонних runtime-зависимостей
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="Архитектура двойного протокола ACP + A2A v1.0.1 dsh-acp-a2a" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## Зачем нужен `dsh-acp-a2a`?

При управлении DSH из **ACP-редакторов вроде Zed** или обмене потоковыми задачами с **внешними агентами A2A v1.0.1** самописные мосты легко допускают SSE-инъекции, SSRF через DNS rebinding и утечку токенов в конфигах.

| Проблема | Самописные скрипты-мосты | С `dsh-acp-a2a` |
| :--- | :--- | :--- |
| **Интероперабельность** | Отдельная поддержка ACP stdio и A2A HTTP | **Два протокола в одном пакете**: мост ACP NDJSON + сервер/клиент A2A v1.0.1 |
| **Исходящий SSRF** | Загрузка AgentCard уязвима к редиректам в локальную сеть | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` блокирует частные IP и метаданные |
| **Входящая аутентификация** | Токены в открытом виде или обход при пустом секрете | Только `${credential:REF}` (через `dsh-keyseam`), `timingSafeEqual` и fail-closed |
| **Неограниченный рост памяти** | Потоковые события и история растут бесконечно | Лимит 200 для `transitions`/`history`/`artifacts`; немедленный `413` при превышении |

## Быстрый старт (3 шага)

### 1. Установка

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. Настройка ссылки на секрет и белого списка в `cordis.patch.yml`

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

### 3. Проверка первого запроса

После запуска HTTP-сервера A2A проверьте AgentCard:

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

Пример ответа (сокращённо):

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## Основные возможности и экспорты

- **Двусторонний рантайм A2A v1.0.1 (`dsh-acp-a2a/a2a`)**: Отдаёт `GET /.well-known/agent-card.json`, требует `A2A-Version: 1.0`, поддерживает `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (SSE с очисткой `\r`/`\n`) и возобновление `TASK_STATE_INPUT_REQUIRED`.
- **Мост ACP (Zed) stdio JSON-RPC (`dsh-acp-a2a/acp`)**: Реализует `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, отмену через `AbortController` и `session.commands.skill` (совместимо с `dsh-skill-graft`).
- **Ядро безопасности без зависимостей (`dsh-acp-a2a/security`)**: Предоставляет `assertSafeOutboundUrlWithDns` (включая hex IPv4-mapped IPv6), валидацию `${credential:REF}` и проверку Bearer / HMAC-SHA256 за постоянное время.

| Путь экспорта | Описание |
| :--- | :--- |
| `dsh-acp-a2a` | Точка входа плагина Cordis (`ctx.provide('acpA2a', service)`) |
| `dsh-acp-a2a/a2a` | Сервер, клиент, ограниченное хранилище задач и утилиты SSE A2A v1.0.1 |
| `dsh-acp-a2a/acp` | Сессионный мост ACP stdio NDJSON и анонс команд навыков |
| `dsh-acp-a2a/security` | Асинхронный DNS SSRF-фильтр, валидатор ссылок на секреты и auth |

## Конфигурация

| Ключ | Тип | По умолчанию | Описание |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | Имя агента в AgentCard |
| `agentUrl` | `string` | Автоматически | Базовый URL в AgentCard |
| `bindHost` | `string` | `'127.0.0.1'` | Адрес прослушивания HTTP A2A (по умолчанию только loopback) |
| `bindPort` | `number` | `0` | Порт (`0` — случайный свободный порт ОС) |
| `allowLoopbackOutbound` | `boolean` | `false` | Разрешить `A2AClient` запросы на loopback (для локальной отладки) |
| `allowedHosts` | `string[]` | `[]` | Необязательный белый список исходящих хостов |
| `authCredentialRef` | `string` | `undefined` | Ссылка на секрет входящей auth (только `${credential:REF}`) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | Режим входящей аутентификации |

## Границы безопасности

1. **Исходящий DNS SSRF-фильтр**: Каждый вызов `A2AClient` проходит `assertSafeOutboundUrlWithDns` с `redirect: 'error'`, блокируя частные IPv4/IPv6, `::ffff:xxxx:xxxx`, `169.254.169.254` и не-HTTPS.
2. **Fail-Closed входящая аутентификация**: При заданном `authCredentialRef` или `policy.required === true` пустой секрет или неверная подпись отклоняются через `crypto.timingSafeEqual`.
3. **Ноль секретов в открытом виде**: Конфигурация принимает только `${credential:REF}` с гидрацией через `dsh-keyseam`.
4. **Защита от DoS и SSE-инъекций**: Лимит 200 записей на `transitions`/`history`/`artifacts`; `413` при превышении размера тела; очистка `\r`/`\n` в SSE.

## FAQ и разработка

**Почему нельзя указать Bearer-токен в открытом виде в конфиге?**
Чтобы избежать утечки в `cordis.patch.yml` или Git. Сохраните его в `dsh-keyseam` и укажите `${credential:REF}`.

**Открывается ли публичный порт по умолчанию?**
Нет. По умолчанию `bindHost` равен `127.0.0.1`.

**Разработка и проверка**:

```bash
npm test
node scripts/check-readme-sync.mjs
```

Распространяется под лицензией [Apache-2.0](LICENSE).
