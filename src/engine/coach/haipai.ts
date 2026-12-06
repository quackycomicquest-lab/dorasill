/**
 * 配牌の方針（押し引きの4分類）
 *
 * 配牌を見た時点で「この局はどれくらい押すか」を決める練習のための指標。
 * 最初の自分の番（配牌＋第1ツモの14枚）の評価から、最善の候補の
 * - 和了率の見込み（winRate）：速さ
 * - 和了したときの平均点（winValue）：打点（親の1.5倍・ドラ・役も入る）
 * を取り、それぞれ「AI 同士の配牌の中央値」（calibration.json の haipai、bench/calibrate-haipai.ts で測る）以上かで4つに分ける。
 *
 * どちらも自分の手と見えている牌（ドラ表示牌など）だけから出る値で、他家の手牌は使わない（評価エンジンは見えていない牌を
 * ランダムに並べ替えて試すだけ）。和了率には「他家が先に和了ることもある」という平均的な見込みは入るが、それは誰の配牌でも同じ。
 * 値は保存しない。保存してある最初の打牌の評価から、毎回計算し直す。
 */
import { CALIBRATION } from '../calibration/calibration'
import type { Evaluation, EvaluationMode } from '../evaluator/types'
import type { PlayerView } from '../game/view'

export type HaipaiStance = 'push' | 'speed' | 'build' | 'fold'

export const STANCES: HaipaiStance[] = ['push', 'speed', 'build', 'fold']

export const STANCE_LABELS: Record<HaipaiStance, string> = {
  push: '全力で押す',
  speed: '先制を取りに行く',
  build: '手を育てる',
  fold: '降り気味',
}

/** 上のバーなど、狭いところに出す短い名前 */
export const STANCE_SHORT: Record<HaipaiStance, string> = {
  push: '全力',
  speed: '先制',
  build: '育てる',
  fold: '降り気味',
}

/** その方針で打つときの目安 */
export const STANCE_HINTS: Record<HaipaiStance, string> = {
  push: '速くて高い。他家に先制されても押してよい手。',
  speed: '速いが安い。先に聴牌して立直・仕掛けで和了りに行き、先制されたら無理をしない。',
  build: '遅いが高い。役・ドラを活かして手を育て、先制されたら降りも考える。',
  fold: '遅くて安い。安全な牌を残しながら打ち、他家の立直には早めに降りる。',
}

export interface HaipaiScore {
  stance: HaipaiStance
  /** 和了率の見込み（0〜1） */
  winRate: number
  /** 和了したときの平均点 */
  winValue: number
  /** 和了率が区切り以上か */
  fast: boolean
  /** 打点が区切り以上か */
  high: boolean
}

type HaipaiTable = Record<EvaluationMode, { fastWinRate: number; highWinValue: number }>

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

/** 和了率と和了時の打点から4分類を出す。区切りがなければ null */
export function haipaiScore(
  winRate: number,
  winValue: number,
  mode: EvaluationMode,
  table: HaipaiTable | null | undefined = CALIBRATION.haipai,
): HaipaiScore | null {
  const t = table?.[mode]
  if (!t) return null
  const fast = winRate >= t.fastWinRate
  const high = winValue >= t.highWinValue
  const stance: HaipaiStance = fast ? (high ? 'push' : 'speed') : high ? 'build' : 'fold'
  return { stance, winRate, winValue, fast, high }
}

/** 評価済みの判断が最初の自分の番なら、その配牌の方針。そうでなければ null */
export function haipaiOf(
  snapshot: PlayerView,
  evaluation: Pick<Evaluation, 'best' | 'mode'>,
  table?: HaipaiTable,
): HaipaiScore | null {
  if (!isFirstOwnTurn(snapshot) || !evaluation.best) return null
  return haipaiScore(evaluation.best.winRate, evaluation.best.winValue, evaluation.mode, table ?? CALIBRATION.haipai)
}

export interface StanceStat {
  stance: HaipaiStance
  /** その方針の配牌だった局の数 */
  rounds: number
  /** その局での判断の平均点（判断がなければ null） */
  averageScore: number | null
  /** その局での判断の数 */
  decisions: number
}

/**
 * 方針ごとの成績：配牌がその方針だった局で、どれだけうまく打てたか。
 * decisions は局ごとの判断（roundKey で同じ局をまとめる）。局の最初の判断から配牌の方針が分かる
 */
export function stanceStats(
  decisions: { roundKey: string; score: number; haipai: HaipaiScore | null }[],
): StanceStat[] {
  const stanceOfRound = new Map<string, HaipaiStance>()
  for (const d of decisions) if (d.haipai) stanceOfRound.set(d.roundKey, d.haipai.stance)
  return STANCES.map((stance) => {
    const rounds = [...stanceOfRound.values()].filter((s) => s === stance).length
    const scores = decisions.filter((d) => stanceOfRound.get(d.roundKey) === stance).map((d) => d.score)
    return {
      stance,
      rounds,
      decisions: scores.length,
      averageScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    }
  })
}
