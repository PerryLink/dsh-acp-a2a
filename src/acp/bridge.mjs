/**
 * @module dsh-acp-a2a/acp/bridge
 * ACP (Agent Client Protocol, Zed stdio JSON-RPC 2.0) bridge with streaming session/update
 * and session.commands.skill integration for dsh-skill-graft.
 */

import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'

export const ACP_PROTOCOL_VERSION = 1

/**
 * Stateful ACP JSON-RPC 2.0 bridge supporting stdio NDJSON streams and direct programmatic dispatch.
 */
export class ACPBridge {
  /**
   * @param {{
   *   agentName?: string,
   *   agentVersion?: string,
   *   skillCommands?: Array<{ name: string, description?: string, inputHint?: string }>,
   *   onPrompt?: (ctx: {
   *     sessionId: string,
   *     prompt: any[],
   *     signal: AbortSignal,
   *     emitUpdate: (update: Record<string, any>) => void,
   *   }) => Promise<{ stopReason?: string } | void>,
   *   sendNotification?: (notification: Record<string, any>) => void,
   * }} [options]
   */
  constructor(options = {}) {
    this.agentName = options.agentName || 'DeepSeek Harness'
    this.agentVersion = options.agentVersion || '0.1.0'
    this.onPrompt = options.onPrompt
    this.sendNotification = options.sendNotification || (() => {})
    /** @type {Map<string, { id: string, cwd: string, mcpServers: any[], activeAbort: AbortController | null }>} */
    this.sessions = new Map()
    /** @type {Array<{ name: string, description: string, inputHint?: string }>} */
    this.skillCommands = []
    if (Array.isArray(options.skillCommands)) {
      this.registerSkillCommands(options.skillCommands)
    }
    this.initialized = false
  }

  /**
   * Registers or replaces slash skill commands advertised via ACP `session.commands.skill`.
   * @param {Array<{ name: string, description?: string, inputHint?: string }>} skills
   */
  registerSkillCommands(skills) {
    this.skillCommands = (skills || []).map((s) => ({
      name: String(s.name).replace(/^\/+/, ''),
      description: String(s.description || ''),
      ...(s.inputHint ? { inputHint: String(s.inputHint) } : {}),
    }))
    for (const session of this.sessions.values()) {
      this._notify('session/update', {
        sessionId: session.id,
        update: {
          sessionUpdate: 'available_commands_update',
          availableCommands: this.skillCommands,
        },
      })
    }
    return [...this.skillCommands]
  }

  _notify(method, params) {
    this.sendNotification({
      jsonrpc: '2.0',
      method,
      params,
    })
  }

  /**
   * Handles a single parsed JSON-RPC 2.0 request/notification.
   * @param {any} msg
   * @returns {Promise<Record<string, any> | null>}
   */
  async handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.method !== 'string') {
      return {
        jsonrpc: '2.0',
        id: msg?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC request' },
      }
    }

    const { id, method, params = {} } = msg
    const hasId = id !== undefined && id !== null

    try {
      if (method === 'initialize') {
        this.initialized = true
        const result = {
          protocolVersion: ACP_PROTOCOL_VERSION,
          agentInfo: {
            name: this.agentName,
            version: this.agentVersion,
          },
          agentCapabilities: {
            loadSession: false,
            promptCapabilities: {
              image: false,
              audio: false,
              embeddedContext: true,
            },
            sessionCommands: {
              skill: true,
            },
          },
        }
        return hasId ? { jsonrpc: '2.0', id, result } : null
      }

      if (method === 'session/new') {
        const sessionId = `acp_${randomUUID()}`
        const session = {
          id: sessionId,
          cwd: params.cwd || process.cwd(),
          mcpServers: Array.isArray(params.mcpServers) ? params.mcpServers : [],
          activeAbort: null,
        }
        this.sessions.set(sessionId, session)

        if (this.skillCommands.length > 0) {
          this._notify('session/update', {
            sessionId,
            update: {
              sessionUpdate: 'available_commands_update',
              availableCommands: this.skillCommands,
            },
          })
        }

        return hasId ? { jsonrpc: '2.0', id, result: { sessionId } } : null
      }

      if (method === 'session.commands.skill' || method === 'session/list_skills') {
        return hasId ? { jsonrpc: '2.0', id, result: { skills: [...this.skillCommands] } } : null
      }

      if (method === 'session/cancel') {
        const session = this.sessions.get(params.sessionId)
        if (session?.activeAbort) {
          session.activeAbort.abort(new Error('ACP session cancelled by client'))
        }
        return hasId ? { jsonrpc: '2.0', id, result: { cancelled: Boolean(session) } } : null
      }

      if (method === 'session/prompt') {
        const session = this.sessions.get(params.sessionId)
        if (!session) {
          return hasId
            ? { jsonrpc: '2.0', id, error: { code: -32002, message: `Unknown ACP session: ${params.sessionId}` } }
            : null
        }

        const controller = new AbortController()
        session.activeAbort = controller
        const prompt = Array.isArray(params.prompt) ? params.prompt : []

        const emitUpdate = (update) => {
          this._notify('session/update', {
            sessionId: session.id,
            update,
          })
        }

        try {
          if (this.onPrompt) {
            const out = await this.onPrompt({
              sessionId: session.id,
              prompt,
              signal: controller.signal,
              emitUpdate,
            })
            const stopReason = controller.signal.aborted ? 'cancelled' : out?.stopReason || 'end_turn'
            return hasId ? { jsonrpc: '2.0', id, result: { stopReason } } : null
          }

          // Default echo handler when no runtime delegate is attached
          const text = prompt.map((p) => p.text || '').join(' ').trim()
          emitUpdate({
            sessionUpdate: 'agent_message_chunk',
            content: { type: 'text', text: `[${this.agentName}] ${text}` },
          })
          return hasId ? { jsonrpc: '2.0', id, result: { stopReason: 'end_turn' } } : null
        } finally {
          if (session.activeAbort === controller) {
            session.activeAbort = null
          }
        }
      }

      return hasId
        ? { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }
        : null
    } catch (err) {
      return hasId
        ? { jsonrpc: '2.0', id, error: { code: -32603, message: err.message } }
        : null
    }
  }

  /**
   * Attaches NDJSON stdio (or arbitrary Readable/Writable) streams to this ACP bridge.
   * @param {import('node:stream').Readable} readable
   * @param {import('node:stream').Writable} writable
   * @returns {() => void} dispose function
   */
  attachStreams(readable, writable) {
    const prevNotify = this.sendNotification
    this.sendNotification = (payload) => {
      if (!writable.destroyed) {
        writable.write(`${JSON.stringify(payload)}\n`)
      }
    }

    const rl = createInterface({ input: readable, crlfDelay: Infinity })
    rl.on('line', (line) => {
      const trimmed = line.trim()
      if (!trimmed) return
      let parsed
      try {
        parsed = JSON.parse(trimmed)
      } catch {
        if (!writable.destroyed) {
          writable.write(
            `${JSON.stringify({
              jsonrpc: '2.0',
              id: null,
              error: { code: -32700, message: 'Parse error' },
            })}\n`
          )
        }
        return
      }
      void this.handleMessage(parsed).then((response) => {
        if (response && !writable.destroyed) {
          writable.write(`${JSON.stringify(response)}\n`)
        }
      })
    })

    return () => {
      rl.close()
      this.sendNotification = prevNotify
      for (const session of this.sessions.values()) {
        session.activeAbort?.abort()
      }
    }
  }
}
