/**
 * 気風（打ち筋の傾向）
 *
 * 保存してある対局の記録（行動の列）を再現したときの出来事（GameEvent）から、自分の席の
 * 和了率・平均打点・副露率・立直率・放銃率を数え、レーダーに出す 0〜100 の値にする。
 * 良し悪しではなく「どんな打ち方をしているか」を見るためのもの（良し悪しは能力値で見る）。
 *
 * 値は保存しない。対局の記録から毎回計算し直す。
 */
import type { PersonalityId } from '../ai/profile'
import type { GameEvent, Seat } from '../game/types'

export interface PlayStyleCounts {
  rounds: number
  wins: number
  /** 和了点の合計（和了したときに受け取った点。供託・本場を含む） */
  winPoints: number
  dealIns: number
  /** 鳴いた局（ポン・チー・大明槓） */
  called: number
  riichi: number
}

export const EMPTY_COUNTS: PlayStyleCounts = { rounds: 0, wins: 0, winPoints: 0, dealIns: 0, called: 0, riichi: 0 }

/** 1対局の出来事から、seat の局ごとの傾向を数える。途中で終わった局（roundEnd がない局）は数えない */
export function countPlayStyle(log: GameEvent[], seat: Seat, into: PlayStyleCounts = { ...EMPTY_COUNTS }): PlayStyleCounts {
  let called = false
  let riichi = false
  for (const e of log) {
    if (e.type === 'roundStart') {
      called = false
      riichi = false
    } else if ((e.type === 'call' || (e.type === 'kan' && e.meld.type === 'minkan')) && e.seat === seat) {
      called = true
    } else if (e.type === 'riichiAccepted' && e.seat === seat) {
      riichi = true
    } else if (e.type === 'roundEnd') {
      into.rounds++
      if (called) into.called++
      if (riichi) into.riichi++
      if (e.result.type === 'agari') {
        for (const w of e.result.wins) {
          if (w.seat === seat) {
            into.wins++
            into.winPoints += w.value.payment.total
          }
          if (w.from === seat) into.dealIns++
        }
      }
    }
  }
  return into
}

export type StyleAxisId = 'speed' | 'value' | 'call' | 'riichi' | 'defense'

export interface StyleAxis {
  id: StyleAxisId
  label: string
  /** 実際の値の表示（例: 和了率 22.4%） */
  detail: string
  /** レーダーに出す 0〜100。50 がだいたい平均的な打ち手（データがなければ null） */
  value: number | null
}

/**
 * 各軸の目盛り：この範囲を 0〜100 に伸ばす（範囲の外は端に揃える）。
 * 範囲は、AI 同士の対局（docs/ai-player.md）で 7 タイプがとる値をはさむように決めた。
 */
const SCALES: Record<StyleAxisId, { low: number; high: number }> = {
  speed: { low: 0.15, high: 0.3 }, // 和了率
  value: { low: 4500, high: 7500 }, // 和了したときの平均打点
  call: { low: 0.1, high: 0.5 }, // 副露率
  riichi: { low: 0.1, high: 0.3 }, // 立直率
  defense: { low: 0.2, high: 0.05 }, // 放銃率（少ないほど 100）
}

const scale = (x: number, { low, high }: { low: number; high: number }) =>
  Math.round(Math.max(0, Math.min(1, (x - low) / (high - low))) * 100)

const pct = (x: number) => `${(x * 100).toFixed(1)}%`

export interface PlayStyle {
  rounds: number
  axes: StyleAxis[]
  /** 一番近い AI のタイプ（局が少なければ null） */
  nearest: PersonalityId | null
}

/** 気風を出すのに必要な局の数（これ未満なら「近いタイプ」は出さない） */
export const MIN_STYLE_ROUNDS = 8

export function playStyle(c: PlayStyleCounts): PlayStyle {
  const r = c.rounds
  const rate = (n: number) => (r > 0 ? n / r : null)
  const winRate = rate(c.wins)
  const callRate = rate(c.called)
  const riichiRate = rate(c.riichi)
  const dealInRate = rate(c.dealIns)
  const avgWin = c.wins > 0 ? c.winPoints / c.wins : null
  const axes: StyleAxis[] = [
    { id: 'speed', label: '速さ', detail: winRate == null ? '和了率 —' : `和了率 ${pct(winRate)}`, value: winRate == null ? null : scale(winRate, SCALES.speed) },
    {
      id: 'value',
      label: '打点',
      detail: avgWin == null ? '平均打点 —' : `平均打点 ${Math.round(avgWin).toLocaleString()}点`,
      value: avgWin == null ? null : scale(avgWin, SCALES.value),
    },
    { id: 'call', label: '鳴き', detail: callRate == null ? '副露率 —' : `副露率 ${pct(callRate)}`, value: callRate == null ? null : scale(callRate, SCALES.call) },
    {
      id: 'riichi',
      label: '立直',
      detail: riichiRate == null ? '立直率 —' : `立直率 ${pct(riichiRate)}`,
      value: riichiRate == null ? null : scale(riichiRate, SCALES.riichi),
    },
    {
      id: 'defense',
      label: '守り',
      detail: dealInRate == null ? '放銃率 —' : `放銃率 ${pct(dealInRate)}`,
      value: dealInRate == null ? null : scale(dealInRate, SCALES.defense),
    },
  ]
  const nearest =
    r >= MIN_STYLE_ROUNDS && winRate != null && callRate != null && riichiRate != null && dealInRate != null
      ? nearestType({ winRate, callRate, riichiRate, dealInRate })
      : null
  return { rounds: r, axes, nearest }
}

/**
 * AI 7 タイプの打ち筋（強さ3、210 半荘。docs/ai-player.md の表）。
 * 自分の 4 つの率に一番近いタイプを「あなたの気風に近いタイプ」として出す。
 */
const TYPE_RATES: Record<PersonalityId, { callRate: number; riichiRate: number; winRate: number; dealInRate: number }> = {
  speed: { callRate: 0.415, riichiRate: 0.214, winRate: 0.215, dealInRate: 0.152 },
  defense: { callRate: 0.249, riichiRate: 0.205, winRate: 0.21, dealInRate: 0.143 },
  value: { callRate: 0.31, riichiRate: 0.241, winRate: 0.217, dealInRate: 0.163 },
  speedValue: { callRate: 0.403, riichiRate: 0.209, winRate: 0.238, dealInRate: 0.154 },
  defenseValue: { callRate: 0.25, riichiRate: 0.251, winRate: 0.227, dealInRate: 0.147 },
  speedDefense: { callRate: 0.367, riichiRate: 0.18, winRate: 0.224, dealInRate: 0.143 },
  balance: { callRate: 0.32, riichiRate: 0.219, winRate: 0.234, dealInRate: 0.124 },
}

export function nearestType(me: { callRate: number; riichiRate: number; winRate: number; dealInRate: number }): PersonalityId {
  // 率ごとに目盛りの幅で割ってから距離を測る（副露率の差だけで決まらないように）
  const w = {
    callRate: SCALES.call.high - SCALES.call.low,
    riichiRate: SCALES.riichi.high - SCALES.riichi.low,
    winRate: SCALES.speed.high - SCALES.speed.low,
    dealInRate: SCALES.defense.low - SCALES.defense.high,
  }
  let best: PersonalityId = 'balance'
  let bestD = Infinity
  for (const [id, t] of Object.entries(TYPE_RATES) as [PersonalityId, (typeof TYPE_RATES)[PersonalityId]][]) {
    const d = (Object.keys(w) as (keyof typeof w)[]).reduce((s, k) => s + ((me[k] - t[k]) / w[k]) ** 2, 0)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}
