/**
 * @module dsh-acp-a2a
 * Cordis plugin entry point bridging ACP (Zed stdio JSON-RPC) and A2A v1.0.1
 * for DeepSeek Harness with SSRF protection and ${credential:REF} enforcement.
 */

import { createServer } from 'node:http'
import {
  A2A_VERSION,
  AGENT_CARD_PATH,
  TASK_STATES,
  A2ATaskStore,
  A2AClient,
  buildAgentCard,
  validateAgentCard,
  formatSseEvent,
  createA2AServerHandler,
} from './a2a/protocol.mjs'
import { ACP_PROTOCOL_VERSION, ACPBridge } from './acp/bridge.mjs'
import {
  assertSafeOutboundUrl,
  isCredentialRef,
  assertCredentialRefOrEmpty,
  safeEqual,
  signHmacSha256,
  verifyInboundAuth,
} from './security/ssrf.mjs'

export const name = 'dsh-acp-a2a'
export const inject = { optional: ['keyseam', 'skillGraft'] }

/**
 * Cordis plugin entry point.
 * @param {any} ctx
 * @param {{
 *   agentName?: string,
 *   agentDescription?: string,
 *   agentUrl?: string,
 *   agentVersion?: string,
 *   bindHost?: string,
 *   bindPort?: number,
 *   allowLoopbackOutbound?: boolean,
 *   allowedHosts?: string[],
 *   authCredentialRef?: string,
 *   authMode?: 'bearer' | 'hmac' | 'either',
 *   skills?: Array<{ id: string, name: string, description?: string, tags?: string[] }>,
 *   onA2AMessage?: Parameters<typeof createA2AServerHandler>[0]['onMessage'],
 *   onAcpPrompt?: ConstructorParameters<typeof ACPBridge>[0]['onPrompt'],
 *   resolveCredential?: (ref: string) => Promise<string | undefined>,
 * }} [config]
 */
export function apply(ctx, config = {}) {
  assertCredentialRefOrEmpty(config.authCredentialRef, 'authCredentialRef')

  const store = new A2ATaskStore()
  /** @type {Set<import('node:http').Server>} */
  const servers = new Set()
  /** @type {Set<() => void>} */
  const disposers = new Set()

  async function resolveCredentialRef(ref) {
    if (!ref) return undefined
    assertCredentialRefOrEmpty(ref, 'credentialRef')
    if (typeof config.resolveCredential === 'function') {
      return config.resolveCredential(ref)
    }
    const keyseam = typeof ctx?.get === 'function' ? ctx.get('keyseam') : ctx?.keyseam
    if (typeof keyseam?.hydrateRef === 'function') {
      const res = await keyseam.hydrateRef({ ref, confirmed: true })
      return res?.value
    }
    return undefined
  }

  const client = new A2AClient({
    allowLoopback: config.allowLoopbackOutbound === true,
    allowedHosts: config.allowedHosts || [],
    resolveCredential: resolveCredentialRef,
  })

  let agentCard = buildAgentCard({
    name: config.agentName || 'DeepSeek Harness',
    description: config.agentDescription || 'DeepSeek Harness runtime exposed via ACP stdio and A2A v1.0.1',
    url: config.agentUrl || `http://${config.bindHost || '127.0.0.1'}:${config.bindPort || 0}`,
    version: config.agentVersion || '0.1.0',
    skills: config.skills || [],
    ...(config.authCredentialRef ? { authentication: { schemes: ['Bearer', 'HMAC-SHA256'] } } : {}),
  })

  const service = {
    getAgentCard() {
      return structuredClone(agentCard)
    },
    getTaskStore() {
      return store
    },
    createHttpHandler(overrides = {}) {
      return createA2AServerHandler({
        card: overrides.card || agentCard,
        store,
        onMessage: overrides.onMessage || config.onA2AMessage,
        auth: config.authCredentialRef
          ? {
              getSecret: () => resolveCredentialRef(config.authCredentialRef),
              mode: config.authMode || 'either',
              required: true,
            }
          : overrides.auth,
      })
    },
    async startHttpServer(overrides = {}) {
      const host = overrides.host || config.bindHost || '127.0.0.1'
      const port = overrides.port ?? config.bindPort ?? 0
      const handler = service.createHttpHandler(overrides)
      const server = createServer(handler)
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, host, resolve)
      })
      const addr = server.address()
      const actualPort = typeof addr === 'object' && addr ? addr.port : port
      const url = `http://${host}:${actualPort}`
      agentCard = { ...agentCard, url }
      servers.add(server)
      return {
        server,
        url,
        port: actualPort,
        close: () =>
          new Promise((resolve) => {
            servers.delete(server)
            server.close(() => resolve())
          }),
      }
    },
    discoverRemoteAgent(baseUrl) {
      return client.discoverAgentCard(baseUrl)
    },
    sendRemoteMessage(endpointUrl, params, opts) {
      return client.sendMessage(endpointUrl, params, opts)
    },
    getRemoteTask(endpointUrl, taskId, opts) {
      return client.getTask(endpointUrl, taskId, opts)
    },
    cancelRemoteTask(endpointUrl, taskId, opts) {
      return client.cancelTask(endpointUrl, taskId, opts)
    },
    createAcpBridge(overrides = {}) {
      const bridge = new ACPBridge({
        agentName: config.agentName || 'DeepSeek Harness',
        agentVersion: config.agentVersion || '0.1.0',
        skillCommands: overrides.skillCommands || [],
        onPrompt: overrides.onPrompt || config.onAcpPrompt,
        sendNotification: overrides.sendNotification,
      })
      return bridge
    },
    trackDisposer(fn) {
      if (typeof fn === 'function') disposers.add(fn)
    },
    async dispose() {
      for (const fn of disposers) {
        try {
          fn()
        } catch {
          // ignore teardown errors
        }
      }
      disposers.clear()
      await Promise.all(
        [...servers].map(
          (srv) =>
            new Promise((resolve) => {
              srv.close(() => resolve())
            })
        )
      )
      servers.clear()
    },
  }

  if (typeof ctx?.provide === 'function') {
    try {
      ctx.provide('acpA2a', service)
    } catch {
      // Service may already be provided
    }
  }

  if (typeof ctx?.effect === 'function') {
    ctx.effect(() => () => void service.dispose(), 'dsh-acp-a2a: runtime')
  }

  return service
}

export {
  A2A_VERSION,
  AGENT_CARD_PATH,
  TASK_STATES,
  A2ATaskStore,
  A2AClient,
  buildAgentCard,
  validateAgentCard,
  formatSseEvent,
  createA2AServerHandler,
  ACP_PROTOCOL_VERSION,
  ACPBridge,
  assertSafeOutboundUrl,
  isCredentialRef,
  assertCredentialRefOrEmpty,
  safeEqual,
  signHmacSha256,
  verifyInboundAuth,
}
