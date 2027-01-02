# Changelog

All notable changes to `dsh-acp-a2a` are documented in this file.

## [Unreleased]

## [0.1.3] - 2027-01-02

- Docs: standardize the 11-language READMEs, market docs, and documentation gate.
- Release: patch version bump.

## [0.1.2] - 2026-12-31

### Security

- Enforce DNS-resolved SSRF checks (including hex IPv4-mapped IPv6), fail-closed inbound auth, and bounded task history/transitions/artifacts.
- Strip CR/LF from SSE fields and fix the request-body overflow race.

### Changed

- Expose `acpA2a` via `ctx.provide` and require credentials when `authCredentialRef` is configured.
- Standardize 11-language READMEs, add dual-theme SVGs, and add the README sync gate.

## [0.1.1] - 2026-12-31

### Changed
- Add npm Trusted Publishing (OIDC) publish workflow and repository metadata; publish with provenance.

## [0.1.0] - 2026-12-31

### Added
- Initial release of `dsh-acp-a2a` (bare npm package, zero third-party runtime dependencies, Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`).
- A2A v1.0.1 server (`/.well-known/agent-card.json`, `A2A-Version: 1.0`, `SendMessage`, `GetTask`, `CancelTask`, SSE `SendStreamingMessage`, `TASK_STATE_INPUT_REQUIRED`) and SSRF-guarded outbound `A2AClient`.
- ACP stdio NDJSON bridge (`initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, `session.commands.skill`).
- SSRF guard, `${credential:REF}` plaintext rejection, and timing-safe Bearer/HMAC verification.
