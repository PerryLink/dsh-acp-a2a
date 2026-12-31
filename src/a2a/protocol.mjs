/**
 * @module dsh-acp-a2a/a2a/protocol
 * A2A v1.0.1 (Linux Foundation Agent-to-Agent) Server, Task Store, SSE formatter, and SSRF-guarded Client.
 */

import { randomUUID } from 'node:crypto'
import { assertSafeOutboundUrl, assertSafeOutboundUrlWithDns, verifyInboundAuth } from '../security/ssrf.mjs'

export const A2A_VERSION = '1.0'
export const AGENT_CARD_PATH = '/.well-known/agent-card.json'

export const TASK_STATES = Object.freeze({
  SUBMITTED: 'TASK_STATE_SUBMITTED',
  WORKING: 'TASK_STATE_WORKING',
  INPUT_REQUIRED: 'TASK_STATE_INPUT_REQUIRED',
  COMPLETED: 'TASK_STATE_COMPLETED',
  CANCELED: 'TASK_STATE_CANCELED',
  FAILED: 'TASK_STATE_FAILED',
})

/**
 * Builds a spec-compliant A2A v1.0.1 AgentCard.
 * @param {{
 *   name: string,
 *   description?: string,
 *   url: string,
 *   version?: string,
 *   streaming?: boolean,
 *   pushNotifications?: boolean,
 *   stateTransitionHistory?: boolean,
 *   skills?: Array<{ id: string, name: string, description?: string, tags?: string[] }>,
 *   authentication?: { schemes: string[] },
 * }} options
 */
export function buildAgentCard(options) {
  if (!options?.name || !options?.url) {
    throw new Error('buildAgentCard requires "name" and "url"')
  }
  return {
    name: options.name,
    description: options.description ?? 'DeepSeek Harness A2A v1.0.1 Agent',
    url: options.url,
    version: options.version ?? '0.1.0',
    protocolVersion: A2A_VERSION,
    capabilities: {
      streaming: options.streaming !== false,
      pushNotifications: options.pushNotifications === true,
      stateTransitionHistory: options.stateTransitionHistory !== false,
    },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    skills: Array.isArray(options.skills) ? options.skills : [],
    ...(options.authentication ? { authentication: options.authentication } : {}),
  }
}

/**
 * Validates a discovered remote AgentCard payload.
 * @param {any} card
 */
export function validateAgentCard(card) {
  const errors = []
  if (!card || typeof card !== 'object') {
    return { valid: false, errors: ['AgentCard must be a JSON object'] }
  }
  if (typeof card.name !== 'string' || !card.name.trim()) errors.push('Missing or invalid "name"')
  if (typeof card.url !== 'string' || !card.url.trim()) errors.push('Missing or invalid "url"')
  if (card.protocolVersion && !String(card.protocolVersion).startsWith('1.')) {
    errors.push(`Unsupported A2A protocolVersion "${card.protocolVersion}" (expected 1.x)`)
  }
  return { valid: errors.length === 0, errors }
}

/**
 * Formats an SSE frame for A2A streaming events.
 * @param {string} eventType
 * @param {unknown} data
 * @returns {string}
 */
export function formatSseEvent(eventType, data) {
  const safeType = String(eventType ?? 'message').replace(/[\r\n]+/g, ' ').trim() || 'message'
  return `event: ${safeType}\ndata: ${JSON.stringify(data)}\n\n`
}

/**
 * Bounded in-memory A2A Task state machine with state transition history and artifacts.
 */
export class A2ATaskStore {
  /**
   * @param {{ maxTasks?: number }} [options]
   */
  constructor(options = {}) {
    this.maxTasks = Math.max(10, Number(options.maxTasks) || 500)
    /** @type {Map<string, any>} */
    this.tasks = new Map()
  }

  /**
   * @param {{ taskId?: string, contextId?: string, message?: any }} [init]
   */
  createTask(init = {}) {
    if (this.tasks.size >= this.maxTasks) {
      const oldestKey = this.tasks.keys().next().value
      if (oldestKey) this.tasks.delete(oldestKey)
    }
    const id = init.taskId || `task_${randomUUID()}`
    const contextId = init.contextId || `ctx_${randomUUID()}`
    const now = new Date().toISOString()
    const task = {
      id,
      contextId,
      status: {
        state: TASK_STATES.SUBMITTED,
        timestamp: now,
      },
      history: init.message ? [init.message] : [],
      artifacts: [],
      transitions: [{ state: TASK_STATES.SUBMITTED, timestamp: now }],
    }
    this.tasks.set(id, task)
    return structuredClone(task)
  }

  getTask(taskId) {
    const t = this.tasks.get(taskId)
    return t ? structuredClone(t) : null
  }

  updateStatus(taskId, state, message) {
    const t = this.tasks.get(taskId)
    if (!t) throw new Error(`Task not found: ${taskId}`)
    const now = new Date().toISOString()
    t.status = { state, timestamp: now, ...(message ? { message } : {}) }
    if (t.transitions.length >= 200) t.transitions.shift()
    t.transitions.push({ state, timestamp: now })
    if (message) {
      if (t.history.length >= 200) t.history.shift()
      t.history.push(message)
    }
    return structuredClone(t)
  }

  appendArtifact(taskId, artifact) {
    const t = this.tasks.get(taskId)
    if (!t) throw new Error(`Task not found: ${taskId}`)
    const item = {
      artifactId: artifact.artifactId || `art_${randomUUID()}`,
      name: artifact.name || 'output',
      parts: Array.isArray(artifact.parts) ? artifact.parts : [{ kind: 'text', text: String(artifact.text ?? '') }],
      ...(artifact.metadata ? { metadata: artifact.metadata } : {}),
    }
    if (t.artifacts.length >= 200) t.artifacts.shift()
    t.artifacts.push(item)
    return structuredClone(item)
  }

  cancelTask(taskId) {
    const t = this.tasks.get(taskId)
    if (!t) return null
    if (t.status.state === TASK_STATES.COMPLETED || t.status.state === TASK_STATES.FAILED) {
      return structuredClone(t)
    }
    return this.updateStatus(taskId, TASK_STATES.CANCELED)
  }
}

/**
 * Reads full UTF-8 body from a Node IncomingMessage with a byte limit.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} [maxBytes]
 * @returns {Promise<string>}
 */
function readRequestBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    let settled = false
    req.on('data', (chunk) => {
      if (settled) return
      total += chunk.length
      if (total > maxBytes) {
        settled = true
        req.pause()
        reject(new Error('Payload too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    req.on('error', (err) => {
      if (settled) return
      settled = true
      reject(err)
    })
  })
}

function sendJson(res, statusCode, body) {
  const text = JSON.stringify(body)
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'a2a-version': A2A_VERSION,
  })
  res.end(text)
}

/**
 * Creates a Node `http.RequestListener` implementing A2A v1.0.1 discovery + JSON-RPC 2.0 + SSE.
 * @param {{
 *   card: ReturnType<typeof buildAgentCard>,
 *   store?: A2ATaskStore,
 *   onMessage?: (ctx: {
 *     task: any,
 *     message: any,
 *     emitArtifact: (artifact: any) => void,
 *     requireInput: (promptText: string) => void,
 *   }) => Promise<{ text?: string, state?: string, artifact?: any } | void>,
 *   auth?: { getSecret?: () => Promise<string | undefined> | string | undefined, mode?: 'bearer' | 'hmac' | 'either' },
 *   requireVersionHeader?: boolean,
 * }} options
 */
export function createA2AServerHandler(options) {
  const store = options.store || new A2ATaskStore()
  const requireVersionHeader = options.requireVersionHeader !== false

  return async function a2aRequestHandler(req, res) {
    const urlPath = (req.url || '/').split('?')[0]

    // 1. Public AgentCard discovery
    if (req.method === 'GET' && urlPath === AGENT_CARD_PATH) {
      return sendJson(res, 200, options.card)
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Method not allowed; use GET /.well-known/agent-card.json or POST /' },
      })
    }

    // 2. Enforce A2A-Version: 1.0 header
    const versionHeader = String(req.headers['a2a-version'] || '').trim()
    if (requireVersionHeader && !versionHeader.startsWith('1.')) {
      return sendJson(res, 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Missing or unsupported A2A-Version header (expected 1.0)' },
      })
    }

    let rawBody
    try {
      rawBody = await readRequestBody(req)
    } catch (err) {
      return sendJson(res, 413, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: err.message },
      })
    }

    // 3. Optional Bearer/HMAC auth (fail-closed when auth is configured)
    if (options.auth?.getSecret) {
      const secret = await options.auth.getSecret()
      const authRes = verifyInboundAuth(
        {
          authorization: String(req.headers.authorization || ''),
          signature: String(req.headers['x-dsh-signature'] || ''),
          rawBody,
        },
        { secret, mode: options.auth.mode || 'either', required: options.auth.required !== false }
      )
      if (!authRes.ok) {
        return sendJson(res, 401, {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32001, message: `Unauthorized (${authRes.reason})` },
        })
      }
    }

    let rpc
    try {
      rpc = JSON.parse(rawBody)
    } catch {
      return sendJson(res, 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON' },
      })
    }

    const id = rpc?.id ?? null
    const method = rpc?.method
    const params = rpc?.params || {}

    if (method === 'GetTask' || method === 'tasks/get') {
      const task = store.getTask(params.id || params.taskId)
      if (!task) {
        return sendJson(res, 404, {
          jsonrpc: '2.0',
          id,
          error: { code: -32002, message: `Task not found: ${params.id || params.taskId}` },
        })
      }
      return sendJson(res, 200, { jsonrpc: '2.0', id, result: task })
    }

    if (method === 'CancelTask' || method === 'tasks/cancel') {
      const task = store.cancelTask(params.id || params.taskId)
      if (!task) {
        return sendJson(res, 404, {
          jsonrpc: '2.0',
          id,
          error: { code: -32002, message: `Task not found: ${params.id || params.taskId}` },
        })
      }
      return sendJson(res, 200, { jsonrpc: '2.0', id, result: task })
    }

    if (method === 'SendMessage' || method === 'message/send' || method === 'SendStreamingMessage' || method === 'message/stream') {
      const isStream = method === 'SendStreamingMessage' || method === 'message/stream'
      const incomingMsg = params.message || {
        role: 'user',
        parts: [{ kind: 'text', text: String(params.text ?? '') }],
      }

      let task = params.taskId ? store.getTask(params.taskId) : null
      if (!task) {
        task = store.createTask({
          taskId: params.taskId,
          contextId: params.contextId,
          message: incomingMsg,
        })
      } else {
        store.updateStatus(task.id, TASK_STATES.WORKING, incomingMsg)
      }

      task = store.updateStatus(task.id, TASK_STATES.WORKING)

      if (isStream) {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'a2a-version': A2A_VERSION,
        })
        res.write(
          formatSseEvent('TaskStatusUpdateEvent', {
            jsonrpc: '2.0',
            id,
            result: { taskId: task.id, contextId: task.contextId, status: task.status, final: false },
          })
        )
      }

      let inputRequiredPrompt = null
      const emitArtifact = (artifact) => {
        const stored = store.appendArtifact(task.id, artifact)
        if (isStream) {
          res.write(
            formatSseEvent('TaskArtifactUpdateEvent', {
              jsonrpc: '2.0',
              id,
              result: { taskId: task.id, contextId: task.contextId, artifact: stored },
            })
          )
        }
      }
      const requireInput = (promptText) => {
        inputRequiredPrompt = promptText
      }

      try {
        const outcome = options.onMessage
          ? await options.onMessage({ task, message: incomingMsg, emitArtifact, requireInput })
          : {
              text: `Echo from ${options.card.name}: ${
                incomingMsg.parts?.map((p) => p.text || '').join(' ') || ''
              }`.trim(),
            }

        if (outcome?.artifact) {
          emitArtifact(outcome.artifact)
        } else if (outcome?.text && !inputRequiredPrompt) {
          emitArtifact({ name: 'response', parts: [{ kind: 'text', text: outcome.text }] })
        }

        if (inputRequiredPrompt || outcome?.state === TASK_STATES.INPUT_REQUIRED) {
          const promptMsg = {
            role: 'agent',
            parts: [{ kind: 'text', text: inputRequiredPrompt || outcome?.text || 'Additional input required' }],
          }
          task = store.updateStatus(task.id, TASK_STATES.INPUT_REQUIRED, promptMsg)
        } else {
          task = store.updateStatus(task.id, outcome?.state || TASK_STATES.COMPLETED)
        }

        if (isStream) {
          res.write(
            formatSseEvent('TaskStatusUpdateEvent', {
              jsonrpc: '2.0',
              id,
              result: { taskId: task.id, contextId: task.contextId, status: task.status, final: true },
            })
          )
          res.end()
          return
        }
        return sendJson(res, 200, { jsonrpc: '2.0', id, result: task })
      } catch (err) {
        task = store.updateStatus(task.id, TASK_STATES.FAILED, {
          role: 'agent',
          parts: [{ kind: 'text', text: err.message }],
        })
        if (isStream) {
          res.write(
            formatSseEvent('TaskStatusUpdateEvent', {
              jsonrpc: '2.0',
              id,
              result: { taskId: task.id, contextId: task.contextId, status: task.status, final: true },
            })
          )
          res.end()
          return
        }
        return sendJson(res, 500, {
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: err.message },
        })
      }
    }

    return sendJson(res, 404, {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    })
  }
}

/**
 * Outbound SSRF-guarded A2A v1.0.1 Client.
 */
export class A2AClient {
  /**
   * @param {{
   *   allowLoopback?: boolean,
   *   allowedHosts?: string[],
   *   fetchImpl?: typeof fetch,
   *   resolveCredential?: (ref: string) => Promise<string | undefined>,
   * }} [options]
   */
  constructor(options = {}) {
    this.allowLoopback = options.allowLoopback === true
    this.allowedHosts = options.allowedHosts || []
    this.fetchImpl = options.fetchImpl || globalThis.fetch
    this.resolveCredential = options.resolveCredential
  }

  /**
   * Discovers a remote agent's AgentCard at `/.well-known/agent-card.json`.
   * @param {string} baseUrl
   */
  async discoverAgentCard(baseUrl) {
    const safeBase = await assertSafeOutboundUrlWithDns(baseUrl, {
      allowLoopback: this.allowLoopback,
      allowedHosts: this.allowedHosts,
    })
    const cardUrl = new URL(AGENT_CARD_PATH, safeBase).toString()
    await assertSafeOutboundUrlWithDns(cardUrl, {
      allowLoopback: this.allowLoopback,
      allowedHosts: this.allowedHosts,
    })

    const res = await this.fetchImpl(cardUrl, {
      method: 'GET',
      redirect: 'error',
      headers: {
        accept: 'application/json',
        'a2a-version': A2A_VERSION,
      },
    })
    if (!res.ok) {
      throw new Error(`Failed to fetch AgentCard (${res.status}) from ${cardUrl}`)
    }
    const card = await res.json()
    const check = validateAgentCard(card)
    if (!check.valid) {
      throw new Error(`Invalid AgentCard: ${check.errors.join('; ')}`)
    }
    return card
  }

  /**
   * Sends a JSON-RPC 2.0 request to an A2A endpoint.
   * @param {string} endpointUrl
   * @param {string} method
   * @param {Record<string, any>} params
   * @param {{ credentialRef?: string }} [opts]
   */
  async rpcCall(endpointUrl, method, params, opts = {}) {
    const safeUrl = await assertSafeOutboundUrlWithDns(endpointUrl, {
      allowLoopback: this.allowLoopback,
      allowedHosts: this.allowedHosts,
    })

    const headers = {
      'content-type': 'application/json',
      'a2a-version': A2A_VERSION,
    }
    if (opts.credentialRef && this.resolveCredential) {
      const token = await this.resolveCredential(opts.credentialRef)
      if (token) headers.authorization = `Bearer ${token}`
    }

    const res = await this.fetchImpl(safeUrl.toString(), {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: randomUUID(),
        method,
        params,
      }),
    })
    const payload = await res.json()
    if (payload.error) {
      throw new Error(`A2A RPC error (${payload.error.code}): ${payload.error.message}`)
    }
    return payload.result
  }

  sendMessage(endpointUrl, params, opts) {
    return this.rpcCall(endpointUrl, 'SendMessage', params, opts)
  }

  getTask(endpointUrl, taskId, opts) {
    return this.rpcCall(endpointUrl, 'GetTask', { id: taskId }, opts)
  }

  cancelTask(endpointUrl, taskId, opts) {
    return this.rpcCall(endpointUrl, 'CancelTask', { id: taskId }, opts)
  }
}
