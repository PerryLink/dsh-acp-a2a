export declare const name: 'dsh-acp-a2a'
export declare const inject: { readonly optional: readonly ['keyseam', 'skillGraft'] }

export declare const A2A_VERSION: '1.0'
export declare const AGENT_CARD_PATH: '/.well-known/agent-card.json'
export declare const ACP_PROTOCOL_VERSION: 1

export declare const TASK_STATES: Readonly<{
  SUBMITTED: 'TASK_STATE_SUBMITTED'
  WORKING: 'TASK_STATE_WORKING'
  INPUT_REQUIRED: 'TASK_STATE_INPUT_REQUIRED'
  COMPLETED: 'TASK_STATE_COMPLETED'
  CANCELED: 'TASK_STATE_CANCELED'
  FAILED: 'TASK_STATE_FAILED'
}>

export interface A2ASkillDescriptor {
  id: string
  name: string
  description?: string
  tags?: string[]
}

export interface AgentCard {
  name: string
  description: string
  url: string
  version: string
  protocolVersion: string
  capabilities: {
    streaming: boolean
    pushNotifications: boolean
    stateTransitionHistory: boolean
  }
  defaultInputModes: string[]
  defaultOutputModes: string[]
  skills: A2ASkillDescriptor[]
  authentication?: { schemes: string[] }
}

export interface AcpSkillCommand {
  name: string
  description?: string
  inputHint?: string
}

export interface DshAcpA2aConfig {
  agentName?: string
  agentDescription?: string
  agentUrl?: string
  agentVersion?: string
  bindHost?: string
  bindPort?: number
  allowLoopbackOutbound?: boolean
  allowedHosts?: string[]
  authCredentialRef?: string
  authMode?: 'bearer' | 'hmac' | 'either'
  skills?: A2ASkillDescriptor[]
  resolveCredential?: (ref: string) => Promise<string | undefined>
}

export declare function assertSafeOutboundUrl(
  rawUrl: string,
  options?: { allowLoopback?: boolean; allowedHosts?: string[] }
): URL
export declare function isCredentialRef(value: string | undefined | null): boolean
export declare function assertCredentialRefOrEmpty(value: string | undefined | null, fieldName?: string): void
export declare function safeEqual(a: string, b: string): boolean
export declare function signHmacSha256(secret: string, payload: string): string
export declare function verifyInboundAuth(
  reqInfo: { authorization?: string; signature?: string; rawBody?: string },
  policy?: { secret?: string; mode?: 'bearer' | 'hmac' | 'either' }
): { ok: boolean; reason?: string }

export declare function buildAgentCard(options: {
  name: string
  description?: string
  url: string
  version?: string
  streaming?: boolean
  pushNotifications?: boolean
  stateTransitionHistory?: boolean
  skills?: A2ASkillDescriptor[]
  authentication?: { schemes: string[] }
}): AgentCard
export declare function validateAgentCard(card: unknown): { valid: boolean; errors: string[] }
export declare function formatSseEvent(eventType: string, data: unknown): string

export declare class A2ATaskStore {
  constructor(options?: { maxTasks?: number })
  createTask(init?: { taskId?: string; contextId?: string; message?: unknown }): any
  getTask(taskId: string): any | null
  updateStatus(taskId: string, state: string, message?: unknown): any
  appendArtifact(taskId: string, artifact: any): any
  cancelTask(taskId: string): any | null
}

export declare class A2AClient {
  constructor(options?: {
    allowLoopback?: boolean
    allowedHosts?: string[]
    fetchImpl?: typeof fetch
    resolveCredential?: (ref: string) => Promise<string | undefined>
  })
  discoverAgentCard(baseUrl: string): Promise<AgentCard>
  rpcCall(endpointUrl: string, method: string, params: Record<string, any>, opts?: { credentialRef?: string }): Promise<any>
  sendMessage(endpointUrl: string, params: Record<string, any>, opts?: { credentialRef?: string }): Promise<any>
  getTask(endpointUrl: string, taskId: string, opts?: { credentialRef?: string }): Promise<any>
  cancelTask(endpointUrl: string, taskId: string, opts?: { credentialRef?: string }): Promise<any>
}

export declare class ACPBridge {
  constructor(options?: {
    agentName?: string
    agentVersion?: string
    skillCommands?: AcpSkillCommand[]
    onPrompt?: (ctx: {
      sessionId: string
      prompt: any[]
      signal: AbortSignal
      emitUpdate: (update: Record<string, any>) => void
    }) => Promise<{ stopReason?: string } | void>
    sendNotification?: (notification: Record<string, any>) => void
  })
  registerSkillCommands(skills: AcpSkillCommand[]): AcpSkillCommand[]
  handleMessage(msg: any): Promise<Record<string, any> | null>
  attachStreams(readable: NodeJS.ReadableStream, writable: NodeJS.WritableStream): () => void
}

export declare function createA2AServerHandler(options: Record<string, any>): (req: any, res: any) => Promise<void>
export declare function apply(ctx: any, config?: DshAcpA2aConfig): any
