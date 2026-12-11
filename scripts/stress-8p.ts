import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { decideBotAction } from '@monopoly/engine'
import { CHARACTERS, MAX_PLAYERS, PROTOCOL_VERSION } from '@monopoly/shared'
import type { ClientMessage, GameState, ServerMessage } from '@monopoly/shared'
import { WebSocket } from 'ws'
import { createMonopolyServer } from '../apps/server/src/server.ts'

const TIMEOUT_MS = 5_000
const ACTION_GOAL = 120
const RECONNECT_TURN = 10
const IN_GAME_LEAVE_STEP = ACTION_GOAL - 10
const POST_LEAVE_GOAL = 40

class PlayerClient {
  private readonly socket: WebSocket
  private readonly updates = new EventEmitter()
  private failure?: Error
  private closing = false
  welcomed = false
  joined?: Extract<ServerMessage, { type: 'room_joined' }>
  latestState?: GameState
  latestRoomList?: Extract<ServerMessage, { type: 'room_list' }>
  stateUpdates = 0
  roomListUpdates = 0
  roomLeftUpdates = 0
  roomLeftRoomId?: string
  messagesSent = 0
  messagesReceived = 0
  pong?: number
  readonly chats = new Set<string>()
  readonly expectedErrors: string[] = []
  readonly errorCodes: string[] = []

  constructor(url: string, readonly seat: number) {
    this.updates.setMaxListeners(0)
    this.socket = new WebSocket(url)
    this.socket.on('message', data => {
      this.messagesReceived += 1
      try {
        const message = JSON.parse(data.toString()) as ServerMessage
        switch (message.type) {
          case 'welcome':
            assert.equal(message.protocolVersion, PROTOCOL_VERSION)
            this.welcomed = true
            break
          case 'room_joined': this.joined = message; break
          case 'room_left':
            this.roomLeftRoomId = message.roomId
            this.roomLeftUpdates += 1
            break
          case 'room_list':
            this.latestRoomList = message
            this.roomListUpdates += 1
            break
          case 'state_sync':
            this.latestState = message.state
            this.stateUpdates += 1
            break
          case 'chat': this.chats.add(message.message); break
          case 'pong': this.pong = message.nonce; break
          case 'error':
            if (this.expectedErrors[0] === message.code) {
              this.expectedErrors.shift()
              this.errorCodes.push(message.code)
              break
            }
            throw new Error(`${message.code} (${message.message})`)
        }
      } catch (error) {
        this.failure ??= error instanceof Error ? error : new Error(String(error))
      }
      this.updates.emit('update')
    })
    this.socket.on('error', error => {
      if (!this.closing) this.failure ??= error
      this.updates.emit('update')
    })
    this.socket.on('close', () => {
      if (!this.closing) this.failure ??= new Error('连接意外关闭')
      this.updates.emit('update')
    })
  }

  assertHealthy(): void {
    if (this.failure) throw new Error(`${this.seat + 1} 号客户端出错`, { cause: this.failure })
  }

  expectError(code: string): void {
    this.expectedErrors.push(code)
  }

  async waitFor(description: string, predicate: () => boolean): Promise<void> {
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    while (true) {
      this.assertHealthy()
      if (predicate()) return
      if (this.closing) throw new Error(`${this.seat + 1} 号客户端已关闭`)
      try {
        await once(this.updates, 'update', { signal })
      } catch (error) {
        throw new Error(`${this.seat + 1} 号客户端等待${description}超时`, { cause: error })
      }
    }
  }

  async waitForAnyUpdate(): Promise<void> {
    await once(this.updates, 'update', { signal: AbortSignal.timeout(TIMEOUT_MS) })
  }

  send(message: ClientMessage): void {
    this.assertHealthy()
    assert.equal(this.socket.readyState, WebSocket.OPEN)
    this.socket.send(JSON.stringify(message))
    this.messagesSent += 1
  }

  async close(): Promise<void> {
    if (this.socket.readyState === WebSocket.CLOSED) return
    this.closing = true
    await new Promise<void>(resolve => {
      const timer = setTimeout(() => this.socket.terminate(), 1_000)
      this.socket.once('close', () => {
        clearTimeout(timer)
        resolve()
      })
      this.socket.close()
    })
  }
}

async function syncStates(clients: readonly PlayerClient[], change: () => unknown, updates = 1): Promise<GameState> {
  const expected = clients.map(client => client.stateUpdates + updates)
  await change()
  await Promise.all(clients.map((client, index) =>
    client.waitFor('同步状态', () => client.stateUpdates >= expected[index])))

  const state = clients[0].latestState
  assert.ok(state)
  for (const [index, client] of clients.entries()) {
    assert.equal(client.stateUpdates, expected[index], `${client.seat + 1} 号客户端的更新次数不一致`)
    assert.deepEqual(client.latestState, state, `${client.seat + 1} 号客户端的状态快照不一致`)
  }
  return state
}

/**
 * After a player leaves mid-game the server's AI may advance state on its own,
 * so waiting for an exact update count would race with the scheduler. Wait
 * instead until every client has seen at least the required updates and all
 * snapshots agree.
 */
async function waitForSettledState(clients: readonly PlayerClient[], minimum: readonly number[]): Promise<GameState> {
  const deadline = performance.now() + TIMEOUT_MS
  while (true) {
    clients.forEach(client => client.assertHealthy())
    const pending = clients.map(client => client.waitForAnyUpdate().catch(() => undefined))
    const first = clients[0].latestState
    if (first && clients.every((client, index) =>
      client.stateUpdates >= minimum[index] && JSON.stringify(client.latestState) === JSON.stringify(first))) {
      return first
    }
    if (performance.now() >= deadline) throw new Error('等待客户端状态同步超时')
    await Promise.race(pending)
  }
}

async function exchangeChatAndPing(clients: readonly PlayerClient[], round: number): Promise<void> {
  const chats = clients.map(client => `第 ${round} 轮联机消息，来自 ${client.seat + 1} 号玩家`)
  const nonces = clients.map(client => round * MAX_PLAYERS + client.seat)
  clients.forEach((client, index) => {
    client.send({ type: 'chat', message: chats[index] })
    client.send({ type: 'ping', nonce: nonces[index] })
  })
  await Promise.all(clients.map((client, index) => client.waitFor('聊天广播与心跳响应', () =>
    client.pong === nonces[index] && chats.every(message => client.chats.has(message)))))
}

function getActor(state: GameState): string | null | undefined {
  if (state.phase === 'awaiting_auction') return state.auction?.currentBidderId
  if (state.phase === 'awaiting_trade') return state.tradeOffer?.toPlayerId
  return state.currentPlayerId
}

async function stress(): Promise<void> {
  const started = performance.now()
  const server = await createMonopolyServer({ port: 0, botDelayMs: 0 })
  const url = `ws://127.0.0.1:${server.port}`
  const connections: PlayerClient[] = []
  function open(seat: number): PlayerClient {
    const client = new PlayerClient(url, seat)
    connections.push(client)
    return client
  }

  let steps = 0
  let finalTurn = 0
  let reconnected = false
  let finished = false
  let lobbyLeaveVerified = false
  let inGameLeaveVerified = false
  let inGameLeaveStep = 0
  let aiManagedActed = false
  let departedId: string | undefined
  let upgradeCount = 0
  try {
    const clients = Array.from({ length: MAX_PLAYERS }, (_, seat) => open(seat))
    await Promise.all(clients.map(client => client.waitFor('服务器握手', () => client.welcomed)))

    const [host] = clients
    let state = await syncStates([host], () => host.send({
      type: 'create_room', roomName: '八人联机压测', playerName: '玩家 1', settings: { maxPlayers: MAX_PLAYERS },
    }))
    assert.equal(host.joined?.roomId, state.roomId)
    const roomId = state.roomId
    let members = clients

    // 准备厅退房：加入、退房、收到 room_left 与 room_list，再用同一连接重新加入。
    const lobbyTester = clients[1]
    state = await syncStates([host, lobbyTester], () => lobbyTester.send({
      type: 'join_room', roomId, playerName: '玩家 2',
    }))
    assert.equal(lobbyTester.joined?.roomId, roomId)
    assert.equal(state.players.length, 2)

    const lobbyRoomLeftBefore = lobbyTester.roomLeftUpdates
    const lobbyRoomListBefore = lobbyTester.roomListUpdates
    lobbyTester.send({ type: 'leave_room' })
    await host.waitFor('准备厅退房后的房间状态', () => host.latestState?.players.length === 1)
    await lobbyTester.waitFor('准备厅退房确认', () =>
      lobbyTester.roomLeftUpdates > lobbyRoomLeftBefore && lobbyTester.roomListUpdates > lobbyRoomListBefore)
    assert.equal(lobbyTester.roomLeftRoomId, roomId)
    assert.ok(lobbyTester.latestRoomList?.rooms.some(room => room.roomId === roomId), '退房后应收到包含该房间的大厅列表')

    state = await syncStates([host, lobbyTester], () => lobbyTester.send({
      type: 'join_room', roomId, playerName: '玩家 2',
    }))
    assert.equal(lobbyTester.joined?.roomId, roomId)
    assert.equal(state.players.length, 2)
    lobbyLeaveVerified = true

    for (let seat = 2; seat < clients.length; seat += 1) {
      const client = clients[seat]
      state = await syncStates(members.slice(0, seat + 1), () => client.send({
        type: 'join_room', roomId, playerName: `玩家 ${seat + 1}`,
      }))
      assert.equal(client.joined?.roomId, roomId)
      assert.equal(state.players.length, seat + 1)
    }

    state = await syncStates(members, () => members.forEach((client, index) =>
      client.send({ type: 'select_character', characterId: CHARACTERS[index].id })), MAX_PLAYERS)
    assert.deepEqual(state.players.map(player => player.characterId), CHARACTERS.map(character => character.id))

    state = await syncStates(members, () => members.forEach(client =>
      client.send({ type: 'set_ready', ready: true })), MAX_PLAYERS)
    assert.ok(state.players.every(player => player.ready && player.connected && !player.isBot && !player.autoManaged))
    state = await syncStates(members, () => host.send({ type: 'start_game' }))
    assert.equal(state.status, 'playing')

    const actors = new Set<string>()
    const stepLimit = (): number => inGameLeaveVerified && !aiManagedActed ? ACTION_GOAL + POST_LEAVE_GOAL : ACTION_GOAL
    for (; state.status === 'playing' && steps < stepLimit(); steps += 1) {
      if (!reconnected && state.turnNumber >= RECONNECT_TURN) {
        assert.equal(state.turnNumber, RECONNECT_TURN)
        const actor = getActor(state)
        const offline = state.players.find(player => !player.bankrupt && player.id !== actor)
        assert.ok(offline)
        const seat = members.findIndex(client => client.joined?.playerId === offline.id)
        const previous = members[seat]
        const membership = previous.joined
        assert.ok(membership)
        const observers = members.filter(client => client !== previous)
        const offlineState = await syncStates(observers, () => previous.close())
        const disconnected = offlineState.players.find(player => player.id === offline.id)
        assert.equal(disconnected?.connected, false)
        assert.equal(disconnected?.autoManaged, true)

        const replacement = open(seat)
        members[seat] = replacement
        await replacement.waitFor('重连握手', () => replacement.welcomed)
        state = await syncStates(members, () => replacement.send({
          type: 'reconnect', roomId, sessionToken: membership.sessionToken,
        }))
        assert.deepEqual(replacement.joined, membership)
        const restored = state.players.find(player => player.id === offline.id)
        assert.equal(restored?.connected, true)
        assert.equal(restored?.autoManaged, false)
        reconnected = true
      }

      if (!inGameLeaveVerified && state.status === 'playing' && steps >= IN_GAME_LEAVE_STEP) {
        const actor = getActor(state)
        const departing = state.players.find(player => !player.bankrupt && player.id !== actor
          && members.some(client => client.joined?.playerId === player.id))
        assert.ok(departing, '对局中退房需要一个非当前行动玩家')
        const seat = members.findIndex(client => client.joined?.playerId === departing.id)
        const leaver = members[seat]
        const membership = leaver.joined
        assert.ok(membership)
        const remaining = members.filter(client => client !== leaver)
        const roomLeftBefore = leaver.roomLeftUpdates
        const roomListBefore = leaver.roomListUpdates
        const minimum = remaining.map(client => client.stateUpdates + 1)

        leaver.send({ type: 'leave_room' })
        await leaver.waitFor('对局中退房确认', () =>
          leaver.roomLeftUpdates > roomLeftBefore && leaver.roomListUpdates > roomListBefore)
        assert.equal(leaver.roomLeftRoomId, roomId)

        state = await waitForSettledState(remaining, minimum)
        const offline = state.players.find(player => player.id === departing.id)
        assert.equal(offline?.connected, false)
        assert.equal(offline?.autoManaged, true)
        assert.ok(remaining.every(client => {
          const player = state.players.find(candidate => candidate.id === client.joined?.playerId)
          return player?.connected === true
        }), '其余在线玩家应保持连接状态')

        leaver.expectError('invalid_session')
        const errorCountBefore = leaver.errorCodes.length
        leaver.send({ type: 'reconnect', roomId, sessionToken: membership.sessionToken })
        await leaver.waitFor('旧 sessionToken 被拒绝', () => leaver.errorCodes.length > errorCountBefore)
        assert.equal(leaver.errorCodes.at(-1), 'invalid_session')
        assert.equal(leaver.joined, membership, '被拒绝的重连不应创建新的房间成员')

        members = remaining
        departedId = departing.id
        inGameLeaveStep = steps
        inGameLeaveVerified = true
        console.log(`对局中退房已触发｜第 ${steps} 步、第 ${state.turnNumber} 回合｜${departing.name} 转为离线 AI 托管`)
      }

      if (steps % 30 === 0) await exchangeChatAndPing(members, steps / 30)
      const actor = getActor(state)
      assert.ok(actor)
      const client = members.find(candidate => candidate.joined?.playerId === actor)
      if (client) {
        const action = decideBotAction(state, actor)
        assert.ok(action, `第 ${state.turnNumber} 回合 ${state.phase} 阶段没有可执行的行动`)
        if (action.type === 'upgrade_property') upgradeCount += 1
        if (inGameLeaveVerified) {
          const minimum = members.map(member => member.stateUpdates + 1)
          client.send(action)
          state = await waitForSettledState(members, minimum)
        } else {
          state = await syncStates(members, () => client.send(action))
        }
        actors.add(actor)
      } else {
        // 离线或 AI 托管的座位由服务端调度器推进，客户端只等待新状态。
        assert.ok(inGameLeaveVerified, `${actor} 没有对应的在线客户端`)
        if (actor === departedId) aiManagedActed = true
        const minimum = members.map(member => member.stateUpdates + 1)
        state = await waitForSettledState(members, minimum)
      }
    }

    assert.ok(reconnected, `第 ${RECONNECT_TURN} 回合的断线重连未完成`)
    assert.ok(lobbyLeaveVerified, '准备厅退房校验未完成')
    assert.ok(inGameLeaveVerified, '对局中退房校验未完成')
    assert.ok(aiManagedActed || state.status === 'finished', '离线 AI 托管座位未能继续推进对局')
    assert.equal(actors.size, MAX_PLAYERS, '所有 8 名真实客户端都应发送过游戏行动')
    finished = state.status === 'finished'
    assert.ok(finished ? state.winnerId : steps >= ACTION_GOAL)
    finalTurn = state.turnNumber
    for (const client of connections) client.assertHealthy()
  } finally {
    try {
      await Promise.all(connections.map(client => client.close()))
    } finally {
      await server.close()
    }
  }

  const sent = connections.reduce((sum, client) => sum + client.messagesSent, 0)
  const received = connections.reduce((sum, client) => sum + client.messagesReceived, 0)
  console.log(`8 人联机压测通过｜${sent + received} 条消息（发送 ${sent}，接收 ${received}）｜${steps} 步游戏行动｜第 ${finalTurn} 回合${finished ? '分出胜负' : ''}`)
  console.log(`第 ${RECONNECT_TURN} 回合断线重连通过｜8 个客户端状态一致｜耗时 ${Math.round(performance.now() - started)} 毫秒`)
  console.log(`退房验证通过｜准备厅退房并重新加入 1 次｜对局中退房 1 次（第 ${inGameLeaveStep} 步）｜旧 sessionToken 重连被拒｜AI 托管接管后继续推进 ${steps - inGameLeaveStep} 步｜本局升级建房 ${upgradeCount} 次`)
}

await stress().catch(error => {
  console.error('8 人联机压测失败。', error)
  process.exitCode = 1
})
