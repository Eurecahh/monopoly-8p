import { applyAction } from './engine.js'
import { decideBotAction } from './ai.js'
import type { EngineState } from './state.js'
import type { ClientMessage } from '@monopoly/shared'

const MAX_AUTOMATIC_STEPS = 128
const MAX_TIMER_DELAY_MS = 2_147_483_647

function progressionAction(state: EngineState): ClientMessage | null {
  switch (state.phase) {
    case 'waiting_roll': return { type: 'roll_dice' }
    case 'awaiting_buy': return { type: 'skip_property' }
    case 'awaiting_auction': return { type: 'auction_pass' }
    case 'awaiting_trade':
      return state.tradeOffer ? { type: 'respond_trade', offerId: state.tradeOffer.id, accept: false } : null
    case 'turn_end': return { type: 'end_turn' }
    default: return null
  }
}

export class TurnScheduler {
  private state?: EngineState
  private decisionKey?: string
  private timer?: ReturnType<typeof setTimeout>
  private turnNumber = 0
  private automaticSteps = 0

  constructor(
    private readonly botDelayMs: number,
    private readonly onAdvance: (state: EngineState) => void,
  ) {}

  sync(state: EngineState): void {
    if (state.turnNumber !== this.turnNumber) {
      this.turnNumber = state.turnNumber
      this.automaticSteps = 0
    }

    const auction = state.phase === 'awaiting_auction'
    const trade = state.phase === 'awaiting_trade'
    const playerId = auction ? state.auction?.currentBidderId
      : trade ? state.tradeOffer?.toPlayerId : state.currentPlayerId
    const player = state.players.find((candidate) => candidate.id === playerId && !candidate.bankrupt)
    if (state.status !== 'playing' || !player) {
      this.close()
      return
    }

    const automatic = player.isBot || player.autoManaged
    const decisionKey = JSON.stringify([
      state.turnNumber, state.phase, player.id, automatic, state.auction?.highestBid, state.tradeOffer?.id,
    ])
    if (this.decisionKey === decisionKey) {
      this.state = state
      return
    }
    this.close()
    this.state = state
    this.decisionKey = decisionKey

    const { turnTimeLimitSeconds, auctionTimeLimitSeconds, tradeTimeLimitSeconds } = state.settings
    const seconds = auction ? auctionTimeLimitSeconds : trade ? tradeTimeLimitSeconds : turnTimeLimitSeconds
    const deadline = performance.now() + (automatic ? this.botDelayMs : seconds * 1000)
    const schedule = () => {
      const remaining = deadline - performance.now()
      this.timer = setTimeout(() => {
        if (performance.now() < deadline) {
          schedule()
          return
        }
        this.timer = undefined
        this.decisionKey = undefined
        this.advance(player.id)
      }, Math.max(0, Math.min(remaining, MAX_TIMER_DELAY_MS)))
    }
    schedule()
  }

  close(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.decisionKey = undefined
    this.state = undefined
  }

  private advance(playerId: string): void {
    const state = this.state
    if (!state) return

    let action = this.automaticSteps < MAX_AUTOMATIC_STEPS ? decideBotAction(state, playerId) : null
    let result = action && applyAction(state, playerId, action)
    if (!result?.ok) {
      // Finish the phase if the AI cannot progress or has exhausted its action budget.
      action = progressionAction(state)
      result = action && applyAction(state, playerId, action)
    }
    if (result?.ok) {
      this.automaticSteps += 1
      this.onAdvance(result.state)
    }
  }
}
