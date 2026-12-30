/**
 * 打牌候補ごとの期待値シミュレーション（仕様 §3 Evaluator の E2〜E4）
 *
 * 見えていない牌（自分の手・河・副露・ドラ表示牌以外）を一様に並べ替え、
 * 「他家3人の打牌 → 自分のツモ」を山が尽きるまで繰り返して、この局の収支を推定する。
 * 他家の手牌は使わない（仕様 §4-1）。
 *
 * 分散を減らす工夫:
 * - 全候補で同じ乱数列（同じツモ順）を使い、候補間の差を比べやすくする
 * - 放銃と他家の和了は抽選せず「生き残り確率」を掛けていく（期待値で計算）。他家の和了で終わる分には、
 *   実測した平均失点（他家のツモの支払い）を掛ける（降りて局が長引くほど、他家のツモで払う見込みが増える）
 *
 * 自分の打ち方（シミュレーション内の方針）:
 * - 有効牌を引いたら向聴数が最も進む打牌。その中で受け入れ（聴牌なら待ちの残り枚数）が最も多いものを選ぶ
 *   （聴牌に取るときはフリテンにならない待ちを優先。脅威があるときは安全度がほぼ同じ打牌の中から選ぶ）
 * - 有効牌でなくても、ツモ牌の方が手の中で最も孤立した牌より役立つなら入れ替える（形の改善）
 * - 他家の捨て牌は、向聴数が進み、役（役牌・対々和・断幺九・混一色）の見込みがあれば鳴く
 *   （役牌のポン以外は鳴いた後が2向聴以内のとき。チーは上家の捨て牌だけ。立直中・立直者がいて遠いときは鳴かない）
 *   鳴ける牌が出る割合は、他家が切る牌の種類の偏り（序盤は字牌・1・9 が多く 3〜7 が少ない。実測）で決める
 *   鳴いたらすぐ打牌し、間の打ち手を飛ばして手番が進む
 * - 立直者がいて2向聴以上なら、最も安全な牌を切って降りる（2副露以上の仕掛けだけなら降りずに手を進める。打牌ごとの放銃率は入る）
 * - 脅威があって聴牌（立直していない）なら、聴牌を保てる打牌ごとに「聴牌を続ける見込み（和了の見込み × 和了点 ＋ 聴牌料）」と
 *   「その牌の放銃率 × 放銃したときの失点」を比べ、差が最も大きい打牌を選ぶ。どれも損なら降りる（聴牌に取るときも同じ）
 * - 脅威がなくダマで聴牌しているときは、待ちが良くなる（見込みが1割以上増える）ツモなら待ちを替える（手変わり）。
 *   門前で待ちを替えたら、そこで立直する
 * - 脅威があって1向聴なら、向聴数を保てる牌のうち安全なものを切る（回し打ち）。それが危険なら降りる
 *   （立直が2人以上なら、ほぼ現物でしか回さず、聴牌に取るために危険な牌も切らない）
 * - 立直者がいるとき、立直の後に誰かが切って通った牌は、その立直者には以後安全（現物）になる
 * - 役のない仕掛け（形式聴牌）は和了できず、脅威が見えたら降りる。流局時の聴牌料は「他家の立直が出なかった割合」だけ見込む
 * - 門前で聴牌したら立直（立直後はツモ切り）。ただし打牌時点で聴牌の候補は、その候補の立直・ダマのまま進める（手変わりで待ちを替えたら立直する）
 */

import { discardFrequency, drawPayment, riichiBonusRate, tenpaiRonRate, type SelfState } from '../calibration/calibration'
import { createRng } from '../game/wall'
import type { PlayerView } from '../game/view'
import { waitingKinds } from '../rules/agari'
import { calculateHandValue } from '../rules/score'
import { chiitoitsuShanten, kokushiShanten, regularAdvancingKinds, regularShantenUnadjusted } from '../rules/shanten'
import { KIND_COUNT, type PhysicalTile, type TileKind } from '../rules/tile'
import type { Meld } from '../rules/types'
import { seatWindOf } from '../ai/value'

/** 山の牌（SimSetup.pool）で、赤5に付ける印。牌の種類は 0〜33 なので、下の6ビットが種類になる */
export const RED = 64
const KIND_MASK = 63
/** 赤5の持ち方（種類ごとに最大1枚なので、萬子・筒子・索子の3ビットで表す） */
const redBit = (k: TileKind) => 1 << Math.floor(k / 9)
const isFive = (k: TileKind) => k < 27 && k % 9 === 4

export interface StateSeq {
  now: Float64Array
  later: Float64Array
}

export interface SimSetup {
  view: PlayerView
  melds: Meld[]
  menzen: boolean
  /** 見えていない牌の種類（重複あり）。赤5は種類に RED を足した値で入れる */
  pool: number[]
  /** 種類ごとの放銃確率（脅威全員の合計、0〜0.5） */
  dealInProb: Float64Array
  /** 種類ごとの放銃時の失点 */
  dealInLoss: Float64Array
  /** dealInProb のうち立直者に対する分（立直の後にその牌が通れば、以後は安全になる） */
  riichiDealInProb: Float64Array
  /** 立直者が見えているか */
  riichiVisible: boolean
  /** 見えている立直者の数 */
  riichiCount: number
  /** 自分の t 回目のツモまでの他家のツモ1回ごとに、他家が新たに立直する確率（立直者が見えていないときだけ使う。now だけを読む） */
  riichiAppear: Record<SelfState, StateSeq>
  /**
   * 自分の t 回目のツモまでの他家のツモ1回ごとに、自分以外の和了で局が終わる確率（自分の手の状態ごとの実測）。
   * now：評価した時点の脅威のまま、later：この先に立直が出た後（立直者が見えていないとき、calm で混ぜる）
   */
  endHazard: Record<SelfState, StateSeq>
  /** 他家の和了で局が終わったときの平均失点（他家のツモの支払い。実測） */
  otherWinLoss: number
  hasThreat: boolean
  /** 自分の t 回目のツモ後の打牌で、今は見えていない脅威（この先の立直・ダマ聴牌）に放銃する確率（now・later は endHazard と同じ） */
  futureDealIn: Record<SelfState, StateSeq>
  /** その場合の平均失点 */
  futureDealInLoss: number
  /** 自分の河にある牌の種類（フリテン判定） */
  riverKinds: TileKind[]
  /** 場の供託・本場 */
  kyoutaku: number
  honba: number
  /** シミュレーション内で鳴くか（検証で鳴きの効果を切り分けるときは false） */
  allowCalls?: boolean
}

export interface SimCandidate {
  /** この候補で切る牌（スキップなど、切らない場合は null） */
  kind: TileKind | null
  riichi: boolean
  /** 打牌後の手牌（3n+1枚）の種類別枚数 */
  counts: number[]
  /** 打牌後も手に残る赤5の種類 */
  redKinds: TileKind[]
  /** 鳴き・カンで副露が変わる場合の副露 */
  melds?: Meld[]
  /** 鳴きで門前でなくなる場合は false */
  menzen?: boolean
  /** カンの直後など、他家の打牌より先に自分がツモる */
  drawFirst?: boolean
  /** 見逃したロンなど、追加でフリテンになる牌 */
  extraFuriten?: TileKind[]
}

export interface SimOutcome {
  /** 各試行の収支 */
  outcomes: Float64Array
  mean: number
  stdError: number
  winRate: number
  winValue: number
  dealInRate: number
  /** 他家の和了で局が終わった割合（放銃を除く）・流局した割合。和了・放銃と合わせて 1 になる（検証用） */
  otherEndRate: number
  drawRate: number
  /** 和了率のうちツモの分（検証用） */
  tsumoRate: number
}

const RIICHI_STICK = 1000
// 以下の定数は AI 同士の大量対局で実測した値（calibration.json。無ければ経験則の既定値）
const RON_RATE_DAMA_CLOSED = tenpaiRonRate('dama')
const RON_RATE_DAMA_OPEN = tenpaiRonRate('open')
const RON_RATE_RIICHI = tenpaiRonRate('riichi')
const TENPAI_BONUS = drawPayment(true)
const NOTEN_PENALTY = -drawPayment(false)
const RIICHI_BONUS_RATE = riichiBonusRate()

/**
 * 脅威があるときの1向聴：向聴数を保てる最も安全な牌の放銃率がこれを超えるなら降りる。
 * 立直が2人以上なら、ほぼ現物でしか回さない
 */
const ONE_SHANTEN_PUSH_LIMIT = 0.05
const ONE_SHANTEN_PUSH_LIMIT_MULTI = 0.01

/** 向聴数が進まないツモで形を良くするとき、受け入れを数えて比べる打牌の数（多いほど手は速くなるが、計算が重くなる） */
const SHAPE_CANDIDATES = 4

/** 他家がその牌を切って鳴ける割合（見えていない牌から一様に引いた打牌を、牌の種類と山の残りの実測で間引く。1 で頭打ち） */
const callRate = (k: TileKind, wall: number) => Math.min(1, discardFrequency(k, wall))

const isYaochu = (k: TileKind) => k >= 27 || k % 9 === 0 || k % 9 === 8

/** ダマの聴牌で待ちを替えるのは、聴牌を続ける見込みがこの倍率以上に増えるとき（同じくらいの形を行き来しないため） */
const WAIT_CHANGE_GAIN = 1.1
const WAIT_VALUE_CACHE_LIMIT = 50_000

/** 聴牌の形の待ち1つと、その牌で和了したときの点（ロン・ツモ。役がなければ 0） */
interface WaitValue {
  w: TileKind
  ron: number
  tsumo: number
}

/**
 * 余った字牌の対子：対子が3組以上あり、断幺九を狙える（副露が中張牌だけ・么九牌が3枚以下）とき、
 * 役牌でない字牌の対子は雀頭の候補として余っているので、先に崩す（役立ち度から引く）
 */
const SURPLUS_HONOR_PAIR_BIAS = 3
function surplusHonorPair(c: number[], meldKinds: TileKind[][], yakuhai: Set<TileKind>): TileKind[] {
  if (meldKinds.some((m) => m.some(isYaochu))) return []
  let pairs = 0
  let y = 0
  const honors: TileKind[] = []
  for (let k = 0; k < KIND_COUNT; k++) {
    if (c[k] >= 2) pairs++
    if (c[k] > 0 && isYaochu(k)) y += c[k]
    if (k >= 27 && c[k] === 2 && !yakuhai.has(k)) honors.push(k)
  }
  return pairs >= 3 && y <= 3 ? honors : []
}

function fastShanten(c: number[], meldCount: number): number {
  let s = regularShantenUnadjusted(c, meldCount)
  if (meldCount === 0) s = Math.min(s, chiitoitsuShanten(c), kokushiShanten(c))
  return s
}

export function simulateCandidate(setup: SimSetup, cand: SimCandidate, n: number, seed: number): SimOutcome {
  const outcomes = new Float64Array(n)
  let winSum = 0
  let winValueSum = 0
  let dealInSum = 0
  let otherEndSum = 0
  let drawSum = 0
  let tsumoSum = 0
  const initialMelds = cand.melds ?? setup.melds
  const initialMenzen = cand.menzen ?? setup.menzen
  const allowCalls = setup.allowCalls !== false
  const yakuhai = new Set<TileKind>([31, 32, 33, seatWindOf(setup.view), setup.view.round.wind])
  const need = setup.view.wallRemaining
  const poolCount = new Int8Array(KIND_COUNT)
  for (const k of setup.pool) poolCount[k & KIND_MASK]++
  const initialReds = cand.redKinds.reduce((b, k) => b | redBit(k), 0)
  const effCache = effectiveCacheOf(setup)
  /** 聴牌の形ごとの待ちと和了点。この候補の試行どうしで使い回す */
  const waitValueCache = new Map<string, WaitValue[]>()
  const keeperCache = new Map<string, TileKind[]>()

  for (let i = 0; i < n; i++) {
    const rng = createRng(seed + i * 7919)
    // 必要な枚数だけ部分シャッフル
    const pool = setup.pool.slice()
    const m = Math.min(need, pool.length)
    for (let j = 0; j < m; j++) {
      const r = j + Math.floor(rng() * (pool.length - j))
      const t = pool[j]
      pool[j] = pool[r]
      pool[r] = t
    }

    const c = cand.counts.slice()
    /** 今の手牌にある赤5（引いた赤5も打点に数える） */
    let reds = initialReds
    /** 手牌から k が減った後に呼ぶ。同じ5が残っていれば赤を残し、なくなれば赤も手から出る */
    const dropRed = (k: TileKind): boolean => {
      if (!isFive(k) || c[k] > 0 || !(reds & redBit(k))) return false
      reds &= ~redBit(k)
      return true
    }
    // 残り枚数の目安（見えていない枚数 − この試行で自分が引いた分）
    const avail = (k: TileKind) => Math.max(0, poolCount[k] + cand.counts[k] - c[k])
    // 鳴きで変わる副露の状態（試行ごとに初期化）
    let melds = initialMelds
    let meldCount = melds.length
    let menzen = initialMenzen
    const meldKinds: TileKind[][] = melds.map((m) => m.tiles.map((t) => t.kind))
    let shanten = fastShanten(c, meldCount)
    // 最初から聴牌している候補は「立直するか」をこの打牌で決めているので、途中で立直しない（手変わりで待ちを替えたら立直する）
    const decidedAtStart = shanten === 0
    let waitChanged = false
    let riichi = cand.riichi
    let stickWeight = riichi ? 1 : 0 // 立直棒を払っている確率の重み
    const furiten = new Set<TileKind>(setup.riverKinds)
    if (cand.kind !== null) furiten.add(cand.kind)
    for (const k of cand.extraFuriten ?? []) furiten.add(k)

    // 牌ごとの放銃率（立直の後に通った牌は、その立直者には安全になるので下がっていく）
    const danger = Float64Array.from(setup.dealInProb)
    const passed = (k: TileKind) => {
      if (setup.riichiDealInProb[k] > 0) danger[k] = Math.max(0, setup.dealInProb[k] - setup.riichiDealInProb[k])
    }
    // 他家の立直がまだ出ていない確率（立直者が見えていないとき）
    let calm = 1

    /** 自分の手の状態（endHazard・futureDealIn の分け方） */
    const selfState = (): SelfState =>
      riichi ? 'riichi' : shanten >= 2 ? 'far' : shanten === 1 ? 'one' : menzen ? 'dama' : 'open'
    /** t 回目の値。立直者が見えていなければ、この先に立直が出ている見込みの分だけ「出た後」の値を混ぜる */
    const rateAt = (seq: StateSeq, t: number): number => {
      const now = seq.now[t] ?? 0
      return setup.riichiVisible ? now : calm * now + (1 - calm) * (seq.later[t] ?? 0)
    }

    /** 和了点に、この先に立直した他家の立直棒（評価した時点の供託には入っていない分）を足す */
    const withSticks = (v: number) => (v > 0 && !setup.riichiVisible ? v + (1 - calm) * RIICHI_STICK : v)

    // 打牌した瞬間の放銃
    let alive = 1
    let outcome = 0
    let dealIn = 0
    // future：この先の打牌なら、今は見えていない脅威への放銃率も足す（降りているときは半分）
    const discardRisk = (k: TileKind, future = 0) => {
      const p1 = danger[k]
      const p = Math.min(0.5, p1 + future)
      const loss = p > 0 ? (p1 * setup.dealInLoss[k] + (p - p1) * setup.futureDealInLoss) / p : 0
      outcome -= alive * p * loss
      dealIn += alive * p
      alive *= 1 - p
    }
    if (cand.kind !== null) {
      discardRisk(cand.kind)
      passed(cand.kind)
    }

    /**
     * 今の手（3n+1枚、聴牌）が、役のある和了をできる待ちを持つか（門前ならツモ・立直で役が付く）。
     * 評価する時点で既に仕掛けている手（この候補の鳴きを含む）だけを調べる。シミュレーション中の鳴きは
     * 役の見込みを大まかにしか見ていないので、ここで厳しくすると鳴きの方針の粗さが候補の差に出てしまう
     */
    const hasYakuWait = (): boolean => {
      if (menzen || initialMenzen) return true
      for (const w of waitingKinds(c, meldCount)) {
        if (c[w] >= 4) continue
        c[w]++
        const v = winValue(setup, reds, melds, menzen, c, w, false, false) || winValue(setup, reds, melds, menzen, c, w, true, false)
        c[w]--
        if (v > 0) return true
      }
      return false
    }
    /** ツモ前の手（ツモ牌 draw を除いた13枚）で hasYakuWait を調べる */
    const yakuBeforeDraw = (draw: TileKind): boolean => {
      c[draw]--
      const ok = hasYakuWait()
      c[draw]++
      return ok
    }
    /**
     * 14枚の手から k を切って聴牌（立直せず）を続けたときの見込み（点）。
     * 残りのツモ・他家の打牌で和了る確率を待ちの残り枚数から見積もり、和了点を掛ける。
     * 流局まで聴牌のまま残れば、聴牌料とノーテン罰符の差も入る。
     * 押し引き（放銃の損と比べる）と、ダマの手変わり（見込みの大きい待ちを選ぶ）に使う
     */
    const tenpaiGain = (k: TileKind, t: number): number => {
      c[k]--
      const key = `${c.join('')}|${meldKinds.map((m) => m.join(',')).join('/')}|${menzen ? 1 : 0}|${reds}`
      let waits = waitValueCache.get(key)
      if (!waits) {
        waits = []
        for (const w of waitingKinds(c, meldCount)) {
          if (c[w] >= 4) continue
          c[w]++
          waits.push({
            w,
            ron: winValue(setup, reds, melds, menzen, c, w, false, false),
            tsumo: winValue(setup, reds, melds, menzen, c, w, true, false),
          })
          c[w]--
        }
        if (waitValueCache.size >= WAIT_VALUE_CACHE_LIMIT) waitValueCache.clear()
        waitValueCache.set(key, waits)
      }
      c[k]++
      // フリテン（切る牌・河にある牌が待ち）ならツモだけ
      const ronRate = waits.some((x) => x.w === k || furiten.has(x.w)) ? 0 : menzen ? RON_RATE_DAMA_CLOSED : RON_RATE_DAMA_OPEN
      let chance = 0 // 1巡あたりの和了の見込み × 見えていない牌の数
      let points = 0 // 同じく × 和了点
      for (const x of waits) {
        const a = avail(x.w) // c はツモ牌を含む14枚なので、切る k の分も含めて正しい残り枚数になる
        if (x.tsumo > 0) {
          chance += a
          points += a * x.tsumo
        }
        if (x.ron > 0) {
          chance += a * 3 * ronRate
          points += a * 3 * ronRate * x.ron
        }
      }
      const unseen = Math.max(1, setup.pool.length - idx)
      const win = Math.min(0.9, chance / unseen)
      // 他家の和了で局が終わる見込み（1巡に3回の打牌）
      const end = Math.min(0.9, 3 * rateAt(setup.endHazard[menzen ? 'dama' : 'open'], t + 1))
      const turnsLeft = Math.floor((m - idx) / 4)
      const stay = Math.max(0, 1 - win - end)
      const reach = stay ** turnsLeft
      const turns = stay >= 1 ? turnsLeft : (1 - reach) / (1 - stay)
      return (points / unseen) * turns + reach * (TENPAI_BONUS + NOTEN_PENALTY)
    }
    /** 聴牌を保てる打牌のうち「聴牌を続ける見込み − 放銃の損」が最も大きいもの（脅威がなければ放銃の損は見ない） */
    const bestTenpaiDiscard = (options: TileKind[], t: number): { k: TileKind; net: number } | null => {
      let best: { k: TileKind; net: number } | null = null
      for (const k of options) {
        const net = tenpaiGain(k, t) - (setup.hasThreat ? danger[k] * setup.dealInLoss[k] : 0)
        if (!best || net > best.net) best = { k, net }
      }
      return best
    }
    /** 14枚の c から切っても聴牌が残る牌（形だけで決まるので、形ごとに覚えておく） */
    const tenpaiKeepers = (): TileKind[] => {
      const key = c.join('') + meldCount
      const hit = keeperCache.get(key)
      if (hit) return hit
      const out: TileKind[] = []
      for (let k = 0; k < KIND_COUNT; k++) {
        if (c[k] === 0) continue
        c[k]--
        if (fastShanten(c, meldCount) === 0) out.push(k)
        c[k]++
      }
      if (keeperCache.size >= WAIT_VALUE_CACHE_LIMIT) keeperCache.clear()
      keeperCache.set(key, out)
      return out
    }
    /** 最も安全な牌 */
    const safestTile = (): TileKind => {
      let best = Infinity
      let out: TileKind = 0
      for (let k = 0; k < KIND_COUNT; k++) {
        if (c[k] > 0 && danger[k] < best) {
          best = danger[k]
          out = k
        }
      }
      return out
    }

    /** 他家の捨て牌 x を鳴くか判断し、鳴いたら打牌まで済ませて true */
    const tryCall = (x: TileKind, xRed: boolean, canChi: boolean, t: number): boolean => {
      if (!allowCalls || riichi || meldCount >= 4 || shanten <= 0) return false
      const options: { remove: [TileKind, TileKind]; type: 'pon' | 'chi' }[] = []
      if (c[x] >= 2) options.push({ remove: [x, x], type: 'pon' })
      if (canChi && x < 27) {
        const r = x % 9
        if (r >= 2 && c[x - 2] > 0 && c[x - 1] > 0) options.push({ remove: [x - 2, x - 1], type: 'chi' })
        if (r >= 1 && r <= 7 && c[x - 1] > 0 && c[x + 1] > 0) options.push({ remove: [x - 1, x + 1], type: 'chi' })
        if (r <= 6 && c[x + 1] > 0 && c[x + 2] > 0) options.push({ remove: [x + 1, x + 2], type: 'chi' })
      }
      let best: { opt: (typeof options)[number]; s: number; d: TileKind } | null = null
      for (const opt of options) {
        c[opt.remove[0]]--
        c[opt.remove[1]]--
        let sBest = 99
        let ties: TileKind[] = []
        for (let d = 0; d < KIND_COUNT; d++) {
          if (c[d] === 0 || d === x) continue // 喰い替え（同じ牌）は不可
          c[d]--
          const sh = fastShanten(c, meldCount + 1)
          c[d]++
          if (sh < sBest) {
            sBest = sh
            ties = [d]
          } else if (sh === sBest) ties.push(d)
        }
        // 鳴いた後の打牌も、向聴数が同じなら受け入れの多いもの（ツモのときと同じ選び方）
        const dBest =
          ties.length === 0
            ? -1
            : chooseAdvance(c, ties, sBest, meldCount + 1, danger, avail, furiten, effCache)
        const ok =
          dBest >= 0 &&
          sBest < shanten &&
          (!best || sBest < best.s) &&
          openYakuPossible(c, meldKinds, [opt.remove[0], opt.remove[1], x], opt.type, yakuhai, dBest)
        c[opt.remove[0]]++
        c[opt.remove[1]]++
        if (ok) best = { opt, s: sBest, d: dBest }
      }
      if (!best) return false
      const yakuhaiPon = best.opt.type === 'pon' && yakuhai.has(x)
      if (!yakuhaiPon && best.s > 2) return false
      if (setup.riichiVisible && best.s >= 2) return false

      // 鳴く：副露を加え、門前でなくなり、すぐ打牌する
      const kinds = [best.opt.remove[0], best.opt.remove[1], x].sort((a, b) => a - b)
      c[best.opt.remove[0]]--
      c[best.opt.remove[1]]--
      const id0 = 2000 + meldKinds.length * 4
      // 鳴いた牌の赤と、手から出した赤5は、副露の側で数える
      const red = xRed ? x : (best.opt.remove.find((k) => dropRed(k)) ?? -1)
      const at = kinds.indexOf(red)
      melds = [...melds, { type: best.opt.type, tiles: kinds.map((k, i) => ({ id: id0 + i, kind: k, red: i === at })) }]
      meldKinds.push(kinds)
      meldCount++
      menzen = false
      c[best.d]--
      dropRed(best.d)
      furiten.add(best.d)
      shanten = best.s
      discardRisk(best.d, rateAt(setup.futureDealIn[selfState()], t))
      passed(best.d)
      return true
    }

    let won = 0 // 和了した確率
    let wonPoints = 0 // Σ 和了確率 × 点
    let wonAfterRiichi = 0
    let ended = false
    let idx = 0
    // 山が尽きるまで繰り返す。t は山が4枚減るごとに1進む（自分が鳴くと、山が減らないまま自分の番が終わる）
    for (let first = true; idx < m && !ended; first = false) {
      const t = Math.floor(idx / 4)
      // 他家3人の打牌（ロンの機会）。他家は当たり牌をいつも切るわけではないので、
      // 当たり牌が出る割合を掛ける（立直していれば他家は警戒してさらに出にくい）
      const others = first && cand.drawFirst ? 0 : 3
      let called = false
      for (let j = 0; j < others && idx < m; j++) {
        // 他家の和了で局が終わる（ツモなら支払う）
        // 自分の手が進んでいるほど自分が先に和了るので他家の和了は減り、遠い手のときは増える（状態ごとの実測）
        const h = rateAt(setup.endHazard[selfState()], t)
        outcome -= alive * h * setup.otherWinLoss
        otherEndSum += alive * h
        alive *= 1 - h
        calm *= 1 - (setup.riichiAppear[selfState()].now[t] ?? 0)
        const drawn = pool[idx++]
        const tile = drawn & KIND_MASK
        const tileRed = drawn >= RED
        // 聴牌していればロンの機会
        if (shanten === 0) {
          c[tile]++
          if (fastShanten(c, meldCount) === -1 && !isFuriten(c, tile, furiten, meldCount)) {
            const v = withSticks(winValue(setup, tileRed ? reds | redBit(tile) : reds, melds, menzen, c, tile, false, riichi))
            if (v > 0) {
              const p = alive * (riichi ? RON_RATE_RIICHI : menzen ? RON_RATE_DAMA_CLOSED : RON_RATE_DAMA_OPEN)
              outcome += p * v
              won += p
              wonPoints += p * v
              if (riichi) wonAfterRiichi += p
              alive -= p
            }
          }
          c[tile]--
        }
        passed(tile)
        // 鳴き（チーは上家＝この直前の打ち手 j=2 の捨て牌だけ）。鳴いたら間の打ち手は飛ばし、自分のツモもない。
        // 他家は牌を一様には切らない（序盤は字牌・1・9 が多く、3〜7 は少ない）ので、実測した種類ごとの割合で機会を間引く
        // （候補間で同じ判定になるよう、試行番号と山の位置で決める）
        if (callChance(i, idx) < callRate(tile, setup.view.wallRemaining - idx) && tryCall(tile, tileRed, j === 2, t)) {
          called = true
          break
        }
      }
      if (called) continue
      if (idx >= m) break
      // 自分のツモ
      const drawnTile = pool[idx++]
      const draw = drawnTile & KIND_MASK
      c[draw]++
      if (drawnTile >= RED) reds |= redBit(draw)
      if (shanten === 0 && fastShanten(c, meldCount) === -1) {
        const v = withSticks(winValue(setup, reds, melds, menzen, c, draw, true, riichi))
        if (v > 0) {
          outcome += alive * v
          won += alive
          tsumoSum += alive
          wonPoints += alive * v
          if (riichi) wonAfterRiichi += alive
          alive = 0
          ended = true
          break
        }
      }

      let discard: TileKind = draw
      let recompute = false
      if (!riichi) {
        const s14 = fastShanten(c, meldCount)
        const advancing = s14 < shanten && s14 >= 0
        if (setup.riichiVisible && shanten >= 2) {
          // 降り：最も安全な牌
          discard = safestTile()
        } else if (setup.hasThreat && shanten === 0 && s14 >= 0 && !yakuBeforeDraw(draw)) {
          // 役のない聴牌（形式聴牌）は和了できないので、脅威には降りる
          discard = safestTile()
          recompute = true
        } else if (shanten === 0) {
          // 聴牌（立直していない）。s14 === -1 は役なしで和了できなかった形で、ツモ牌を切れば聴牌は残る
          // 脅威がないときは、ツモ牌が手の牌とつながらなければ待ちは変わらないので調べない（計算を軽くするため）
          const best = setup.hasThreat || connects(c, draw) ? bestTenpaiDiscard(tenpaiKeepers(), t) : null
          if (setup.hasThreat) {
            // 押し引き：聴牌を続ける見込みが、放銃の損を上回る打牌があれば押す。なければ降りる
            if (best && best.net >= 0) discard = best.k
            else {
              discard = safestTile()
              recompute = true
            }
          } else if (best && best.k !== draw && best.net > tenpaiGain(draw, t) * WAIT_CHANGE_GAIN) {
            // 手変わり：待ちが良くなるなら替える（ツモ切りより見込みが1割以上増えるとき）
            discard = best.k
            waitChanged = true
          }
        } else if (setup.hasThreat && shanten === 1 && !advancing) {
          // 1向聴：向聴数を保てる牌のうち最も安全なもの（回し打ち）。それも危険なら降りる
          let keep = -1
          let keepDanger = Infinity
          for (let k = 0; k < KIND_COUNT; k++) {
            if (c[k] === 0 || danger[k] >= keepDanger) continue
            c[k]--
            if (fastShanten(c, meldCount) === shanten) {
              keep = k
              keepDanger = danger[k]
            }
            c[k]++
          }
          const limit = setup.riichiCount >= 2 ? ONE_SHANTEN_PUSH_LIMIT_MULTI : ONE_SHANTEN_PUSH_LIMIT
          if (keep >= 0 && keepDanger <= limit) discard = keep
          else {
            discard = safestTile()
            recompute = true
          }
        } else {
          // s14 === -1 は役なしで和了できなかった形。ツモ切りして聴牌を維持する
          if (advancing) {
            // 向聴数が進む打牌の中から、安全なものを選ぶ。
            // 聴牌に取るときは、自分の河にある牌（と今切る牌）が当たりにならない打牌を優先（フリテン回避）
            const options: TileKind[] = []
            for (let k = 0; k < KIND_COUNT; k++) {
              if (c[k] === 0) continue
              c[k]--
              if (fastShanten(c, meldCount) === s14) options.push(k)
              c[k]++
            }
            discard = chooseAdvance(c, options, s14, meldCount, danger, avail, furiten, effCache)
            const push = s14 === 0 && setup.hasThreat ? bestTenpaiDiscard(options, t) : null
            if (push) {
              // 脅威があって聴牌に取る：聴牌を続ける見込みが放銃の損を上回る打牌があれば取る。なければ降りる
              if (push.net >= 0) {
                discard = push.k
                shanten = 0
              } else {
                discard = safestTile()
                recompute = true
              }
            } else if (setup.riichiCount >= 2 && danger[discard] > ONE_SHANTEN_PUSH_LIMIT_MULTI) {
              // 立直2人以上：聴牌に取るために危険な牌を切るなら、降りる
              discard = safestTile()
              recompute = true
            } else shanten = s14
          } else if (s14 >= 0 && shanten > 0) {
            // 形の改善：ツモ牌の方が、手の中で最も孤立した牌より役に立つなら入れ替える（向聴数が戻らない場合のみ）
            const surplus = surplusHonorPair(c, meldKinds, yakuhai)
            const u0 = (k: TileKind) => usefulness(c, k) - (surplus.includes(k) ? SURPLUS_HONOR_PAIR_BIAS : 0)
            let worst = -1
            let worstU = Infinity
            for (let k = 0; k < KIND_COUNT; k++) {
              if (c[k] === 0 || k === draw) continue
              const u = u0(k)
              if (u < worstU) {
                worstU = u
                worst = k
              }
            }
            if (shanten <= 2 && connects(c, draw)) {
              // 役立ち度の小さい順に、向聴数を保てる牌を SHAPE_CANDIDATES 個まで選び、受け入れの多いものを切る
              const order: { k: TileKind; u: number }[] = []
              for (let k = 0; k < KIND_COUNT; k++) if (c[k] > 0) order.push({ k, u: u0(k) })
              order.sort((a, b) => a.u - b.u)
              let bestScore = -Infinity
              let tried = 0
              for (const o of order) {
                if (tried >= SHAPE_CANDIDATES) break
                c[o.k]--
                if (fastShanten(c, meldCount) === shanten) {
                  tried++
                  let u = 0
                  for (const w of effectiveKinds(c, shanten, meldCount, effCache)) u += avail(w)
                  const score = u - o.u * 0.01
                  if (score > bestScore) {
                    bestScore = score
                    discard = o.k
                  }
                }
                c[o.k]++
              }
            } else if (worst >= 0 && u0(draw) > worstU + 0.5) {
              c[worst]--
              const s = fastShanten(c, meldCount)
              c[worst]++
              if (s === shanten) discard = worst
            }
          }
        }
      }
      c[discard]--
      dropRed(discard)
      furiten.add(discard)
      if (recompute) shanten = fastShanten(c, meldCount)
      const folding = !riichi && setup.riichiVisible && (shanten >= 2 || recompute)
      discardRisk(discard, rateAt(setup.futureDealIn[selfState()], t) * (folding ? 0.5 : 1))
      passed(discard)

      // 門前で（新たに）聴牌したら立直する
      if (!riichi && (!decidedAtStart || waitChanged) && menzen && shanten === 0 && m - idx >= 4) {
        riichi = true
        stickWeight = alive
      }
    }

    if (!ended) {
      drawSum += alive
      if (shanten !== 0) outcome -= alive * NOTEN_PENALTY
      else if (hasYakuWait()) outcome += alive * TENPAI_BONUS
      else {
        // 形式聴牌：他家の立直が出れば降りるので、聴牌のまま流局できるのは立直が出なかった場合だけ
        const keep = setup.riichiVisible ? 0 : calm
        outcome += alive * (keep * TENPAI_BONUS - (1 - keep) * NOTEN_PENALTY)
      }
    }
    // 立直棒：立直後に和了できなかった分は失う
    outcome -= RIICHI_STICK * Math.max(0, stickWeight - wonAfterRiichi)

    outcomes[i] = outcome
    winSum += won
    winValueSum += wonPoints
    dealInSum += dealIn
  }

  let mean = 0
  for (const o of outcomes) mean += o
  mean /= n
  let v = 0
  for (const o of outcomes) v += (o - mean) ** 2
  const stdError = n > 1 ? Math.sqrt(v / (n - 1) / n) : 0
  return {
    outcomes,
    mean,
    stdError,
    winRate: winSum / n,
    winValue: winSum > 0 ? winValueSum / winSum : 0,
    dealInRate: dealInSum / n,
    otherEndRate: otherEndSum / n,
    drawRate: drawSum / n,
    tsumoRate: tsumoSum / n,
  }
}

/** 安全度の差がこの範囲なら「同じくらい安全」とみなし、受け入れの広さで選ぶ */
const SAFETY_TOLERANCE = 0.02
const YAOCHU: TileKind[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]

/**
 * 向聴数が進むツモのあとの打牌を選ぶ（14枚の c から切る牌）。
 * 安全度がほぼ同じ打牌の中から、受け入れ（聴牌なら待ちの残り枚数）が最も多いものを選ぶ
 * （2向聴以上に進んだときは計算を軽くするため、最も孤立した牌を選ぶ）。
 * 聴牌に取るときは、フリテンにならない打牌を優先する。
 */
function chooseAdvance(
  c: number[],
  options: TileKind[],
  s14: number,
  meldCount: number,
  dealInProb: Float64Array,
  avail: (k: TileKind) => number,
  furiten: Set<TileKind>,
  cache: Map<string, TileKind[]>,
): TileKind {
  let pool = options
  if (s14 === 0) {
    const fresh = options.filter((k) => !makesFuriten(c, k, furiten, meldCount))
    if (fresh.length > 0) pool = fresh
  }
  if (pool.length === 1) return pool[0]
  let safest = Infinity
  for (const k of pool) safest = Math.min(safest, dealInProb[k])
  let best = pool[0]
  if (s14 >= 2) {
    // 2向聴以上は受け入れを数えず、最も孤立した牌を切る（計算を軽くするため）
    let bestU = Infinity
    for (const k of pool) {
      if (dealInProb[k] > safest + SAFETY_TOLERANCE) continue
      const u = usefulness(c, k) + dealInProb[k]
      if (u < bestU) {
        bestU = u
        best = k
      }
    }
    return best
  }
  let bestScore = -Infinity
  for (const k of pool) {
    if (dealInProb[k] > safest + SAFETY_TOLERANCE) continue
    c[k]--
    let u = 0
    for (const w of effectiveKinds(c, s14, meldCount, cache)) u += avail(w)
    c[k]++
    // 同じ受け入れなら安全な方
    const score = u - dealInProb[k]
    if (score > bestScore) {
      bestScore = score
      best = k
    }
  }
  return best
}

const EFFECTIVE_CACHE_LIMIT = 200_000
const effectiveCaches = new WeakMap<SimSetup, Map<string, TileKind[]>>()
/** 同じ局面の候補どうしで共有する（形だけで決まるので局面をまたいでも正しいが、メモリを抑えるため局面ごと） */
function effectiveCacheOf(setup: SimSetup): Map<string, TileKind[]> {
  let m = effectiveCaches.get(setup)
  if (!m) effectiveCaches.set(setup, (m = new Map()))
  return m
}

/**
 * 3n+1枚の手 c（向聴数 s）で、引くと向聴数が進む牌の種類。
 * 同じ乱数列を全候補で使うので同じ形が何度も出る。形ごとに覚えておく。
 */
function effectiveKinds(c: number[], s: number, meldCount: number, cache: Map<string, TileKind[]>): TileKind[] {
  const key = c.join('') + meldCount
  const hit = cache.get(key)
  if (hit) return hit
  // 向聴数を進めうる牌だけ調べる：手にある牌と、その同じ色の2つ以内の牌
  // （それ以外の牌は孤立した浮き牌にしかならない。国士無双は么九牌を足す）
  const near = new Uint8Array(KIND_COUNT)
  for (let k = 0; k < KIND_COUNT; k++) {
    if (c[k] === 0) continue
    near[k] = 1
    if (k < 27) {
      const r = k % 9
      for (let d = -2; d <= 2; d++) if (r + d >= 0 && r + d <= 8) near[k + d] = 1
    }
  }
  let out = regularAdvancingKinds(c, meldCount, s, (w) => near[w] === 1)
  // 七対子・国士無双は、それ自身のシャンテン数が s 以下のときだけ、1枚で s より小さくなりうる
  if (meldCount === 0 && (chiitoitsuShanten(c) <= s || kokushiShanten(c) <= s)) {
    if (kokushiShanten(c) <= s) for (const k of YAOCHU) near[k] = 1
    const regular = new Set(out)
    out = []
    for (let w = 0; w < KIND_COUNT; w++) {
      if (!near[w] || c[w] >= 4) continue
      c[w]++
      if (regular.has(w) || Math.min(chiitoitsuShanten(c), kokushiShanten(c)) < s) out.push(w)
      c[w]--
    }
  }
  if (cache.size >= EFFECTIVE_CACHE_LIMIT) cache.clear()
  cache.set(key, out)
  return out
}

/** ツモ牌 k（c に含む）が、手の他の牌と同じ牌・隣・一つ飛びでつながるか */
function connects(c: number[], k: TileKind): boolean {
  if (c[k] >= 2) return true
  if (k >= 27) return false
  const r = k % 9
  for (const d of [-2, -1, 1, 2]) if (r + d >= 0 && r + d <= 8 && c[k + d] > 0) return true
  return false
}

/** 試行番号と山の位置から決まる 0〜1 の値（候補が違っても同じ） */
function callChance(trial: number, pos: number): number {
  let h = Math.imul(trial + 1, 0x9e3779b1) ^ Math.imul(pos + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

/**
 * 牌の役立ち度（形の改善の目安）。同じ牌・隣・一つ飛びにある牌の枚数で数える。
 * 孤立した字牌・端牌ほど小さい。c にはその牌自身を含む。
 */
function usefulness(c: number[], k: TileKind): number {
  const same = c[k] - 1
  if (k >= 27) return same * 3
  const r = k % 9
  const at = (d: number) => (r + d >= 0 && r + d <= 8 ? c[k + d] : 0)
  let u = same * 2.5 + (at(-1) + at(1)) * 2 + (at(-2) + at(2)) * 1
  if (r === 0 || r === 8) u -= 0.5
  else if (r === 1 || r === 7) u -= 0.25
  return u
}

/** 14枚の手から k を切って聴牌に取ったとき、自分の河の牌（と k）が当たりになるか */
function makesFuriten(c14: number[], k: TileKind, furiten: Set<TileKind>, meldCount: number): boolean {
  c14[k]--
  let hit = false
  for (const w of [...furiten, k]) {
    if (c14[w] >= 4) continue
    c14[w]++
    if (fastShanten(c14, meldCount) === -1) hit = true
    c14[w]--
    if (hit) break
  }
  c14[k]++
  return hit
}

function isFuriten(c14: number[], winTile: TileKind, furiten: Set<TileKind>, meldCount: number): boolean {
  if (furiten.has(winTile)) return true
  c14[winTile]--
  const waits = waitingKinds(c14, meldCount)
  c14[winTile]++
  return waits.some((k) => furiten.has(k))
}

/** 和了点（ロンは放銃者の支払い、ツモは合計）。役がなければ 0 */
function winValue(
  setup: SimSetup,
  /** 手牌にある赤5（redBit の合計） */
  reds: number,
  melds: Meld[],
  menzen: boolean,
  c14: number[],
  winKind: TileKind,
  tsumo: boolean,
  riichi: boolean,
): number {
  const hand: PhysicalTile[] = []
  let winTile: PhysicalTile | null = null
  for (let k = 0; k < KIND_COUNT; k++) {
    for (let j = 0; j < c14[k]; j++) {
      const t: PhysicalTile = { id: 1000 + k * 4 + j, kind: k, red: j === 0 && isFive(k) && (reds & redBit(k)) !== 0 }
      hand.push(t)
      if (k === winKind && j === c14[k] - 1) winTile = t
    }
  }
  const v = calculateHandValue({
    hand,
    winTile: winTile!,
    melds,
    isTsumo: tsumo,
    riichi: riichi && menzen ? 'riichi' : 'none',
    seatWind: seatWindOf(setup.view),
    roundWind: setup.view.round.wind,
    doraIndicators: setup.view.doraIndicators,
    honba: setup.honba,
  })
  if (!v.ok) return 0
  const p = v.payment
  const gain = (tsumo ? p.total : p.main + p.mainBonus) * (riichi && menzen ? RIICHI_BONUS_RATE : 1)
  return Math.round(gain) + setup.kyoutaku * 1000
}

/**
 * 鳴いた後に役を作れる見込みがあるか（役牌・対々和・断幺九・混一色）。
 * @param c 鳴きに使う牌を抜いた後の手牌
 */
function openYakuPossible(
  c: number[],
  meldKinds: TileKind[][],
  newMeld: TileKind[],
  type: 'pon' | 'chi',
  yakuhai: Set<TileKind>,
  /** 鳴いた後に切る牌（断幺九・混一色の見込みは、この牌を切った後の手で見る） */
  discard: TileKind = -1,
): boolean {
  const allMelds = [...meldKinds, newMeld]
  // 役牌：鳴く刻子・既にある副露・手の中の暗刻
  if (type === 'pon' && yakuhai.has(newMeld[2])) return true
  if (meldKinds.some((m) => m[0] === m[1] && yakuhai.has(m[0]))) return true
  for (const k of yakuhai) if (c[k] >= 3) return true
  // 対々和：ポンだけで、手の対子・暗刻と副露を合わせて4組以上
  if (type === 'pon' && allMelds.every((m) => m[0] === m[1])) {
    let sets = allMelds.length
    for (let k = 0; k < KIND_COUNT; k++) if (c[k] >= 2) sets++
    if (sets >= 5) return true
  }
  // 断幺九：副露に么九牌がなく、手の么九牌が1枚以下
  if (allMelds.every((m) => m.every((k) => !isYaochu(k)))) {
    let yaochu = discard >= 0 && isYaochu(discard) ? -1 : 0
    for (let k = 0; k < KIND_COUNT; k++) if (c[k] > 0 && isYaochu(k)) yaochu += c[k]
    if (yaochu <= 1) return true
  }
  // 混一色・清一色：数牌が1色（他の色が手に1枚以下）で、副露もその色か字牌
  const suitCount = [0, 0, 0]
  for (let k = 0; k < 27; k++) suitCount[Math.floor(k / 9)] += c[k]
  for (const m of allMelds) if (m[0] < 27) suitCount[Math.floor(m[0] / 9)] += 3
  const main = suitCount.indexOf(Math.max(...suitCount))
  const meldsOk = allMelds.every((m) => m[0] >= 27 || Math.floor(m[0] / 9) === main)
  let off = discard >= 0 && discard < 27 && Math.floor(discard / 9) !== main ? -1 : 0
  for (let k = 0; k < 27; k++) if (Math.floor(k / 9) !== main) off += c[k]
  return meldsOk && off <= 1
}
