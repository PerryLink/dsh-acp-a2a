# Changelog

All notable changes to `dsh-acp-a2a` are documented in this file.

## [Unreleased]

## [0.1.1] - 2026-12-31

### Changed
- Add npm Trusted Publishing (OIDC) publish workflow and repository metadata; publish with provenance.

## [0.1.0] - 2026-12-31

### Added
- Initial release of `dsh-acp-a2a` (bare npm package, zero third-party runtime dependencies, Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`).
- A2A v1.0.1 server (`/.well-known/agent-card.json`, `A2A-Version: 1.0`, `SendMessage`, `GetTask`, `CancelTask`, SSE `SendStreamingMessage`, `TASK_STATE_INPUT_REQUIRED`) and SSRF-guarded outbound `A2AClient`.
- ACP stdio NDJSON bridge (`initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, `session.commands.skill`).
- SSRF guard, `${credential:REF}` plaintext rejection, and timing-safe Bearer/HMAC verification.
