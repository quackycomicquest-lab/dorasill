import { describe, expect, it } from 'vitest'
import { MahjongGame } from '../engine/game/game'
import { efficiencyBot } from '../engine/game/simpleBots'
import { getPlayerView } from '../engine/game/view'
import { buildReplay, findFrame, nextJunme, nextRound, prevJunme, prevRound, roundStart } from './replay'

const settings = { length: 'tonpuu', strength: 2, evalMode: 'light', aiSpeed: 'fast' } as const

/** 牌効率ボットで n 手進めた対局の記録 */
function played(n: number) {
  const game = new MahjongGame({ seed: 11, config: { length: 'tonpuu' } })
  for (let i = 0; i < n && game.phase.type !== 'gameEnd'; i++) {
    if (game.phase.type === 'roundEnd') {
      game.apply({ type: 'nextRound' })
      continue
    }
    game.apply(efficiencyBot(getPlayerView(game, game.pendingSeats()[0])))
  }
  return { seed: 11, settings, actions: game.state.actions, final: game }
}

describe('牌譜の再生', () => {
  const rec = played(600)
  const frames = buildReplay(rec, new Set())

  it('最後のコマは、保存した時点の盤面と同じ', () => {
    const lastFrame = frames[frames.length - 1]
    expect(lastFrame.index).toBe(rec.actions.length)
    expect(lastFrame.action).toBeNull()
    const final = getPlayerView(rec.final, 0)
    expect(lastFrame.view.players.map((p) => p.river.length)).toEqual(final.players.map((p) => p.river.length))
    expect(lastFrame.hands[0].map((t) => t.id).sort()).toEqual(final.hand.map((t) => t.id).sort())
  })

  it('見送りはコマにしない。評価した見送りだけはコマにする', () => {
    const passIndex = rec.actions.findIndex((a) => a.type === 'pass')
    expect(passIndex).toBeGreaterThanOrEqual(0)
    expect(frames.some((f) => f.index === passIndex)).toBe(false)
    const withPass = buildReplay(rec, new Set([passIndex]))
    expect(withPass.find((f) => f.index === passIndex)?.action?.type).toBe('pass')
  })

  it('配牌直後は0巡目で、打牌のたびに巡目が増えていく', () => {
    expect(frames[0].junme).toBe(0)
    const start = roundStart(frames, 5)
    expect(start).toBe(0)
    for (let i = 1; i < frames.length; i++) {
      if (frames[i].view.roundIndex === frames[i - 1].view.roundIndex) {
        expect(frames[i].junme).toBeGreaterThanOrEqual(frames[i - 1].junme)
      }
    }
  })

  it('局と巡目の移動', () => {
    const second = nextRound(frames, 0)
    expect(frames[second].view.roundIndex).toBe(1)
    expect(frames[second].junme).toBe(0)
    // 局の途中から「前の局」はその局の最初へ、局の最初からは前の局の最初へ
    expect(prevRound(frames, second + 3)).toBe(second)
    expect(prevRound(frames, second)).toBe(0)
    const j = nextJunme(frames, 0)
    expect(frames[j].junme).toBe(1)
    expect(prevJunme(frames, j)).toBe(0)
  })

  it('条件に合うコマを前後に探す', () => {
    const isRoundEnd = (f: (typeof frames)[number]) => f.result !== null
    const end = findFrame(frames, 0, 1, isRoundEnd)
    expect(end).not.toBeNull()
    expect(frames[end!].action?.type).toBe('nextRound')
    expect(findFrame(frames, 0, -1, isRoundEnd)).toBeNull()
  })
})
