/**
 * 評価・AI で使う定数（補正値）
 *
 * AI 同士の大量対局（npm run calibrate）で実測した値を calibration.json に保存し、ここで読み込む。
 * 実測データがない項目・サンプルが少ない項目は、経験則による既定値を使う。
 */
import data from './calibration.json'

export type ThreatType = 'riichi' | 'open3' | 'open2'

export interface RateStat {
  /** サンプル数 */
  n: number
  /** 確率（0〜1） */
  p: number
}

export interface CalibrationData {
  version: number
  generatedAt?: string
  games?: number
  rounds?: number
  profiles?: string[]
  /**
   * 脅威の種類 → 危険度の分類 → 放銃率。
   * 分類だけの項目（'musuji-456'）と、残りの筋の本数の帯を付けた項目（'musuji-456@L3'、dangerKey）がある
   */
  danger?: Record<ThreatType, Record<string, RateStat>>
  /** 危険度の表だけを測り直したときの記録（bench/calibrate-merge.ts --danger-only） */
  dangerSource?: { generatedAt: string; games: number; rounds: number }
  /** 放銃したときの平均失点 */
  dealInLoss?: Record<ThreatType, { dealer: number; nonDealer: number }>
  /** 当たり牌が他家から実際に切られる割合（見えていない牌を一様に並べた場合との比） */
  ronRate?: { dama: number; riichi: number }
  /**
   * 他家の打牌1回あたり、自分以外の和了で局が終わる確率。
   * byWall[山の残り枚数÷10][自分以外の立直者数 0,1,2+]。立直者 0 の列は「この先の立直も平均として含む」値。
   * selfRiichiByWall[山の残り枚数÷10]：自分が立直しているとき
   */
  hazard?: { byWall: number[][]; selfRiichiByWall: number[] }
  /** 荒牌流局時の平均収支 */
  drawPayment?: { tenpai: number; noten: number }
  /** 立直和了の打点 ÷ 裏ドラ・一発を除いた打点 */
  riichiBonusRate?: number
  /**
   * 1打牌あたりの放銃率 [山の残り枚数÷10]。
   * all：脅威の有無を問わない（今は脅威がなくても、この先の立直・仕掛けへの放銃を含む）
   * unseen：打った時点で脅威が見えていなかった打牌（ダマ聴牌などへの放銃）
   */
  discardDealIn?: { all: number[]; unseen: number[]; loss: number }
  /** 他家の立直者がいないとき、他家の打牌1回あたりにそれが立直宣言である割合 [山の残り枚数÷10]（bench/calibrate-riichi.ts） */
  riichiAppear?: { byWall: number[]; n?: number[]; games?: number }
  /**
   * 他家の和了で局が終わったときの自分の平均失点（他家のツモの支払い。他家どうしのロンは 0）。
   * byRiichi[自分以外の立直者数 0,1,2+][自分が子 0／親 1]（bench/calibrate-otherwin.ts）
   */
  otherWinLoss?: { byRiichi: number[][]; n?: number[][]; games?: number }
  /**
   * 立直していない聴牌のときの実測（bench/calibrate-dama.ts）。
   * hazardByWall[門前0／仕掛け1][山の残り÷10][自分以外の立直者 0,1,2+]：他家の打牌1回あたり、他家の和了で局が終わる確率
   * ronRate[門前0／仕掛け1]：当たり牌が切られる割合
   */
  damaTenpai?: { hazardByWall: number[][][]; hazardN?: number[][][]; ronRate: number[]; ronN?: number[]; games?: number }
  /**
   * 配牌の方針（押し引きの4分類）の区切り（bench/calibrate-haipai.ts）。
   * 最初の自分の番の最善の候補の、和了率（fastWinRate 以上なら速い）と和了時の平均点（highWinValue 以上なら高い）。
   * どちらも AI 同士の配牌の中央値。評価の精度ごとに分ける。n は測った配牌の数
   */
  haipai?: Record<'full' | 'light', { fastWinRate: number; highWinValue: number }> & { n?: number }
  /**
   * 当たり牌が切られる割合を、待ちの牌の分類（ronCategory：聴牌者の河から見たスジ・無スジ・字牌の見え枚数）で分けた実測
   * （bench/calibrate-ron.ts）。p は一様に並べた場合との比（1 を超えることもある）、n は実際に切られた回数。
   * 'honor' は字牌の見え枚数をまとめた値。
   * 測ってあるだけで、評価エンジンはまだ使っていない（使うと AI 相手の予測は少し良くなるが、Miai との一致は下がった。
   * 誰を相手にした評価にするかを決めてから使う。docs/calibration.md）
   */
  ronByWait?: Record<RonState, Record<string, { p: number; n: number }>> & { games?: number; generatedAt?: string }
  /**
   * 他家が切る牌の種類の偏り（見えていない牌を一様に並べた場合との比。bench/calibrate-discard.ts）。
   * byClass[牌の種類][山の残り÷20]、n は実際に切られた回数。種類は '19'（1・9）・'28'・'37'（3〜7）・'honor'（字牌）。
   * 序盤は字牌や 1・9 がよく切られ、3〜7 はほとんど切られない
   */
  discardFreq?: { byClass: Record<DiscardClass, number[]>; n: Record<DiscardClass, number[]>; games?: number; generatedAt?: string }
  /**
   * 自分の手の状態ごとの実測（bench/calibrate-state.ts）。[状態][脅威][山の残り÷5]
   * 脅威は 0：立直者なし（2副露以上の有無を問わない）、1：立直者なし・2副露以上がいる、2：立直1人、3：立直2人以上。
   * otherEnd：他家が山から1枚ツモるごとに、他家の和了（自分は放銃していない）で局が終わる確率。
   * dealIn：自分の打牌1回ごとに放銃する確率。
   * ronRate：聴牌の種類ごとに、当たり牌が切られる割合。対局の結果と合うように決めた値（立直は、立直の収支の予測が実際と合う 0.5）
   *   （ronRate・damaTenpai.ronRate は打牌1回ごとの平均で、なかなか出ない待ちほど長く残って何度も数えられるので、低めに出ていた）。
   * riichiAppear：他家が山から1枚ツモるごとに、その他家が立直する確率（自分が立直すると大きく減る）
   */
  byState?: { otherEnd: StateTable; dealIn: StateTable; riichiAppear: StateTable; ronRate?: Record<'riichi' | 'dama' | 'open', number>; games?: number; generatedAt?: string }
}

/**
 * 自分の手の状態（byState の分け方）：2向聴以上・1向聴・門前の聴牌（立直せず）・仕掛けた聴牌・立直
 */
export const SELF_STATES = ['far', 'one', 'dama', 'open', 'riichi'] as const
export type SelfState = (typeof SELF_STATES)[number]
export type StateTable = Record<SelfState, number[][]>
/** byState の山の残りの区切り（枚） */
export const WALL_BAND = 5

/** 他家が切る牌の種類（discardFreq の分け方） */
export type DiscardClass = '19' | '28' | '37' | 'honor'

export function discardClass(kind: number): DiscardClass {
  if (kind >= 27) return 'honor'
  const r = kind % 9
  return r === 0 || r === 8 ? '19' : r === 1 || r === 7 ? '28' : '37'
}

/** 聴牌者の状態：立直・門前のダマ・仕掛け */
export type RonState = 'riichi' | 'dama' | 'open'

/** 検証用：環境変数 MAHJONG_NO_CALIBRATION=1 なら実測値を使わず既定値だけで動かす（Node 実行時のみ） */
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
const disabled = env?.MAHJONG_NO_CALIBRATION === '1'

export const CALIBRATION: CalibrationData = disabled ? { version: 0 } : (data as CalibrationData)

/** サンプル数がこれ未満の分類は使わず、上位の分類か既定値に戻す */
export const MIN_SAMPLES = 300

/** 経験則による既定値（%）。実測値がない場合に使う */
export const DEFAULT_DANGER_PERCENT: Record<string, number> = {
  genbutsu: 0,
  unknown: 8,
  'honor-s3': 1,
  'honor-s2': 3,
  'honor-s1': 6,
  'honor-s0': 8,
  'suji-19': 3,
  'suji-28': 4,
  'suji-37': 5,
  nakasuji: 4,
  katasuji: 8,
  'musuji-19': 6,
  'musuji-28': 9,
  'musuji-37': 11,
  'musuji-456': 13,
}

/** 副露の脅威は立直の何倍の危険度とみなすか（実測がない場合） */
const DEFAULT_THREAT_SCALE: Record<ThreatType, number> = { riichi: 1, open3: 0.5, open2: 0.25 }

/** 危険度の表の項目名：分類に、残りの筋の本数の帯（0〜3）を付けたもの。'musuji-456' と 3 → 'musuji-456@L3' */
export function dangerKey(category: string, band: number): string {
  return `${category}@L${band}`
}

/**
 * 分類の放銃率（%）。band は残りの筋の本数の帯（danger.ts の sujiLinesBand）。省くと帯で分けない。
 * 実測値（サンプル十分）を「細分類＋帯 → 分類＋帯 → 細分類 → 分類」の順に探し、なければ既定値を使う。
 */
export function dangerPercent(type: ThreatType, category: string, band?: number): number {
  const table = CALIBRATION.danger?.[type]
  for (const cat of fallbackChain(category, band)) {
    const s = table?.[cat]
    if (s && s.n >= MIN_SAMPLES) return s.p * 100
  }
  // 副露の表に十分なデータがなければ、立直の表を縮小して使う
  if (type !== 'riichi') return dangerPercent('riichi', category, band) * DEFAULT_THREAT_SCALE[type]
  for (const cat of fallbackChain(category)) {
    if (cat in DEFAULT_DANGER_PERCENT) return refineDefault(category, DEFAULT_DANGER_PERCENT[cat])
  }
  return DEFAULT_DANGER_PERCENT.unknown
}

/**
 * 'musuji-28+onechance' と帯 3 →
 * ['musuji-28+onechance@L3', 'musuji-28@L3', 'musuji-28+onechance', 'musuji-28']
 */
function fallbackChain(category: string, band?: number): string[] {
  const i = category.indexOf('+')
  const cats = i < 0 ? [category] : [category, category.slice(0, i)]
  return band === undefined ? cats : [...cats.map((c) => dangerKey(c, band)), ...cats]
}

function refineDefault(category: string, base: number): number {
  if (category.endsWith('+nochance')) return Math.min(base, category.includes('19') ? 3 : 4)
  if (category.endsWith('+onechance')) return base * 0.7
  return base
}

export function dealInLoss(type: ThreatType, dealer: boolean): number {
  const v = CALIBRATION.dealInLoss?.[type]
  if (v) return dealer ? v.dealer : v.nonDealer
  return type === 'riichi' ? (dealer ? 9600 : 6400) : dealer ? 5800 : 3900
}

export function ronRate(riichi: boolean): number {
  const r = CALIBRATION.ronRate
  return r ? (riichi ? r.riichi : r.dama) : riichi ? 0.25 : 0.45
}

/** 他家の打牌1回あたりに、自分以外の和了で局が終わる確率（山の残り枚数 wall の時点） */
export function otherEndHazard(wall: number, riichiThreats: number, openThreats: number, selfRiichi: boolean): number {
  const h = CALIBRATION.hazard
  if (h) {
    const w = Math.max(0, Math.min(h.byWall.length - 1, Math.floor(wall / 10)))
    const base = selfRiichi ? h.selfRiichiByWall[w] : h.byWall[w][Math.min(riichiThreats, 2)]
    // 2副露以上の相手がいれば少し上げる（実測していないので控えめな目安）
    return base * (1 + 0.15 * openThreats)
  }
  const base = 0.03 + 0.025 * riichiThreats + 0.008 * openThreats
  return selfRiichi ? base * 0.6 : base
}

export function drawPayment(tenpai: boolean): number {
  const d = CALIBRATION.drawPayment
  if (d) return tenpai ? d.tenpai : d.noten
  return tenpai ? 1000 : -500
}

export function riichiBonusRate(): number {
  return CALIBRATION.riichiBonusRate ?? 1.2
}

/**
 * 今は見えていない脅威（この先の立直、ダマ聴牌）に対する、1打牌あたりの放銃率と失点。
 * @param threatsVisible 評価した時点で脅威（立直・2副露以上）が見えているか
 */
export function futureDealIn(wall: number, threatsVisible: boolean): { rate: number; loss: number } {
  const d = CALIBRATION.discardDealIn
  if (!d) return { rate: 0, loss: 0 }
  const w = Math.max(0, Math.min(d.all.length - 1, Math.floor(wall / 10)))
  return { rate: threatsVisible ? d.unseen[w] : d.all[w], loss: d.loss }
}

/** 他家のツモ1回あたりに、その他家が新たに立直する確率（自分の手が state、山の残り枚数が wall、脅威が threat の時点） */
export function riichiAppearRate(state: SelfState, wall: number, threat: number): number {
  const t = CALIBRATION.byState?.riichiAppear
  if (t) return bandOf(t[state][threat], wall)
  const r = CALIBRATION.riichiAppear
  if (r) return r.byWall[Math.max(0, Math.min(r.byWall.length - 1, Math.floor(wall / 10)))]
  return wall >= 20 ? 0.03 : 0.01
}

/** 他家の和了で局が終わったときの自分の平均失点（点、正の値） */
export function otherWinLoss(riichiThreats: number, dealer: boolean): number {
  const t = CALIBRATION.otherWinLoss
  const k = Math.min(riichiThreats, 2)
  if (t) return t.byRiichi[k][dealer ? 1 : 0]
  const base = [850, 1050, 1000][k]
  return dealer ? base * 1.5 : base
}

/**
 * 自分が立直せずに聴牌しているとき、他家の和了で局が終わる確率を何倍にするか（全局面の平均 hazard に対する比）。
 * 自分が先に和了る分だけ他家の和了は減る。サンプルの少ない山の帯は 1 倍
 */
export function damaHazardFactor(wall: number, open: boolean, riichiThreats: number): number {
  const d = CALIBRATION.damaTenpai
  const h = CALIBRATION.hazard
  if (!d || !h || !Array.isArray(d.hazardByWall[0][0])) return 1
  const b = Math.max(0, Math.min(d.hazardByWall[0].length - 1, Math.floor(wall / 10)))
  const k = Math.min(riichiThreats, 2)
  const n = d.hazardN?.[open ? 1 : 0][b][k] ?? Infinity
  const base = h.byWall[b][k]
  if (n < 2000 || base <= 0) return 1
  return Math.max(0.3, Math.min(1.5, d.hazardByWall[open ? 1 : 0][b][k] / base))
}

/** discardFreq の欄を使うのに必要な、実際に切られた回数 */
const MIN_DISCARD_HITS = 500

/**
 * 山の残りが wall のころ、他家がその種類の牌を切る割合（一様に並べた場合との比）。
 * 実測がなければ、鳴きの機会の目安として使ってきたダマのロン率（全体の値）を返す
 */
export function discardFrequency(kind: number, wall: number): number {
  const d = CALIBRATION.discardFreq
  const c = discardClass(kind)
  const row = d?.byClass[c]
  if (row) {
    const b = Math.max(0, Math.min(row.length - 1, Math.floor(wall / 20)))
    if ((d.n[c][b] ?? 0) >= MIN_DISCARD_HITS) return row[b]
  }
  return ronRate(false)
}

/** byState の脅威の番号 */
export function threatIndex(riichiThreats: number, openThreats: number): number {
  return riichiThreats >= 2 ? 3 : riichiThreats === 1 ? 2 : openThreats > 0 ? 1 : 0
}

const bandOf = (row: number[], wall: number) => row[Math.max(0, Math.min(row.length - 1, Math.floor(wall / WALL_BAND)))]

/** 自分の手が state のとき、他家のツモ1回あたりに、自分以外の和了で局が終わる確率（threat は threatIndex） */
export function stateEndHazard(state: SelfState, wall: number, threat: number): number {
  const t = CALIBRATION.byState?.otherEnd
  if (t) return bandOf(t[state][threat], wall)
  const riichi = Math.max(0, threat - 1)
  const base = otherEndHazard(wall, riichi, threat === 1 ? 1 : 0, state === 'riichi')
  return state === 'dama' || state === 'open' ? base * damaHazardFactor(wall, state === 'open', riichi) : base
}

/** 自分の手が state のとき、打牌1回あたりに放銃する確率（どの牌を切るかは問わない平均） */
export function stateDealIn(state: SelfState, wall: number, threat: number): number {
  const t = CALIBRATION.byState?.dealIn
  return t ? bandOf(t[state][threat], wall) : futureDealIn(wall, false).rate
}

/** 聴牌しているとき、見えていない牌を一様に並べた場合と比べて、当たり牌が切られる割合 */
export function tenpaiRonRate(state: RonState): number {
  return CALIBRATION.byState?.ronRate?.[state] ?? (state === 'riichi' ? ronRate(true) : damaRonRate(state === 'open'))
}

/** 立直していない聴牌で、当たり牌が切られる割合（門前・仕掛け別。実測がなければダマ全体の値） */
export function damaRonRate(open: boolean): number {
  const d = CALIBRATION.damaTenpai
  return d ? d.ronRate[open ? 1 : 0] : ronRate(false)
}

