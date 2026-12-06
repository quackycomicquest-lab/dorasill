/**
 * 配牌の方針（押し引きの4分類）の区切りを作る（src/engine/coach/haipai.ts が使う calibration.json の haipai）
 *
 *   npx tsx bench/calibrate-haipai.ts collect <半荘数> <seed開始> <出力.json>   … 配牌の和了率・打点を集める（並列に何本も走らせる）
 *   npx tsx bench/calibrate-haipai.ts merge <入力.json...>                      … まとめて区切りを書き込む
 *
 * AI 同士の対局で、各席の「最初の自分の番」（配牌＋第1ツモの14枚）を評価エンジンで評価し、最善の候補の
 * 和了率（winRate）と和了したときの平均点（winValue）を集める。どちらも自分の手と見えている牌だけから出る値。
 * 区切りは全配牌（親も子も一緒）の中央値：和了率が中央値以上なら「速い」、打点が中央値以上なら「高い」。
 * 評価の精度（高精度／軽量）で値の出方が少し違うので、同じ局面を両方で評価して別々に区切る。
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

type Sample = { dealer: boolean; winRate: number; winValue: number }
type Samples = Record<EvaluationMode, Sample[]>

function collect(games: number, seedStart: number, out: string) {
  const samples: Samples = { full: [], light: [] }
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
          if (e.best) samples[mode].push({ dealer, winRate: e.best.winRate, winValue: Math.round(e.best.winValue) })
        }
      }
      game.apply(action)
    }
    if ((g + 1) % 5 === 0) {
      const n = samples.full.length
      console.log(`${g + 1}/${games}半荘 ${n}配牌（${((performance.now() - t0) / 1000).toFixed(0)}秒）`)
    }
  }
  writeFileSync(out, JSON.stringify(samples))
}

function quantile(values: number[], p: number): number {
  const v = [...values].sort((a, b) => a - b)
  const pos = p * (v.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return v[lo] + (v[hi] - v[lo]) * (pos - lo)
}

function merge(files: string[]) {
  const all: Samples = { full: [], light: [] }
  for (const f of files) {
    const s = JSON.parse(readFileSync(f, 'utf8')) as Samples
    for (const mode of MODES) all[mode].push(...s[mode])
  }
  const table = Object.fromEntries(
    MODES.map((mode) => [
      mode,
      {
        fastWinRate: Math.round(quantile(all[mode].map((x) => x.winRate), 0.5) * 1000) / 1000,
        highWinValue: Math.round(quantile(all[mode].map((x) => x.winValue), 0.5) / 100) * 100,
      },
    ]),
  )
  const file = new URL('../src/engine/calibration/calibration.json', import.meta.url)
  const json = JSON.parse(readFileSync(file, 'utf8'))
  json.haipai = { ...table, n: all.full.length }
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n')
  for (const mode of MODES) {
    const xs = all[mode]
    const q = (vals: number[]) => [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => quantile(vals, p))
    console.log(`${mode}（${xs.length}配牌）`)
    console.log(`  和了率 10/25/50/75/90%: ${q(xs.map((x) => x.winRate)).map((v) => (v * 100).toFixed(1) + '%').join(' / ')}`)
    console.log(`  打点   10/25/50/75/90%: ${q(xs.map((x) => x.winValue)).map((v) => Math.round(v)).join(' / ')}`)
    const t = table[mode] as { fastWinRate: number; highWinValue: number }
    const cell = (fast: boolean, high: boolean) =>
      xs.filter((x) => x.winRate >= t.fastWinRate === fast && x.winValue >= t.highWinValue === high).length
    console.log(`  区切り 和了率 ${(t.fastWinRate * 100).toFixed(1)}% ／ 打点 ${t.highWinValue}点`)
    console.log(
      `  全力で押す ${cell(true, true)} ／ 先制を取りに行く ${cell(true, false)} ／ 手を育てる ${cell(false, true)} ／ 降り気味 ${cell(false, false)}`,
    )
  }
}

const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'collect') collect(Number(args[0] ?? 10), Number(args[1] ?? 900000), args[2] ?? 'haipai.json')
else if (cmd === 'merge') merge(args)
else console.log('使い方: collect <半荘数> <seed開始> <出力.json> ／ merge <入力.json...>')
