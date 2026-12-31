import { describe, expect, it } from 'vitest'
import { rankOfPoints } from '../engine/coach/rank'
import { makeView } from '../engine/testing/makeView'
import { choiceName, postUrl, shareText, sheetText, type ShareContent } from './content'

const view = makeView({ hand: '123m456p789s24s99m1z' })
const action = view.legalActions[0]
const samples: ShareContent[] = [
  { kind: 'result', length: 'hanchan', place: 1, view, points: [100_000, 0, 0, 0], order: [0, 1, 2, 3], decisions: 217, great: 120, rank: '十段' },
  { kind: 'result', length: 'tonpuu', place: 4, view, points: [-1200, 40_000, 31_200, 30_000], order: [1, 2, 3, 0], decisions: 52, great: 10, rank: null },
  { kind: 'challenge', view, action, label: '赤5筒（立直）', decision: 'discard', score: 57 },
  { kind: 'challenge', view, action, label: 'スキップ（赤5筒）', decision: 'call', score: 0 },
  { kind: 'rank', rank: rankOfPoints(1_234_567), promoted: '昇段', games: 1234 },
  { kind: 'rank', rank: rankOfPoints(0), promoted: null, games: 0 },
]
/** X の数え方：日本語などは2、半角は1。アドレスは長さによらず23 */
const weight = (s: string) => [...s].reduce((n, ch) => n + (ch.codePointAt(0)! > 0x10ff ? 2 : 1), 0) + 1 + 23

describe('シェアの投稿文', () => {
  it('どの内容にも #DORASILL が入り、X の上限（280）に収まる', () => {
    for (const c of samples) {
      const t = shareText(c)
      // タグの直後に日本語が続くと、別のタグとして扱われる
      expect(t).toMatch(/#DORASILL(\s|$)/)
      expect(weight(t)).toBeLessThanOrEqual(280)
      // 共有メニューに渡す文は、アドレスがタグにくっつかないよう改行で分ける
      expect(sheetText(c)).toBe(`${t}\nhttps://dorasill.plotduck.com/`)
    }
  })
  it('チャレンジには、自分の選択と点数を入れ、最善の答えは入れない', () => {
    expect(shareText(samples[2])).toBe('DORASILLチャレンジ！\n私は「赤5筒切り立直」で57点。あなたなら何を切る？\n#DORASILL #DORASILLチャレンジ')
    expect(shareText(samples[3])).toContain('私は「スキップ（赤5筒）」で0点。あなたならどうする？')
  })
  it('結果には、順位と持ち点を入れる', () => {
    expect(shareText(samples[1])).toBe('東風戦を打って、-1,200点の4位でした！\n52回の判断のうち、好判断は10回。\n#DORASILL')
  })
  it('段位は、上がったときは達成を、ふだんは今の段位を伝える', () => {
    expect(shareText({ kind: 'rank', rank: rankOfPoints(20_000), promoted: '昇段', games: 14 })).toMatch(/^DORASILL 初段を、14対局で達成しました！\n段位ポイントは20,000pt、/)
    expect(shareText({ kind: 'rank', rank: rankOfPoints(500), promoted: null, games: 3 })).toMatch(/^DORASILLで7級です。3対局で達成しました。\n/)
    expect(shareText(samples[5])).toMatch(/^DORASILLで10級です。\n/)
  })
  it('打牌は「切り」を付ける', () => {
    expect(choiceName({ decision: 'discard', label: '東' })).toBe('東切り')
  })
  it('投稿画面のアドレスに、# や改行を崩さずに渡す', () => {
    for (const c of samples) {
      const u = new URL(postUrl(c, null))
      expect(u.origin + u.pathname).toBe('https://x.com/intent/tweet')
      expect(u.searchParams.get('text')?.trim()).toBe(shareText(c))
      expect(u.searchParams.get('url')).toBe('https://dorasill.plotduck.com/')
      expect(new URL(postUrl(c, 'https://share.plotduck.com/abc')).searchParams.get('url')).toBe('https://share.plotduck.com/abc')
    }
  })
})
