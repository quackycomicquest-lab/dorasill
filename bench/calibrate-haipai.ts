/**
 * 配牌の偏差値の基準を作る（src/engine/coach/haipai.ts が使う calibration.json の haipai）
 *
 *   npx tsx bench/calibrate-haipai.ts collect <半荘数> <seed開始> <出力.json>   … 配牌の価値を集める（並列に何本も走らせる）
 *   npx tsx bench/calibrate-haipai.ts merge <入力.json...>                      … まとめて分布表を書き込む
 *
 * AI 同士の対局で、各席の「最初の自分の番」（配牌＋第1ツモの14枚）を評価エンジンで評価し、最善の候補の局収支の見込み（ev）を集める。
 * アプリでは、最初の打牌の評価の best.ev をこの分布と比べて「上位何%か」を出し、偏差値に直して表示する。
 * 親と子は同じ牌姿でも価値が違う（親の和了は1.5倍）ので分ける。評価の精度（高精度／軽量）で最善の ev のぶれ方が違うので、
 * 同じ局面を両方で評価して別々の表にする。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { isFirstOwnTurn } from '../src/engine/coach/haipai'
import { evaluateDecision } from '../src/engine/evaluator/evaluate'
import type { EvaluationMode } from '../src/engine/evaluator/types'
import { MahjongGame } from '../src/engine/game/game'
import type { Action, Seat } from '../src/engine/game/types'
import { getPlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'

const PROFILES = [makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('value', 3), makeProfile('speed', 2)]
const MODES: EvaluationMode[] = ['full', 'light']
/** 分布表の点の数（0%, 1%, …, 100% の分位点） */
const QUANTILES = 101

type Samples = Record<EvaluationMode, { dealer: number[]; nonDealer: number[] }>

function collect(games: number, seedStart: number, out: string) {
  const samples: Samples = { full: { dealer: [], nonDealer: [] }, light: { dealer: [], nonDealer: [] } }
  const t0 = performance.now()
  for (let g = 0; g < games; g++) {
    const seed = seedStart + g
    const rand = createRng(seed * 977)
    const bots: Record<number, (v: ReturnType<typeof getPlayerView>) => Action> = {}
    for (let s = 0; s < 4; s++) bots[s] = createAiBot(PROFILES[(s + seed) % 4], rand)
    const game = new MahjongGame({ seed })
    while (game.phase.type !== 'gameEnd') {
      if (game.phase.type === 'roundEnd') {
        game.apply({ type: 'nextRound' })
        continue
      }
      const seat = game.pendingSeats()[0] as Seat
      const view = getPlayerView(game, seat)
      const action = bots[seat](view)
      if (isFirstOwnTurn(view)) {
        const discard = view.legalActions.find((a) => a.type === 'discard') ?? action
        const dealer = view.round.dealer === seat
        for (const mode of MODES) {
          const e = evaluateDecision(view, discard, { mode, seed: seed * 131 + view.decisionId })
          if (e.best) samples[mode][dealer ? 'dealer' : 'nonDealer'].push(Math.round(e.best.ev))
        }
      }
      game.apply(action)
    }
    if ((g + 1) % 5 === 0) {
      const n = samples.full.dealer.length + samples.full.nonDealer.length
      console.log(`${g + 1}/${games}半荘 ${n}配牌（${((performance.now() - t0) / 1000).toFixed(0)}秒）`)
    }
  }
  writeFileSync(out, JSON.stringify(samples))
}

function quantiles(values: number[]): number[] {
  const v = [...values].sort((a, b) => a - b)
  return Array.from({ length: QUANTILES }, (_, i) => {
    const pos = (i / (QUANTILES - 1)) * (v.length - 1)
    const lo = Math.floor(pos)
    const hi = Math.ceil(pos)
    return Math.round(v[lo] + (v[hi] - v[lo]) * (pos - lo))
  })
}

function merge(files: string[]) {
  const all: Samples = { full: { dealer: [], nonDealer: [] }, light: { dealer: [], nonDealer: [] } }
  for (const f of files) {
    const s = JSON.parse(readFileSync(f, 'utf8')) as Samples
    for (const mode of MODES) {
      all[mode].dealer.push(...s[mode].dealer)
      all[mode].nonDealer.push(...s[mode].nonDealer)
    }
  }
  const table = Object.fromEntries(
    MODES.map((mode) => [
      mode,
      { dealer: quantiles(all[mode].dealer), nonDealer: quantiles(all[mode].nonDealer) },
    ]),
  )
  const n = { dealer: all.full.dealer.length, nonDealer: all.full.nonDealer.length }
  const file = new URL('../src/engine/calibration/calibration.json', import.meta.url)
  const json = JSON.parse(readFileSync(file, 'utf8'))
  json.haipai = { ...table, n }
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n')
  for (const mode of MODES) {
    for (const who of ['dealer', 'nonDealer'] as const) {
      const q = (table[mode] as Record<string, number[]>)[who]
      console.log(`${mode} ${who === 'dealer' ? '親' : '子'}（${all[mode][who].length}）: 下位10% ${q[10]} ／ 中央 ${q[50]} ／ 上位10% ${q[90]} ／ 上位2% ${q[98]}`)
    }
  }
}

const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'collect') collect(Number(args[0] ?? 10), Number(args[1] ?? 900000), args[2] ?? 'haipai.json')
else if (cmd === 'merge') merge(args)
else console.log('使い方: collect <半荘数> <seed開始> <出力.json> ／ merge <入力.json...>')
