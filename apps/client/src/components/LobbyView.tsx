import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { CHARACTERS, DEFAULT_ROOM_SETTINGS, MAPS, MAX_PLAYERS, MIN_PLAYERS } from '@monopoly/shared'
import type { GameState, RoomSettings } from '@monopoly/shared'
import type { InternetOptions } from '../net/internetGame'
import { manualServer } from '../net/wsClient'
import { formatCode, normalizeCode } from '../net/relay'
import { useGameStore } from '../store/gameStore'
import type { ConnectionStatus } from '../store/gameStore'
import { ErrorToast, money, PlayerMark, SectionHeading } from './gameUi'

const connectionNames: Record<ConnectionStatus, string> = {
  connected: '已连接', connecting: '连接中', disconnected: '未连接',
}
const roomStatusNames: Record<GameState['status'], string> = {
  lobby: '等待加入', playing: '对局中', finished: '已结束',
}

export interface LobbyViewProps {
  onInternet: (options: InternetOptions) => void
  onOffline: (name: string, mapId: number) => void
  onConnect?: (serverUrl: string) => void
  onLeaveRoom: () => void
}

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  return <span className={`mo-connection mo-connection--${status}`} role="status"><i />{connectionNames[status]}</span>
}

function OfflineStatus() {
  const [status, setStatus] = useState('正在保存游戏…')
  useEffect(() => {
    async function prepare() {
      try {
        await navigator.serviceWorker.register('./sw.js')
        await navigator.serviceWorker.ready
        setStatus('已可离线')
      } catch {
        setStatus('未保存，请联网重试')
      }
    }
    void prepare()
  }, [])
  return <span role="status">{status}</span>
}

function MapPicker({ value, onChange }: { value: number; onChange: (id: number) => void }) {
  const current = MAPS[value]
  return (
    <div className="mo-map-picker">
      <label>旅行地图
        <select value={value} onChange={event => onChange(Number(event.currentTarget.value))}>
          {MAPS.map(map => <option key={map.id} value={map.id}>{map.id + 1} · {map.name}</option>)}
        </select>
      </label>
      <small>{current.description}</small>
    </div>
  )
}

function RoomSettingsFields({ settings, onChange, minPlayers = MIN_PLAYERS, extended = false }: {
  settings: RoomSettings
  onChange: (settings: RoomSettings) => void
  minPlayers?: number
  extended?: boolean
}) {
  const numberFields: [keyof RoomSettings, string, number][] = [
    ['startingCash', '初始资金', 0],
    ['turnTimeLimitSeconds', '回合时限（秒）', 1],
  ]
  if (extended) {
    numberFields.push(
      ['auctionTimeLimitSeconds', '竞拍时限（秒）', 1],
      ['tradeTimeLimitSeconds', '交易时限（秒）', 1],
    )
  }

  return (
    <div className="mo-settings-grid">
      <MapPicker value={settings.mapId} onChange={mapId => onChange({ ...settings, mapId })} />
      <label>房间人数上限
        <select value={settings.maxPlayers} onChange={event => onChange({ ...settings, maxPlayers: Number(event.currentTarget.value) })}>
          {Array.from({ length: MAX_PLAYERS - minPlayers + 1 }, (_, index) => index + minPlayers).map(count =>
            <option key={count} value={count}>{count} 人</option>)}
        </select>
      </label>
      {numberFields.map(([key, label, min]) => (
        <label key={key}>{label}
          <input type="number" required min={min} max={Number.MAX_SAFE_INTEGER} step={1}
            value={Number.isNaN(settings[key]) ? '' : settings[key]}
            onChange={event => onChange({ ...settings, [key]: event.currentTarget.valueAsNumber })} />
        </label>
      ))}
    </div>
  )
}

function RoomSettingsEditor({ game, disabled }: { game: GameState; disabled: boolean }) {
  const [settings, setSettings] = useState(game.settings)
  const { sendMessage } = useGameStore()
  return (
    <form className="mo-form" onSubmit={event => {
      event.preventDefault()
      sendMessage({ type: 'update_settings', settings })
    }}>
      <fieldset className="mo-form" disabled={disabled}>
        <RoomSettingsFields settings={settings} onChange={setSettings} minPlayers={Math.max(MIN_PLAYERS, game.players.length)} extended />
        <button type="submit">保存规则</button>
      </fieldset>
    </form>
  )
}

function ReadyRoom({ game, onLeaveRoom }: { game: GameState; onLeaveRoom: () => void }) {
  const { state: { playerId, connectionStatus, errorMessage, offline, invite }, sendMessage, dispatch } = useGameStore()
  const [fillRequested, setFillRequested] = useState(false)
  const [copied, setCopied] = useState(false)
  const lastFillRequest = useRef('')
  const code = invite ? formatCode(invite) : game.roomId
  const codeLabel = invite ? '邀请码' : '房号'
  const roomCode = useRef<HTMLInputElement>(null)
  const me = game.players.find(player => player.id === playerId)
  const isHost = game.hostId === playerId
  const connected = connectionStatus === 'connected'
  const ready = game.players.length >= MIN_PLAYERS && game.players.every(player => player.id === game.hostId || player.isBot || player.ready)
  const headcount = game.players.length
  const capacity = game.settings.maxPlayers
  const filling = fillRequested && headcount < MAX_PLAYERS
  const seats = Array.from({ length: MAX_PLAYERS }, (_, index) => game.players.find(player => player.seatIndex === index))
  const openSeats = seats.flatMap((player, index) => player ? [] : [index]).slice(0, capacity - headcount)

  useEffect(() => {
    if (!fillRequested) return
    if (!connected || !isHost || headcount >= MAX_PLAYERS || errorMessage) {
      setFillRequested(false)
      return
    }
    const step = `${capacity}:${headcount}`
    if (lastFillRequest.current === step) return
    lastFillRequest.current = step
    const sent = capacity < MAX_PLAYERS
      ? sendMessage({ type: 'update_settings', settings: { maxPlayers: MAX_PLAYERS } })
      : sendMessage({ type: 'add_bot' })
    if (!sent) setFillRequested(false)
  }, [capacity, connected, errorMessage, fillRequested, headcount, isHost, sendMessage])

  async function copyRoomId() {
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      roomCode.current?.select()
      if (!document.execCommand('copy')) {
        dispatch({ type: 'set_error', message: codeLabel + '已选中，请手动复制。' })
        return
      }
    }
    setCopied(true)
  }

  return (
    <>
      <header className="mo-lobby-heading">
        <div><p className="mo-kicker">房间准备厅</p><h1>{game.roomName}</h1></div>
        <div className="mo-room-code">
          {!offline && <>
            <label>{codeLabel}<input className={invite ? 'mo-invite' : undefined} ref={roomCode} value={code} readOnly /></label>
            <button type="button" onClick={() => void copyRoomId()}>{copied ? '已复制' : '复制' + codeLabel}</button>
          </>}
          <button type="button" className="mo-danger-text" onClick={onLeaveRoom}>{invite && isHost ? '解散房间' : '退出房间'}</button>
          {!offline && <ConnectionBadge status={connectionStatus} />}
        </div>
      </header>
      {invite && <p className="mo-invite-note">{!connected ? '网络中断，正在恢复连接…' : isHost
        ? '将邀请码发给好友。对局期间请保持游戏在前台，退出将解散房间。'
        : '已加入互联网房间，选好角色后请点「准备」。'}</p>}
      <div className="mo-ready-layout">
        <section className="mo-panel mo-seating">
          <SectionHeading aside={`${headcount}/${capacity}`}>玩家座位</SectionHeading>
          <div className="mo-seat-grid">
            {seats.map((player, index) => (
                <article className={`mo-seat ${player ? 'mo-seat--occupied' : ''}`} key={index}>
                  {player ? <>
                    <PlayerMark player={player} />
                    <div className="mo-seat-person"><strong title={player.name}>{player.name}</strong>
                      {(player.isBot || !player.connected || player.id === playerId) && (
                        <small>{[player.isBot && 'AI', !player.connected && '离线', player.id === playerId && '你'].filter(Boolean).join(' · ')}</small>
                      )}
                    </div>
                    <span className="mo-tag" data-tone={player.id === game.hostId || player.ready ? 'mint' : undefined}>
                      {player.id === game.hostId ? '房主' : player.ready ? '已准备' : '未准备'}
                    </span>
                    {isHost && player.isBot && <button type="button" className="mo-icon-button" aria-label={`移除 ${player.name}`}
                      disabled={!connected || filling} onClick={() => sendMessage({ type: 'remove_bot', playerId: player.id })}>×</button>}
                  </> : <><span className="mo-seat-empty" aria-hidden="true">+</span><small>{openSeats.includes(index) ? '空座位' : '未开放'}</small></>}
                </article>
            ))}
          </div>
          <div className="mo-character-section">
            <SectionHeading>选择角色</SectionHeading>
            <div className="mo-character-grid">
              {CHARACTERS.map(character => {
                const occupied = game.players.some(player => player.id !== playerId && player.characterId === character.id)
                return (
                  <button type="button" className="mo-character" key={character.id}
                    aria-pressed={me?.characterId === character.id} disabled={!connected || !me || occupied || filling}
                    onClick={() => sendMessage({ type: 'select_character', characterId: character.id })}>
                    <span className="mo-avatar" style={{ '--player-color': character.color } as CSSProperties} aria-hidden="true">{character.symbol}</span>
                    <strong>{character.name}</strong><small>{occupied ? '已占用' : me?.characterId === character.id ? '已选择' : '可选择'}</small>
                  </button>
                )
              })}
            </div>
          </div>
        </section>
        <section className="mo-panel mo-room-controls">
          <SectionHeading aside={isHost ? MAPS[game.settings.mapId].name : undefined}>{isHost ? '房主控制台' : '房间规则'}</SectionHeading>
          {isHost ? <>
            <div className="mo-controls-row">
              <button type="button" disabled={!connected || filling || headcount >= capacity}
                onClick={() => sendMessage({ type: 'add_bot' })}>添加 AI</button>
              <button type="button" disabled={!connected || filling || headcount >= MAX_PLAYERS} onClick={() => {
                lastFillRequest.current = ''
                dispatch({ type: 'set_error', message: null })
                setFillRequested(true)
              }}>{filling ? '正在添加 AI…' : '补满 8 人'}</button>
            </div>
            <RoomSettingsEditor game={game} key={`${headcount}:${Object.values(game.settings).join(':')}`} disabled={!connected || filling} />
            <button type="button" className="mo-primary mo-wide" disabled={!connected || !ready || filling}
              onClick={() => sendMessage({ type: 'start_game' })}>开始游戏</button>
            {!ready && <p className="mo-muted">{headcount < MIN_PLAYERS ? '至少需要 2 人才能开局。' : '正在等待其他玩家准备。'}</p>}
          </> : <>
            <dl className="mo-facts">
              <div><dt>旅行地图</dt><dd>{MAPS[game.settings.mapId].name}</dd></div>
              <div><dt>初始资金</dt><dd>{money(game.settings.startingCash)}</dd></div>
              <div><dt>回合时限</dt><dd>{game.settings.turnTimeLimitSeconds} 秒</dd></div>
              <div><dt>竞拍时限</dt><dd>{game.settings.auctionTimeLimitSeconds} 秒</dd></div>
              <div><dt>交易时限</dt><dd>{game.settings.tradeTimeLimitSeconds} 秒</dd></div>
            </dl>
            <button type="button" className="mo-primary mo-wide" disabled={!connected || !me}
              onClick={() => me && sendMessage({ type: 'set_ready', ready: !me.ready })}>{me?.ready ? '取消准备' : '准备'}</button>
          </>}
        </section>
      </div>
    </>
  )
}

export function LobbyView({ onConnect, onLeaveRoom, onOffline, onInternet }: LobbyViewProps) {
  const { state, dispatch, sendMessage } = useGameStore()
  const [playerName, setPlayerName] = useState('')
  const [invite, setInvite] = useState('')
  const [joining, setJoining] = useState(false)
  const [showServer, setShowServer] = useState(!manualServer())
  const [roomName, setRoomName] = useState('')
  const [roomId, setRoomId] = useState('')
  const [settings, setSettings] = useState<RoomSettings>({ ...DEFAULT_ROOM_SETTINGS })
  const nickname = useRef<HTMLInputElement>(null)
  const connected = state.connectionStatus === 'connected'

  function startInternet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = normalizeCode(invite)
    if (joining && !code) {
      dispatch({ type: 'set_error', message: '请输入房主分享的 16 位邀请码。' })
      return
    }
    if (!window.crypto?.subtle || !window.crypto.randomUUID || !window.structuredClone) {
      dispatch({ type: 'set_error', message: '当前环境不支持加密联机，请用新版 Safari 打开 HTTPS 游戏网址或更新安卓系统 WebView。' })
      return
    }
    const name = playerName.replace(/[<>]/g, '').trim().slice(0, 24) || (joining ? '旅行家' : '房主')
    onInternet({ name, mapId: settings.mapId, code: joining ? code : undefined })
  }

  function enteredNickname() {
    const name = playerName.trim()
    if (name) return name
    nickname.current?.focus()
    dispatch({ type: 'set_error', message: '请输入昵称。' })
    return ''
  }

  function joinRoom(id: string) {
    const name = enteredNickname()
    if (name) sendMessage({ type: 'join_room', roomId: id.trim().toUpperCase(), playerName: name })
  }

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const url = state.serverUrl.trim()
    if (import.meta.env.MODE === 'ios' && !url.toLowerCase().startsWith('wss://')) {
      dispatch({ type: 'set_error', message: '请填写以 wss:// 开头的安全服务器地址。' })
      return
    }
    try {
      if (!['ws:', 'wss:'].includes(new URL(url).protocol)) throw new TypeError()
    } catch {
      dispatch({ type: 'set_error', message: '请输入以 ws:// 或 wss:// 开头的服务器地址。' })
      return
    }
    dispatch({ type: 'set_server_url', serverUrl: url })
    onConnect?.(url)
  }

  if (state.gameState?.status === 'lobby') {
    return <main className="mo-ui mo-lobby">
      <ReadyRoom game={state.gameState} key={state.gameState.roomId} onLeaveRoom={onLeaveRoom} />
      <ErrorToast />
    </main>
  }

  return (
    <main className="mo-ui mo-lobby">
      <header className="mo-lobby-heading">
        <h1>大富翁</h1>
      </header>
      <div className={connected || !manualServer() ? 'mo-lobby-layout' : 'mo-lobby-layout mo-phone-layout'}>
        <div className="mo-lobby-settings">
          <section className="mo-panel mo-internet">
            <SectionHeading aside="2–8 人">互联网联机</SectionHeading>
            <form className="mo-form" onSubmit={startInternet}>
              <label>游戏昵称
                <input value={playerName} maxLength={24} placeholder={joining ? '旅行家' : '房主'}
                  onChange={event => setPlayerName(event.currentTarget.value)} />
              </label>
              {joining ? <label>好友邀请码
                <input value={invite} placeholder="粘贴或输入 16 位邀请码" autoCapitalize="characters"
                  autoCorrect="off" spellCheck={false} onChange={event => setInvite(event.currentTarget.value.toUpperCase())} />
              </label> : <MapPicker value={settings.mapId} onChange={mapId => setSettings({ ...settings, mapId })} />}
              <div className="mo-room-actions">
                <button className="mo-primary" type="submit">{joining ? '加入好友房间' : '手机开房'}</button>
                <button type="button" onClick={() => setJoining(!joining)}>{joining ? '返回开房' : '加入好友'}</button>
              </div>
              <p className="mo-muted">{joining ? '可以使用不同的 Wi-Fi 或手机流量。' : '开房后分享邀请码即可一起玩。请保持游戏在前台。'}</p>
            </form>
          </section>
          <section className="mo-panel mo-solo">
            <SectionHeading aside={import.meta.env.MODE === 'ios' ? <OfflineStatus /> : '无需网络'}>离线对战</SectionHeading>
            <MapPicker value={settings.mapId} onChange={mapId => setSettings({ ...settings, mapId })} />
            <button type="button" className="mo-primary mo-wide" onClick={() => onOffline(playerName.trim() || '旅行家', settings.mapId)}>
              与 AI 对战
            </button>
          </section>
          {manualServer() && !connected && (
            <button type="button" aria-expanded={showServer} onClick={() => setShowServer(!showServer)}>
              {showServer ? '收起电脑联机' : '连接电脑服务器'}
            </button>
          )}
          {(showServer || connected) && <section className="mo-panel">
            <SectionHeading aside={<ConnectionBadge status={state.connectionStatus} />}>连接电脑服务器</SectionHeading>
            <form className="mo-form" onSubmit={connect}>
              <label>服务器地址
                <input type="url" value={state.serverUrl} required placeholder={import.meta.env.MODE === 'ios' ? 'wss://服务器域名' : 'ws://192.168.1.20:3001'} spellCheck={false}
                  disabled={state.connectionStatus === 'connecting'}
                  onChange={event => dispatch({ type: 'set_server_url', serverUrl: event.currentTarget.value })} />
              </label>
              <label>昵称
                <input ref={nickname} autoComplete="nickname" value={playerName} required placeholder="输入你的昵称"
                  onChange={event => setPlayerName(event.currentTarget.value)} />
              </label>
              <button type="submit" formNoValidate className="mo-primary" disabled={state.connectionStatus === 'connecting'}>
                {connected ? '重新连接' : '连接服务器'}
              </button>
            </form>
          </section>}
          {connected && <section className="mo-panel">
            <SectionHeading>在电脑服务器创建房间</SectionHeading>
            <form className="mo-form" onSubmit={event => {
              event.preventDefault()
              const name = enteredNickname()
              if (name) sendMessage({ type: 'create_room', roomName: roomName.trim(), playerName: name, settings })
            }}>
              <label>房间名称<input value={roomName} required onChange={event => setRoomName(event.currentTarget.value)} /></label>
              <RoomSettingsFields settings={settings} onChange={setSettings} />
              <button type="submit" className="mo-primary" disabled={!connected || !roomName.trim()}>创建房间</button>
            </form>
          </section>}
        </div>
        {(connected || !manualServer()) && <section className="mo-panel mo-room-list">
          <SectionHeading aside={connected ? `${state.rooms.length} 个房间` : undefined}>在线房间</SectionHeading>
          <form className="mo-join-form" onSubmit={event => { event.preventDefault(); joinRoom(roomId) }}>
            <label>按房号加入<input value={roomId} required maxLength={6} autoCapitalize="characters" spellCheck={false}
              placeholder="输入房号" onChange={event => setRoomId(event.currentTarget.value.toUpperCase())} /></label>
            <button type="submit" disabled={!connected || !roomId.trim()}>加入房间</button>
          </form>
          {state.rooms.length ? <ul className="mo-room-list-items">
            {state.rooms.map(room => (
              <li key={room.roomId}>
                <div className="mo-list-room-name"><strong>{room.roomName}</strong><small>{room.hostName} · {room.roomId}</small></div>
                <span className="mo-numeric">{room.playerCount}/{room.maxPlayers}</span>
                <span className="mo-tag" data-tone={room.status === 'lobby' ? 'mint' : undefined}>{roomStatusNames[room.status]}</span>
                <button type="button" disabled={!connected || room.status !== 'lobby' || room.playerCount >= room.maxPlayers}
                  onClick={() => joinRoom(room.roomId)}>加入</button>
              </li>
            ))}
          </ul> : <div className="mo-empty">{connected ? '暂无在线房间，可以创建一个新房间。' : '连接服务器后查看房间。'}</div>}
        </section>}
      </div>
      <ErrorToast />
    </main>
  )
}
