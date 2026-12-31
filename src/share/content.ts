/**
 * シェアする内容と、X の投稿文
 */
import type { Rank } from '../engine/coach/rank'
import type { Action, Seat } from '../engine/game/types'
import type { PlayerView } from '../engine/game/view'
import type { DecisionType } from '../engine/evaluator/types'
import { SITE_URL } from '../site/config'

/** この点以下の判断は「DORASILLチャレンジ」として出題できる */
export const CHALLENGE_MAX_SCORE = 70

export type ShareContent =
  | {
      kind: 'result'
      length: 'tonpuu' | 'hanchan'
      /** 1〜4 */
      place: number
      /** 最後の卓（自分の席からの見え方） */
      view: PlayerView
      /** 4人の最終の持ち点（席順）と、順位順に並べた席 */
      points: readonly number[]
      order: readonly Seat[]
      decisions: number
      /** 90点以上の判断の数 */
      great: number
      /** 段位の名前（記録を読めなかったときは null） */
      rank: string | null
    }
  | { kind: 'challenge'; view: PlayerView; action: Action; label: string; decision: DecisionType; score: number }
  /** games はその段位に上がるまでに打った対局の数（10級のままなら 0） */
  | { kind: 'rank'; rank: Rank; promoted: '昇級' | '昇段' | null; games: number }

const TAG = '#DORASILL'

export const lengthName = (l: 'tonpuu' | 'hanchan') => (l === 'tonpuu' ? '東風戦' : '東南戦')

/** 自分の選択の言い方（打牌は「5筒切り」、それ以外は「スキップ（3索）」など名前のまま） */
export const choiceName = (c: { decision: DecisionType; label: string }) =>
  c.decision !== 'discard' ? c.label : c.label.includes('（立直）') ? c.label.replace('（立直）', '切り立直') : `${c.label}切り`

export const challengeQuestion = (d: DecisionType) => (d === 'discard' ? 'あなたなら何を切る？' : 'あなたならどうする？')

/** 投稿文（アドレスは付けない。X の投稿画面には別に渡す） */
export function shareText(c: ShareContent): string {
  switch (c.kind) {
    case 'result':
      return [
        `${lengthName(c.length)}を打って、${c.points[0].toLocaleString()}点の${c.place}位でした！`,
        `${c.decisions}回の判断のうち、好判断は${c.great}回${c.rank ? `。段位は${c.rank}` : ''}。`,
        TAG,
      ].join('\n')
    case 'challenge':
      return [`DORASILLチャレンジ！`, `私は「${choiceName(c)}」で${c.score}点。${challengeQuestion(c.decision)}`, `${TAG} #DORASILLチャレンジ`].join('\n')
    case 'rank':
      return [
        c.promoted ? `DORASILL ${c.rank.name}を、${c.games.toLocaleString()}対局で達成しました！` : `DORASILLで${c.rank.name}です。${c.games ? `${c.games.toLocaleString()}対局で達成しました。` : ''}`,
        `段位ポイントは${c.rank.next ? `${c.rank.points.toLocaleString()}pt、${c.rank.next.name}まであと${c.rank.next.remaining.toLocaleString()}pt` : `${c.rank.points.toLocaleString()}pt`}。`,
        TAG,
      ].join('\n')
  }
}

/** スマホの共有メニューに、画像と一緒に渡す文 */
export const sheetText = (c: ShareContent) => `${shareText(c)}\n${SITE_URL}`

/** X の投稿画面を、文とアドレスを入れた状態で開くアドレス。page は画像つきページ（あれば X が投稿に画像を出す） */
export function postUrl(c: ShareContent, page: string | null): string {
  return `https://x.com/intent/tweet?${new URLSearchParams({ text: `${shareText(c)}\n`, url: page ?? SITE_URL })}`
}
