/**
 * 配牌の偏差値
 *
 * 配牌の良し悪しを、最初の自分の番（配牌＋第1ツモの14枚）の評価から出す。
 * - 最初の打牌の評価の「最善の候補の局収支の見込み（best.ev）」を、ランダムな配牌の同じ値の分布
 *   （calibration.json の haipai、bench/calibrate-haipai.ts で測る）と比べて「上位何%か」を出す。
 * - 上位何%かを、正規分布の偏差値に直して表示する（上位16% ≒ 偏差値60、上位2% ≒ 偏差値70）。
 *   局収支の分布は偏っている（ほとんどは少しマイナス、まれに大きくプラス）ので、平均と標準偏差から直接計算せず、
 *   順位（上位何%か）を経由することで、偏りがあっても正しく並ぶようにしている。
 * 値は保存しない。保存してある最初の打牌の評価から、毎回計算し直す。
 */
import { CALIBRATION } from '../calibration/calibration'
import type { Evaluation, EvaluationMode } from '../evaluator/types'
import type { PlayerView } from '../game/view'

export interface HaipaiScore {
  /** 偏差値（50 が平均。おおむね 20〜80） */
  deviation: number
  /** 上位何%か（1〜99） */
  top: number
  /** 親の配牌か */
  dealer: boolean
}

type HaipaiTable = Record<EvaluationMode, { dealer: number[]; nonDealer: number[] }>

/** 最初の自分の番（まだ1枚も切っておらず、鳴いてもいない、ツモった直後の14枚）か */
export function isFirstOwnTurn(view: PlayerView): boolean {
  const me = view.players[view.seat]
  return (
    view.responseTo === null &&
    view.drawn !== null &&
    me.river.length === 0 &&
    me.melds.length === 0 &&
    view.hand.length === 14
  )
}

/** 分位点の表（0%〜100% の昇順）で、value より低い配牌の割合（0〜1） */
export function rankInTable(value: number, q: number[]): number {
  const last = q.length - 1
  if (value <= q[0]) return 0
  if (value >= q[last]) return 1
  let i = 0
  while (i < last - 1 && q[i + 1] <= value) i++
  const span = q[i + 1] - q[i]
  const frac = span > 0 ? (value - q[i]) / span : 0.5
  return (i + frac) / last
}

/**
 * 標準正規分布の分位点（下側確率 p になる z）。Acklam の近似（誤差 1e-9 程度）
 */
export function normalQuantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239]
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572]
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
  const lo = 0.02425
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p))
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  }
  if (p > 1 - lo) return -normalQuantile(1 - p)
  const q = p - 0.5
  const r = q * q
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
}

/** 端の値で偏差値が飛びすぎないよう、順位は 0.2%〜99.8% に収める（偏差値はおよそ 21〜79） */
const RANK_CLAMP = 0.002

/**
 * 最善の候補の局収支の見込み（ev）から配牌の偏差値を出す。基準の表がなければ null
 */
export function haipaiScore(
  ev: number,
  dealer: boolean,
  mode: EvaluationMode,
  table: HaipaiTable | null | undefined = CALIBRATION.haipai,
): HaipaiScore | null {
  const q = table?.[mode]?.[dealer ? 'dealer' : 'nonDealer']
  if (!q || q.length < 2) return null
  const rank = Math.min(1 - RANK_CLAMP, Math.max(RANK_CLAMP, rankInTable(ev, q)))
  return {
    deviation: Math.round(50 + 10 * normalQuantile(rank)),
    top: Math.min(99, Math.max(1, Math.round((1 - rank) * 100))),
    dealer,
  }
}

/** 評価済みの判断が最初の自分の番なら、その配牌の偏差値。そうでなければ null */
export function haipaiOf(
  snapshot: PlayerView,
  evaluation: Pick<Evaluation, 'best' | 'mode'>,
  table?: HaipaiTable,
): HaipaiScore | null {
  if (!isFirstOwnTurn(snapshot) || !evaluation.best) return null
  return haipaiScore(evaluation.best.ev, snapshot.round.dealer === snapshot.seat, evaluation.mode, table ?? CALIBRATION.haipai)
}

/** 配牌の偏差値の平均（局の数と平均。1局もなければ null） */
export function averageHaipai(scores: (HaipaiScore | null)[]): { rounds: number; deviation: number } | null {
  const list = scores.filter((s): s is HaipaiScore => s !== null)
  if (list.length === 0) return null
  return { rounds: list.length, deviation: list.reduce((n, s) => n + s.deviation, 0) / list.length }
}
