<div align="center">

# dsh-acp-a2a

**DeepSeek Harness를 Zed(ACP stdio) 및 멀티 에이전트 네트워크(A2A v1.0.1)에 연결 — 무의존성, DNS 기반 SSRF 방어, Fail-Closed 상수 시간 인증.**

현재 버전 `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · **한국어** · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 호환성: DSH `^0.4.1-alpha.1`(PTC 기본 모드 정렬) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 서드파티 런타임 의존성 없음
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="dsh-acp-a2a ACP + A2A v1.0.1 듀얼 프로토콜 아키텍처" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## 왜 `dsh-acp-a2a`가 필요한가요?

Zed 같은 **ACP 에디터**에서 DSH를 직접 제어하거나 외부 **A2A v1.0.1 에이전트**와 스트리밍 작업을 주고받을 때, 직접 브리지를 작성하면 SSE 인젝션, DNS 리바인딩 SSRF, 설정 내 평문 토큰 노출 위험이 큽니다.

| 문제 상황 | 직접 작성한 브리지 스크립트 | `dsh-acp-a2a` 사용 시 |
| :--- | :--- | :--- |
| **에디터·에이전트 연동** | ACP stdio와 A2A HTTP를 따로 유지보수 | **단일 패키지 양방향 지원**: ACP NDJSON 브리지 + A2A v1.0.1 서버/클라이언트 |
| **아웃바운드 SSRF 위험** | 원격 AgentCard 조회 시 리다이렉트·DNS 리바인딩으로 내부망 노출 | `assertSafeOutboundUrlWithDns` + `redirect: 'error'`로 사설 IP·메타데이터 차단 |
| **인바운드 인증·평문 키** | 설정 파일에 토큰 하드코딩 또는 빈 시크릿 우회 | `${credential:REF}`만 허용(`dsh-keyseam` 주입), `timingSafeEqual` + Fail-Closed |
| **장기 작업 메모리 누적** | 스트리밍 이벤트와 이력이 무한 증가 | `transitions`/`history`/`artifacts` 각 200건 상한, 초과 본문 즉시 `413` 반환 |

## 3단계 빠른 시작

### 1. 설치

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. `cordis.patch.yml`에 자격 증명 참조 및 허용 호스트 설정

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

### 3. 첫 요청 확인

A2A HTTP 서버 시작 후 AgentCard를 조회합니다:

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

응답 예시(요약):

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## 핵심 기능 및 내보내기

- **A2A v1.0.1 양방향 런타임 (`dsh-acp-a2a/a2a`)**: `GET /.well-known/agent-card.json` 제공, `A2A-Version: 1.0` 강제, `SendMessage`/`GetTask`/`CancelTask`/`SendStreamingMessage`(`\r`/`\n` 제거 SSE) 및 `TASK_STATE_INPUT_REQUIRED` 재개 지원. 클라이언트는 DNS SSRF 검사 수행.
- **ACP (Zed) stdio JSON-RPC 브리지 (`dsh-acp-a2a/acp`)**: `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, `AbortController` 취소 및 `session.commands.skill` 알림(`dsh-skill-graft` 연동) 구현.
- **무의존성 보안 코어 (`dsh-acp-a2a/security`)**: `assertSafeOutboundUrlWithDns`(16진 IPv4-mapped IPv6 디코딩 포함), `${credential:REF}` 검증, 상수 시간 Bearer/HMAC-SHA256 인증 제공.

| 내보내기 경로 | 설명 |
| :--- | :--- |
| `dsh-acp-a2a` | `ctx.provide('acpA2a', service)`를 등록하는 Cordis 플러그인 진입점 |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 서버, 클라이언트, 제한형 태스크 스토어, SSE 유틸리티 |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON 세션 브리지 및 스킬 명령 알림 |
| `dsh-acp-a2a/security` | 비동기 DNS SSRF 가드, 자격 증명 참조 검증기, 상수 시간 인증 |

## 설정

| 키 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | AgentCard에 표시할 에이전트 이름 |
| `agentUrl` | `string` | 자동 생성 | AgentCard에 공개할 기본 URL |
| `bindHost` | `string` | `'127.0.0.1'` | A2A HTTP 서버 바인드 호스트 (기본 루프백 전용) |
| `bindPort` | `number` | `0` | 리슨 포트 (`0`이면 OS가 빈 포트 자동 할당) |
| `allowLoopbackOutbound` | `boolean` | `false` | `A2AClient`의 루프백 아웃바운드 허용 여부 (로컬 테스트용) |
| `allowedHosts` | `string[]` | `[]` | 선택적 아웃바운드 호스트 허용 목록 |
| `authCredentialRef` | `string` | `undefined` | 인바운드 인증 참조 (`${credential:REF}`만 허용, 평문 거부) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | 인바운드 인증 방식 |

## 보안 경계

1. **DNS 기반 아웃바운드 SSRF 방어**: `A2AClient`의 모든 AgentCard 탐색·RPC에 `assertSafeOutboundUrlWithDns`와 `redirect: 'error'`를 적용해 사설 IPv4/IPv6, 16진 `::ffff:xxxx:xxxx`, 클라우드 메타데이터 `169.254.169.254`, 비-HTTPS를 차단합니다.
2. **Fail-Closed 인바운드 인증**: `authCredentialRef` 또는 `policy.required === true` 설정 시 빈 시크릿이나 잘못된 서명을 `crypto.timingSafeEqual`로 거부합니다.
3. **평문 시크릿 금지**: 설정 단계에서 `${credential:REF}`만 허용하며 런타임에 `dsh-keyseam`으로 주입합니다.
4. **DoS 및 SSE 인젝션 방어**: `transitions`/`history`/`artifacts` 각 200건 상한, 크기 초과 시 스트림 중단 후 `413` 반환, SSE 필드에서 `\r`/`\n` 제거.

## FAQ 및 개발

**설정에 평문 Bearer 토큰을 직접 넣을 수 없는 이유는 무엇인가요?**
`cordis.patch.yml`이나 Git으로 키가 유출되는 것을 막기 위함입니다. `dsh-keyseam`에 저장 후 `${credential:REF}`를 사용하세요.

**기본적으로 외부 공개 포트가 열리나요?**
아니요. `bindHost` 기본값은 `127.0.0.1`입니다.

**로컬 개발 및 검증**:

```bash
npm test
node scripts/check-readme-sync.mjs
```

[Apache-2.0](LICENSE) 라이선스로 배포됩니다.
