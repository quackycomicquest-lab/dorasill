/**
 * Miai との突き合わせ（npx tsx bench/miai-compare.ts [半荘数=6] [full|light] [bot=S]）
 *
 * AI 同士の対局で、席0の手番の判断（打牌・立直・ツモ和了・カン・九種九牌）を DORASILL の評価エンジンにかけ、
 * 同じ局面で Miai（自己対局で学習した麻雀AI）が選ぶ手と比べる。
 * - 一致率：DORASILL の最善手と、Miai の第1候補が同じか
 * - Miai から見た損失：DORASILL の最善手は、Miai の第1候補より何点ぶん悪いか（Miai の価値を終局の点に直したもの）
 * - DORASILL から見た損失：Miai の第1候補は、DORASILL の最善手より何点悪いか（局の収支の期待値の差）
 * 両方が大きい局面が「意見が割れた局面」。一覧を local-data/miai/ に保存する（あとで1局面ずつ調べる）。
 *
 * Miai は外の物差しとして使うだけ（Miai Model License 1.0 §1「比べて評価するだけのモデルは派生モデルではない」）。
 * 準備は docs/miai-compare.md。Miai の価値は順位ボーナスを含む。公式の bot（A・B・C・H）は順位ボーナスが素点よりずっと大きいので、
 * 素点の期待値だけを見る DORASILL と比べるときは、順位ボーナスを最小にした bot S（[1, 1, 1, 12]）を使う。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { evaluateDecision } from '../src/engine/evaluator/evaluate'
import { EVALUATOR_VERSION, type Evaluation, type EvaluationMode } from '../src/engine/evaluator/types'
import { MahjongGame } from '../src/engine/game/game'
import type { Action, Seat } from '../src/engine/game/types'
import { autoDiscardAction, getPlayerView, type PlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'
import { MikiriProcess, miaiPaths, missingMiai, rewardScale, type MiaiStep } from './miai/mikiri'
import { mjaiTile, MjaiStream, parseMjaiTile, type MjaiEvent } from './miai/mjai'

const games = Number(process.argv[2] ?? 6)
const mode = (process.argv[3] ?? 'full') as EvaluationMode
const bot = process.argv[4] ?? 'S'
/** 損失がこれ以上なら「大きな食い違い」（点） */
const BIG = 500
/** 同時に打つ半荘の数 */
const PARALLEL = Number(process.env.PARALLEL ?? 4)
/** 何番目の半荘から始めるか（半荘を分けて、何本かのプロセスで並べて動かすとき） */
const FROM = Number(process.env.FROM ?? 0)

const paths = miaiPaths()
const missing = missingMiai(paths)
if (missing.length) {
  console.error(`Miai が見つかりません：${missing.join('、')}\n準備は docs/miai-compare.md を見てください。`)
  process.exit(1)
}
const scale = rewardScale(paths, bot)

/** 手番の行動を、DORASILL と Miai で共通のキーにする（打牌は種類・赤・立直の有無） */
function actionKey(view: PlayerView, a: Action): string | null {
  switch (a.type) {
    case 'discard': {
      const t = view.hand.find((h) => h.id === a.tileId)!
      return `d:${t.kind}:${t.red ? 'r' : ''}:${a.riichi ? 'R' : ''}`
    }
    case 'tsumo':
      return 'tsumo'
    case 'ankan':
      return `ankan:${a.kind}`
    case 'kakan':
      return `kakan:${view.hand.find((h) => h.id === a.tileId)!.kind}`
    case 'kyuushu':
      return 'kyuushu'
    default:
      return null
  }
}

function miaiKey(e: MjaiEvent | null): string | null {
  if (!e) return null
  const t = (s: unknown) => parseMjaiTile(String(s))!
  switch (e.type) {
    case 'dahai':
    case 'reach_dahai': {
      const p = t(e.pai)
      return `d:${p.kind}:${p.red ? 'r' : ''}:${e.type === 'reach_dahai' ? 'R' : ''}`
    }
    case 'hora':
      return 'tsumo'
    case 'ankan':
      return `ankan:${t((e.consumed as string[])[0]).kind}`
    case 'kakan':
      return `kakan:${t(e.pai).kind}`
    case 'ryukyoku':
      return 'kyuushu'
    default:
      return null
  }
}

/** Miai の候補を共通のキーごとにまとめ、第1候補との価値の差（点、0以下）にする */
function miaiValues(step: MiaiStep): Map<string, number> | null {
  if (!step.acted || step.temperature === undefined) return null
  const byKey = new Map<string, number>()
  for (const o of step.top_k) {
    const k = miaiKey(o.mjai)
    // 同じ牌のツモ切りと手出しは、良い方を取る
    if (k !== null) byKey.set(k, Math.max(byKey.get(k) ?? -Infinity, o.logit))
  }
  if (byKey.size === 0) return null
  const top = Math.max(...byKey.values())
  // 候補 i の価値 = 共通の値 + temperature × (logit_i − 平均)。差だけを見るので logit の差 × temperature
  for (const [k, l] of byKey) byKey.set(k, (l - top) * step.temperature * scale.pointsPerUnit)
  return byKey
}

interface Row {
  game: number
  decisionId: number
  round: string
  hand: string
  threat: boolean
  riichiChoice: boolean
  shanten: number
  dorasillBest: string
  miaiTop: string
  aiChosen: string
  agree: boolean
  aiAgree: boolean
  /** Miai から見た、DORASILL の最善手の損失（点） */
  miaiLossOfDorasill: number
  /** DORASILL から見た、Miai の第1候補の損失（点） */
  dorasillLossOfMiai: number
  dorasillScoreOfMiai: number | null
}

const labelOf = (key: string): string => {
  if (!key.startsWith('d:')) return key
  const [, kind, red, riichi] = key.split(':')
  return `${riichi ? '立直 ' : ''}${mjaiTile(Number(kind), red === 'r')}`
}
const handOf = (view: PlayerView) =>
  [...view.hand]
    .sort((a, b) => a.kind - b.kind)
    .map((t) => mjaiTile(t.kind, t.red))
    .join('') + (view.players[view.seat].melds.length ? ` +${view.players[view.seat].melds.length}副露` : '')

const profiles = [makeProfile('value', 3), makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('speed', 2)]
const rows: Row[] = []
let skipped = 0
const t0 = performance.now()
let miaiMs = 0
let evalMs = 0

/** 半荘1つを打ち、席0の手番の判断を比べて rows に足す（Miai は子プロセスなので、半荘どうしを並べて動かせる） */
async function playGame(g: number): Promise<void> {
  const seed = 700000 + g
  const rand = createRng(seed)
  const bots = profiles.map((p) => createAiBot(p, rand))
  const game = new MahjongGame({ seed })
  const stream = new MjaiStream(game, 0)
  const miai = new MikiriProcess(paths, 0, bot)
  let last: MiaiStep = await miai.feed({ type: 'start_game' })
  const sync = async () => {
    const t = performance.now()
    for (const ev of stream.drain()) last = await miai.feed(ev)
    miaiMs += performance.now() - t
  }
  await sync()

  while (game.phase.type !== 'gameEnd') {
    if (game.phase.type === 'roundEnd') {
      game.apply({ type: 'nextRound' })
      await sync()
      continue
    }
    const seat = game.pendingSeats()[0] as Seat
    const view = getPlayerView(game, seat)
    const action = bots[seat](view)
    const keys = new Set(view.legalActions.map((a) => actionKey(view, a)).filter((k) => k !== null))
    if (seat === 0 && !view.responseTo && keys.size > 1 && !autoDiscardAction(view)) {
      const values = miaiValues(last)
      const te = performance.now()
      const e: Evaluation = evaluateDecision(view, action, { mode, seed: view.decisionId })
      if (!values || !e.best || e.candidates.length === 0) skipped++
      else {
        const dBest = actionKey(view, e.best.action)!
        const mTop = [...values.entries()].reduce((a, b) => (b[1] > a[1] ? b : a))[0]
        const mCand = e.candidates.find((c) => actionKey(view, c.action) === mTop)
        const mValue = values.get(dBest)
        if (!mCand || mValue === undefined) skipped++
        else {
          // Miai の第1候補を選んだときの DORASILL の評価点（同じ局面・同じ乱数で評価し直す）
          // （e は対局 AI が実際に打った手の評価なので、それが Miai の手と同じときだけ使い回せる）
          const asMiai = actionKey(view, action) === mTop ? e : evaluateDecision(view, mCand.action, { mode, seed: view.decisionId })
          evalMs += performance.now() - te
          const r = view.round
          rows.push({
            game: g,
            decisionId: view.decisionId,
            round: `${mjaiTile(r.wind)}${r.dealer + 1}局${r.honba}本場 残り${view.wallRemaining}`,
            hand: handOf(view),
            threat: e.analysis.threats.length > 0,
            riichiChoice: view.legalActions.some((a) => a.type === 'discard' && a.riichi),
            shanten: e.best.shanten,
            dorasillBest: labelOf(dBest),
            miaiTop: labelOf(mTop),
            aiChosen: labelOf(actionKey(view, action)!),
            agree: dBest === mTop,
            aiAgree: actionKey(view, action) === mTop,
            miaiLossOfDorasill: Math.round(-mValue),
            dorasillLossOfMiai: Math.max(0, Math.round(e.best.ev - mCand.ev)),
            dorasillScoreOfMiai: asMiai.score,
          })
        }
      }
    }
    game.apply(action)
    await sync()
  }
  miai.close()
  process.stderr.write(`  半荘${g} 終了（ここまで ${rows.length}局面）\n`)
}

// Miai の計算（1イベント約30ms）を待つあいだに、ほかの半荘の DORASILL の評価を進める
const queue = Array.from({ length: games }, (_, g) => FROM + g)
await Promise.all(
  Array.from({ length: Math.min(PARALLEL, games) }, async () => {
    for (let g = queue.shift(); g !== undefined; g = queue.shift()) await playGame(g)
  }),
)
rows.sort((a, b) => a.game - b.game || a.decisionId - b.decisionId)

// ---------------------------------------------------------------------------
// 集計

const pct = (x: number) => `${(x * 100).toFixed(1)}%`
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
function line(name: string, rs: Row[]) {
  if (rs.length === 0) return
  const agree = rs.filter((r) => r.agree).length / rs.length
  const ai = rs.filter((r) => r.aiAgree).length / rs.length
  const mLoss = avg(rs.map((r) => r.miaiLossOfDorasill))
  const dLoss = avg(rs.map((r) => r.dorasillLossOfMiai))
  const big = rs.filter((r) => r.miaiLossOfDorasill >= BIG).length / rs.length
  const scores = rs.map((r) => r.dorasillScoreOfMiai).filter((s): s is number => s !== null)
  console.log(
    `${name.padEnd(10, '　')} ${String(rs.length).padStart(5)}  ${pct(agree).padStart(6)}  ${pct(ai).padStart(6)}  ${mLoss.toFixed(0).padStart(6)}  ${pct(big).padStart(6)}  ${dLoss.toFixed(0).padStart(6)}  ${avg(scores).toFixed(1).padStart(6)}`,
  )
}

const secs = `${((performance.now() - t0) / 1000).toFixed(0)}秒（並列 ${PARALLEL}・Miai の待ち ${(miaiMs / 1000).toFixed(0)}秒・DORASILL の評価 ${(evalMs / 1000).toFixed(0)}秒）`
console.log(
  `\n■ Miai との突き合わせ（${EVALUATOR_VERSION}・${mode}／Miai 4p-2612・bot ${bot}・${games}半荘・${rows.length}局面・対象外 ${skipped}・${secs}）`,
)
console.log(
  `Miai の目標：重み [${scale.weights.join(', ')}]、順位ボーナス ${scale.placeBonus.map((b) => Math.round(b)).join(' / ')}点。価値 1単位 = ${Math.round(scale.pointsPerUnit)}点（順位ボーナスを点に直した分を含む）`,
)
console.log(`${'区分'.padEnd(10, '　')}  局面  一致率  AI一致  Miai損失  ${BIG}点+   DS損失  Miai手の評価点`)
line('全体', rows)
line('脅威なし', rows.filter((r) => !r.threat))
line('脅威あり（押し引き）', rows.filter((r) => r.threat))
line('立直を選べる', rows.filter((r) => r.riichiChoice))
line('最善が聴牌', rows.filter((r) => r.shanten === 0))
line('最善が1向聴', rows.filter((r) => r.shanten === 1))
line('最善が2向聴以上', rows.filter((r) => r.shanten >= 2))
console.log('  一致率：DORASILL の最善手 = Miai の第1候補　AI一致：対局AIの実際の手 = Miai の第1候補')
console.log(`  Miai損失：Miai から見た DORASILL 最善手の損失（平均点）　${BIG}点+：その損失が ${BIG}点以上の割合`)
console.log('  DS損失：DORASILL から見た Miai の第1候補の損失（平均点）　Miai手の評価点：Miai の手を選んだときの DORASILL の評価点')

const split = [...rows]
  .filter((r) => !r.agree)
  .sort((a, b) => b.miaiLossOfDorasill + b.dorasillLossOfMiai - (a.miaiLossOfDorasill + a.dorasillLossOfMiai))
console.log('\n意見が大きく割れた局面（Miai損失＋DS損失の大きい順）')
for (const r of split.slice(0, 12)) {
  console.log(
    `  半荘${r.game} #${r.decisionId} ${r.round} ${r.threat ? '[脅威]' : ''} ${r.hand}  DORASILL ${r.dorasillBest} / Miai ${r.miaiTop}  (Miai損失 ${r.miaiLossOfDorasill}・DS損失 ${r.dorasillLossOfMiai}・評価点 ${r.dorasillScoreOfMiai})`,
  )
}

const dir = process.env.MIAI_DIR ?? 'local-data/miai'
mkdirSync(join(dir, 'compare'), { recursive: true })
const file = join(dir, 'compare', `${EVALUATOR_VERSION}-${mode}-${bot}-${games}g${FROM ? `-from${FROM}` : ''}.json`)
writeFileSync(file, JSON.stringify({ engine: EVALUATOR_VERSION, mode, bot, games, scale, rows }, null, 1))
console.log(`\n局面の一覧：${file}`)
