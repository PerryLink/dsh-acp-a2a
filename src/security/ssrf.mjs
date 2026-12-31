/**
 * @module dsh-acp-a2a/security/ssrf
 * SSRF guard, credential reference enforcement, and timing-safe Bearer/HMAC auth.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'
import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'

const CREDENTIAL_REF_RE = /^\$\{credential:[A-Za-z0-9._:/-]+\}$/

/**
 * Checks whether an IPv4 address belongs to private, loopback, link-local, or reserved space.
 * @param {string} ip
 * @returns {{ blocked: boolean, reason?: string, isLoopback?: boolean }}
 */
function classifyIpv4(ip) {
  const parts = ip.split('.').map((n) => Number(n))
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return { blocked: true, reason: 'invalid-ipv4' }
  }
  const [a, b] = parts
  if (a === 127) return { blocked: true, reason: 'loopback', isLoopback: true }
  if (a === 0) return { blocked: true, reason: 'unspecified' }
  if (a === 10) return { blocked: true, reason: 'private-10/8' }
  if (a === 172 && b >= 16 && b <= 31) return { blocked: true, reason: 'private-172.16/12' }
  if (a === 192 && b === 168) return { blocked: true, reason: 'private-192.168/16' }
  if (a === 169 && b === 254) return { blocked: true, reason: 'link-local-or-metadata' }
  if (a === 100 && b >= 64 && b <= 127) return { blocked: true, reason: 'cgnat-100.64/10' }
  if (a >= 224) return { blocked: true, reason: 'multicast-or-reserved' }
  return { blocked: false }
}

/**
 * Checks whether an IPv6 address is loopback, unique-local, link-local, or IPv4-mapped private.
 * @param {string} rawIp
 * @returns {{ blocked: boolean, reason?: string, isLoopback?: boolean }}
 */
function classifyIpv6(rawIp) {
  const ip = rawIp.toLowerCase().replace(/^\[|\]$/g, '')
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') {
    return { blocked: true, reason: 'loopback', isLoopback: true }
  }
  if (ip === '::' || ip === '0:0:0:0:0:0:0:0') {
    return { blocked: true, reason: 'unspecified' }
  }
  if (ip.startsWith('fc') || ip.startsWith('fd')) {
    return { blocked: true, reason: 'unique-local-fc00/7' }
  }
  if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
    return { blocked: true, reason: 'link-local-fe80/10' }
  }
  const v4Mapped = ip.match(/^(?:::|0:0:0:0:0:)ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (v4Mapped) {
    return classifyIpv4(v4Mapped[1])
  }
  const v4HexMapped = ip.match(/^(?:::|0:0:0:0:0:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (v4HexMapped) {
    const hi = Number.parseInt(v4HexMapped[1], 16)
    const lo = Number.parseInt(v4HexMapped[2], 16)
    return classifyIpv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`)
  }
  return { blocked: false }
}

/**
 * Validates an outbound A2A URL against SSRF rules.
 * Blocks private/link-local/metadata IPs and non-HTTPS URLs unless explicitly allowed for loopback dev.
 * @param {string} rawUrl
 * @param {{ allowLoopback?: boolean, allowedHosts?: string[] }} [options]
 * @returns {URL}
 */
export function assertSafeOutboundUrl(rawUrl, options = {}) {
  const allowLoopback = options.allowLoopback === true
  const allowedHosts = new Set((options.allowedHosts || []).map((h) => h.toLowerCase()))

  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error(`SSRF blocked: invalid URL "${rawUrl}"`)
  }

  if (parsed.username || parsed.password) {
    throw new Error('SSRF blocked: URL credentials are not permitted')
  }

  const hostname = parsed.hostname.toLowerCase()
  const bareHost = hostname.replace(/^\[|\]$/g, '')
  const isLocalName =
    bareHost === 'localhost' || bareHost.endsWith('.localhost') || bareHost === '127.0.0.1' || bareHost === '::1'

  if (parsed.protocol !== 'https:') {
    const allowedHttpLoopback = parsed.protocol === 'http:' && allowLoopback && isLocalName
    if (!allowedHttpLoopback) {
      throw new Error(`SSRF blocked: unsupported protocol "${parsed.protocol}" (HTTPS required)`)
    }
  }

  if (allowedHosts.has(bareHost)) {
    return parsed
  }

  if (bareHost === 'localhost' || bareHost.endsWith('.localhost') || bareHost.endsWith('.local')) {
    if (allowLoopback && (bareHost === 'localhost' || bareHost.endsWith('.localhost'))) {
      return parsed
    }
    throw new Error(`SSRF blocked: loopback/local hostname "${bareHost}" is not allowed`)
  }

  const ipVersion = isIP(bareHost)
  if (ipVersion === 4) {
    const res = classifyIpv4(bareHost)
    if (res.blocked && !(allowLoopback && res.isLoopback)) {
      throw new Error(`SSRF blocked: IPv4 "${bareHost}" (${res.reason})`)
    }
  } else if (ipVersion === 6) {
    const res = classifyIpv6(bareHost)
    if (res.blocked && !(allowLoopback && res.isLoopback)) {
      throw new Error(`SSRF blocked: IPv6 "${bareHost}" (${res.reason})`)
    }
  }

  return parsed
}

/**
 * Async SSRF check that also resolves DNS records and validates every resolved IP
 * against private, loopback, link-local, and metadata ranges.
 * @param {string} rawUrl
 * @param {{ allowLoopback?: boolean, allowedHosts?: string[] }} [options]
 * @returns {Promise<URL>}
 */
export async function assertSafeOutboundUrlWithDns(rawUrl, options = {}) {
  const parsed = assertSafeOutboundUrl(rawUrl, options)
  const allowLoopback = options.allowLoopback === true
  const allowedHosts = new Set((options.allowedHosts || []).map((h) => h.toLowerCase()))
  const bareHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (allowedHosts.has(bareHost) || isIP(bareHost) !== 0) {
    return parsed
  }
  let records
  try {
    records = await dnsLookup(bareHost, { all: true })
  } catch (err) {
    if (err?.code === 'ENOTFOUND' || err?.code === 'EAI_AGAIN') {
      return parsed
    }
    throw err
  }
  for (const rec of records) {
    const res = rec.family === 6 ? classifyIpv6(rec.address) : classifyIpv4(rec.address)
    if (res.blocked && !(allowLoopback && res.isLoopback)) {
      throw new Error(`SSRF blocked: DNS for "${bareHost}" resolved to ${rec.address} (${res.reason})`)
    }
  }
  return parsed
}

/**
 * Ensures any configured credential value uses `${credential:REF}` instead of a plaintext secret.
 * @param {string | undefined | null} value
 * @returns {boolean}
 */
export function isCredentialRef(value) {
  return typeof value === 'string' && CREDENTIAL_REF_RE.test(value.trim())
}

/**
 * Guards against storing raw plaintext tokens in plugin config.
 * @param {string | undefined | null} value
 * @param {string} [fieldName]
 */
export function assertCredentialRefOrEmpty(value, fieldName = 'authCredentialRef') {
  if (value === undefined || value === null || value === '') return
  if (!isCredentialRef(value)) {
    throw new Error(
      `Security policy violation: "${fieldName}" must be a \${credential:REF} reference (plaintext secrets are rejected)`
    )
  }
}

/**
 * Constant-time string comparison.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Computes an HMAC-SHA256 hex digest for request body signing.
 * @param {string} secret
 * @param {string} payload
 * @returns {string}
 */
export function signHmacSha256(secret, payload) {
  return createHmac('sha256', secret).update(payload, 'utf8').digest('hex')
}

/**
 * Verifies inbound Bearer token or `x-dsh-signature: sha256=<hex>` HMAC signature.
 * @param {{ authorization?: string, signature?: string, rawBody?: string }} reqInfo
 * @param {{ secret?: string, mode?: 'bearer' | 'hmac' | 'either' }} policy
 * @returns {{ ok: boolean, reason?: string }}
 */
export function verifyInboundAuth(reqInfo, policy = {}) {
  const secret = policy.secret
  if (!secret) {
    if (policy.required === true) {
      return { ok: false, reason: 'missing-auth-secret' }
    }
    return { ok: true }
  }
  const mode = policy.mode || 'either'

  const authHeader = reqInfo.authorization || ''
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i)
  const bearerOk = bearerMatch ? safeEqual(bearerMatch[1].trim(), secret) : false

  const sigHeader = reqInfo.signature || ''
  const sigMatch = sigHeader.match(/^sha256=([0-9a-f]{64})$/i)
  const expectedSig = sigMatch ? signHmacSha256(secret, reqInfo.rawBody || '') : ''
  const hmacOk = sigMatch ? safeEqual(sigMatch[1].toLowerCase(), expectedSig) : false

  if (mode === 'bearer') return bearerOk ? { ok: true } : { ok: false, reason: 'invalid-bearer' }
  if (mode === 'hmac') return hmacOk ? { ok: true } : { ok: false, reason: 'invalid-hmac' }
  return bearerOk || hmacOk ? { ok: true } : { ok: false, reason: 'unauthorized' }
}
