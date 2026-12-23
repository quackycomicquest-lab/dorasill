import { describe, expect, it } from 'vitest'
import { MahjongGame } from '../engine/game/game'
import { efficiencyBot } from '../engine/game/simpleBots'
import { getPlayerView } from '../engine/game/view'
import { buildReplay, findFrame, isStop, nextRound, prevRound, roundStart } from './replay'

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

  it('配牌直後は1巡目で、局の中で巡目が戻らない', () => {
    expect(frames[0].junme).toBe(1)
    const start = roundStart(frames, 5)
    expect(start).toBe(0)
    for (let i = 1; i < frames.length; i++) {
      if (frames[i].view.roundIndex === frames[i - 1].view.roundIndex) {
        expect(frames[i].junme).toBeGreaterThanOrEqual(frames[i - 1].junme)
      }
    }
  })

  it('局の移動', () => {
    const second = nextRound(frames, 0)
    expect(frames[second].view.roundIndex).toBe(1)
    expect(frames[second].junme).toBe(1)
    // 局の途中から「前の局」はその局の最初へ、局の最初からは前の局の最初へ
    expect(prevRound(frames, second + 3)).toBe(second)
    expect(prevRound(frames, second)).toBe(0)
  })

  it('巡目を送ると、自分の打牌をひとつも飛ばさずに止まり、局の終わりでも止まる', () => {
    const stops: number[] = []
    for (let i: number | null = isStop(frames[0]) ? 0 : findFrame(frames, 0, 1, isStop); i !== null; i = findFrame(frames, i, 1, isStop)) stops.push(i)
    const mine = rec.actions.flatMap((a, i) => (a.type === 'discard' && a.seat === 0 ? [i] : []))
    expect(mine.length).toBeGreaterThan(0)
    const stopped = new Set(stops.map((i) => frames[i].index))
    expect(mine.filter((i) => !stopped.has(i))).toEqual([])
    const ends = frames.flatMap((f, i) => (f.result ? [i] : []))
    expect(ends.filter((i) => !stops.includes(i))).toEqual([])
    // 止まるのは自分の行動・局の終わり・最後だけ（他家の打牌では止まらない）
    for (const i of stops) {
      const a = frames[i].action
      expect(a === null || a.type === 'nextRound' || a.seat === 0).toBe(true)
    }
    // 戻るときも同じところに止まる
    expect(findFrame(frames, stops[5], -1, isStop)).toBe(stops[4])
  })

  it('条件に合うコマを前後に探す', () => {
    const isRoundEnd = (f: (typeof frames)[number]) => f.result !== null
    const end = findFrame(frames, 0, 1, isRoundEnd)
    expect(end).not.toBeNull()
    expect(frames[end!].action?.type).toBe('nextRound')
    expect(findFrame(frames, 0, -1, isRoundEnd)).toBeNull()
  })
})
