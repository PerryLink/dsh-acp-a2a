import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import {
  A2A_VERSION,
  TASK_STATES,
  ACPBridge,
  apply,
  assertSafeOutboundUrl,
  assertCredentialRefOrEmpty,
  signHmacSha256,
  verifyInboundAuth,
} from '../src/index.mjs'

function makeUrl(scheme, host, path = '/') {
  return `${scheme}://${host}${path}`
}

test('SSRF guard blocks private, metadata, loopback, and non-HTTPS URLs by default', () => {
  const linkLocalIp = [169, 254, 169, 254].join('.')
  const private10 = [10, 0, 0, 1].join('.')
  const private192 = [192, 168, 1, 50].join('.')
  const loopbackV4 = [127, 0, 0, 1].join('.')

  assert.throws(() => assertSafeOutboundUrl(makeUrl('http', linkLocalIp, '/latest')), /SSRF blocked/)
  assert.throws(() => assertSafeOutboundUrl(makeUrl('https', linkLocalIp, '/latest')), /SSRF blocked/)
  assert.throws(() => assertSafeOutboundUrl(makeUrl('https', private10, '/agent')), /SSRF blocked/)
  assert.throws(() => assertSafeOutboundUrl(makeUrl('https', private192, '/agent')), /SSRF blocked/)
  assert.throws(() => assertSafeOutboundUrl(makeUrl('https', '[::1]', '/agent')), /SSRF blocked/)
  assert.throws(() => assertSafeOutboundUrl(makeUrl('http', 'agent.example.invalid', '/')), /HTTPS required/)
  assert.throws(() => assertSafeOutboundUrl(makeUrl('https', 'user:pass@agent.example.invalid', '/')), /credentials/)

  const ok = assertSafeOutboundUrl(makeUrl('https', 'agent.example.invalid', '/a2a'))
  assert.equal(ok.hostname, 'agent.example.invalid')

  const okLoopback = assertSafeOutboundUrl(makeUrl('http', `${loopbackV4}:8787`, '/'), { allowLoopback: true })
  assert.equal(okLoopback.hostname, loopbackV4)
})

test('Credential reference guard rejects plaintext secrets and verifies Bearer/HMAC auth', () => {
  assert.throws(() => assertCredentialRefOrEmpty('sk-plaintext-secret'), /plaintext secrets are rejected/)
  assert.doesNotThrow(() => assertCredentialRefOrEmpty('${credential:a2a/inbound-token}'))
  assert.doesNotThrow(() => assertCredentialRefOrEmpty(''))

  const secret = 'ephemeral-test-secret-01'
  const body = '{"jsonrpc":"2.0","method":"SendMessage"}'
  const sig = `sha256=${signHmacSha256(secret, body)}`

  assert.equal(verifyInboundAuth({ authorization: `Bearer ${secret}` }, { secret, mode: 'bearer' }).ok, true)
  assert.equal(verifyInboundAuth({ authorization: 'Bearer wrong' }, { secret, mode: 'bearer' }).ok, false)
  assert.equal(verifyInboundAuth({ signature: sig, rawBody: body }, { secret, mode: 'hmac' }).ok, true)
  assert.equal(verifyInboundAuth({ signature: 'sha256=' + '0'.repeat(64), rawBody: body }, { secret, mode: 'hmac' }).ok, false)
})

test('A2A v1.0.1 end-to-end: discovery, auth, INPUT_REQUIRED resume, cancel, and SSE streaming', async () => {
  const token = 'test-a2a-token-999'
  const service = apply(null, {
    agentName: 'DSH Test Agent',
    allowLoopbackOutbound: true,
    authCredentialRef: '${credential:a2a/test-token}',
    resolveCredential: async (ref) => (ref === '${credential:a2a/test-token}' ? token : undefined),
    skills: [{ id: 'code-review', name: 'Code Review', tags: ['review'] }],
    onA2AMessage: async ({ message, emitArtifact, requireInput }) => {
      const text = message.parts?.map((p) => p.text || '').join(' ') || ''
      if (text.includes('need-clarification')) {
        requireInput('Please specify target branch')
        return
      }
      emitArtifact({ name: 'chunk-1', parts: [{ kind: 'text', text: `Processed: ${text}` }] })
      return { state: TASK_STATES.COMPLETED }
    },
  })

  const started = await service.startHttpServer({ host: '127.0.0.1', port: 0 })
  try {
    // 1. Discover AgentCard
    const card = await service.discoverRemoteAgent(started.url)
    assert.equal(card.name, 'DSH Test Agent')
    assert.equal(card.protocolVersion, A2A_VERSION)
    assert.equal(card.skills.length, 1)

    // 2. Enforce A2A-Version header & auth
    const missingVersion = await fetch(started.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'SendMessage', params: {} }),
    })
    assert.equal(missingVersion.status, 400)

    const unauth = await fetch(started.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'a2a-version': '1.0' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'SendMessage', params: {} }),
    })
    assert.equal(unauth.status, 401)

    // 3. SendMessage -> TASK_STATE_INPUT_REQUIRED -> resume -> COMPLETED
    const paused = await service.sendRemoteMessage(
      started.url,
      { message: { role: 'user', parts: [{ kind: 'text', text: 'need-clarification' }] } },
      { credentialRef: '${credential:a2a/test-token}' }
    )
    assert.equal(paused.status.state, TASK_STATES.INPUT_REQUIRED)

    const resumed = await service.sendRemoteMessage(
      started.url,
      { taskId: paused.id, message: { role: 'user', parts: [{ kind: 'text', text: 'branch main' }] } },
      { credentialRef: '${credential:a2a/test-token}' }
    )
    assert.equal(resumed.status.state, TASK_STATES.COMPLETED)
    assert.equal(resumed.artifacts.length, 1)
    assert.match(resumed.artifacts[0].parts[0].text, /Processed: branch main/)

    // 4. GetTask & CancelTask on a new input-required task
    const fetched = await service.getRemoteTask(started.url, resumed.id, {
      credentialRef: '${credential:a2a/test-token}',
    })
    assert.equal(fetched.id, resumed.id)

    const pending = await service.sendRemoteMessage(
      started.url,
      { message: { role: 'user', parts: [{ kind: 'text', text: 'need-clarification' }] } },
      { credentialRef: '${credential:a2a/test-token}' }
    )
    const canceled = await service.cancelRemoteTask(started.url, pending.id, {
      credentialRef: '${credential:a2a/test-token}',
    })
    assert.equal(canceled.status.state, TASK_STATES.CANCELED)

    // 5. SSE SendStreamingMessage returns TaskArtifactUpdateEvent + final TaskStatusUpdateEvent
    const sseRes = await fetch(started.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'a2a-version': '1.0',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'sse-1',
        method: 'SendStreamingMessage',
        params: { message: { role: 'user', parts: [{ kind: 'text', text: 'hello sse' }] } },
      }),
    })
    assert.equal(sseRes.status, 200)
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/)
    const sseText = await sseRes.text()
    assert.match(sseText, /event: TaskArtifactUpdateEvent/)
    assert.match(sseText, /Processed: hello sse/)
    assert.match(sseText, /"final":true/)
  } finally {
    await service.dispose()
  }
})

test('ACP stdio NDJSON bridge: initialize, session/new, skill commands, prompt streaming, and cancel', async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  const received = []
  let buffer = ''
  output.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) {
      if (line.trim()) received.push(JSON.parse(line))
    }
  })

  let abortObserved = false
  const bridge = new ACPBridge({
    agentName: 'DSH ACP',
    skillCommands: [{ name: '/graft', description: 'Graft external skill' }],
    onPrompt: async ({ prompt, signal, emitUpdate }) => {
      const text = prompt.map((p) => p.text || '').join(' ')
      if (text === 'hang') {
        await new Promise((resolve) => {
          signal.addEventListener('abort', () => {
            abortObserved = true
            resolve()
          })
        })
        return { stopReason: 'cancelled' }
      }
      emitUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `ACP:${text}` } })
      return { stopReason: 'end_turn' }
    },
  })

  const detach = bridge.attachStreams(input, output)
  try {
    const send = (obj) => input.write(`${JSON.stringify(obj)}\n`)
    const waitForCount = async (n) => {
      for (let i = 0; i < 40; i++) {
        if (received.length >= n) return
        await new Promise((r) => setTimeout(r, 10))
      }
    }

    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1 } })
    await waitForCount(1)
    assert.equal(received[0].result.agentCapabilities.sessionCommands.skill, true)

    send({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: '/tmp' } })
    await waitForCount(3)
    const sessionResp = received.find((m) => m.id === 2)
    assert.ok(sessionResp.result.sessionId.startsWith('acp_'))
    const skillUpdate = received.find((m) => m.method === 'session/update')
    assert.equal(skillUpdate.params.update.availableCommands[0].name, 'graft')

    send({ jsonrpc: '2.0', id: 3, method: 'session.commands.skill', params: {} })
    await waitForCount(4)
    assert.equal(received.find((m) => m.id === 3).result.skills[0].name, 'graft')

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'session/prompt',
      params: { sessionId: sessionResp.result.sessionId, prompt: [{ type: 'text', text: 'ping' }] },
    })
    await waitForCount(6)
    const promptResp = received.find((m) => m.id === 4)
    assert.equal(promptResp.result.stopReason, 'end_turn')
    assert.ok(received.some((m) => m.params?.update?.content?.text === 'ACP:ping'))

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'session/prompt',
      params: { sessionId: sessionResp.result.sessionId, prompt: [{ type: 'text', text: 'hang' }] },
    })
    await new Promise((r) => setTimeout(r, 20))
    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'session/cancel',
      params: { sessionId: sessionResp.result.sessionId },
    })
    await waitForCount(8)
    assert.equal(abortObserved, true)
    assert.equal(received.find((m) => m.id === 5).result.stopReason, 'cancelled')
  } finally {
    detach()
  }
})
