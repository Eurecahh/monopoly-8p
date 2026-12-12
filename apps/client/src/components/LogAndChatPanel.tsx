import { useEffect, useId, useRef, useState } from 'react'
import type { GameState } from '@monopoly/shared'
import { useGameStore } from '../store/gameStore'

const tabs = [{ id: 'log', label: '对局战报' }, { id: 'chat', label: '房间聊天' }] as const
const clockFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' })

export function LogAndChatPanel({ game }: { game: GameState }) {
  const { state: { chatMessages, connectionStatus, offline }, sendMessage } = useGameStore()
  const [tab, setTab] = useState<'log' | 'chat'>('log')
  const [text, setText] = useState('')
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([])
  const latestEntry = game.log.at(-1)?.id
  const latestChat = chatMessages.at(-1)

  useEffect(() => {
    const entries = list.current
    if (entries) entries.scrollTop = entries.scrollHeight
  }, [latestEntry, latestChat, tab])

  return (
    <section className="mo-panel mo-activity">
      <div className="mo-activity-tabs" role="tablist" aria-label="房间动态">
        {tabs.filter(tab => !offline || tab.id === 'log').map(({ id: key, label }, index) => (
          <button type="button" role="tab" key={key} id={`${id}-${key}`} aria-controls={`${id}-panel`}
            aria-selected={tab === key} tabIndex={tab === key ? 0 : -1}
            ref={element => { tabButtons.current[index] = element }} onClick={() => setTab(key)}
            onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
              event.preventDefault()
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : 1 - index
              setTab(tabs[next].id)
              tabButtons.current[next]?.focus()
            }}>{label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
        <div className="mo-activity-feed" ref={list} role="log" tabIndex={0}>
          {tab === 'log' ? (
            game.log.length ? <ul>{game.log.slice(-100).map(entry => (
              <li key={entry.id}><small>第 {entry.turnNumber} 回合</small><span>{entry.message}</span></li>
            ))}</ul> : <p className="mo-muted">暂无战报。</p>
          ) : (
            chatMessages.length ? <ul>{chatMessages.map((message, index) => (
              <li key={`${message.timestamp}-${index}`}>
                <small>{clockFormat.format(message.timestamp)} · {message.playerName}</small><span>{message.message}</span>
              </li>
            ))}</ul> : <p className="mo-muted">暂无聊天消息。</p>
          )}
        </div>
        {tab === 'chat' && (
          <form className="mo-chat-form" onSubmit={event => {
            event.preventDefault()
            if (connectionStatus === 'connected' && text.trim() && sendMessage({ type: 'chat', message: text.trim() })) setText('')
          }}>
            <input aria-label="聊天内容" placeholder="输入消息，回车发送" value={text}
              onChange={event => setText(Array.from(event.currentTarget.value).slice(0, 200).join(''))} />
            <button type="submit" disabled={!text.trim() || connectionStatus !== 'connected'}>发送</button>
          </form>
        )}
      </div>
    </section>
  )
}
