import { describe, expect, it } from 'vitest'
import { MahjongGame } from '../game/game'
import { efficiencyBot } from '../game/simpleBots'
import { playToEnd } from '../game/testUtils'
import type { Action } from '../game/types'
import type { PlayerView } from '../game/view'
import { createRng } from '../game/wall'
import { kindName, kindOf, parseHand, type PhysicalTile } from '../rules/tile'
import { makeView } from '../testing/makeView'
import { dangerPercent } from '../calibration/calibration'
import { dangerCategory, findThreats, openSujiLines, seenCounts, sujiLinesBand, tileDanger } from './danger'
import { createAiBot, decide } from './player'
import { DEFAULT_OPPONENTS, makeOpponents, makeProfile, PERSONALITY_IDS, randomOpponents } from './profile'

const discardedKind = (view: PlayerView, a: Action) =>
  a.type === 'discard' ? kindName(view.hand.find((t) => t.id === a.tileId)!.kind) : a.type

const rand = createRng(1)
const speed = makeProfile('speed', 2)
const defense = makeProfile('defense', 2)
const value = makeProfile('value', 2)

// ---------------------------------------------------------------------------

describe('危険度の推定', () => {
  const view = makeView({ hand: '123m456p789s1122z', rivers: { 2: ['1z', '4m', '6p*'] } })
  const seen = seenCounts(view)
  const [threat] = findThreats(view)

  it('立直者を脅威として検出し、現物は0', () => {
    expect(threat.seat).toBe(2)
    expect(tileDanger(kindOf('m', 4), threat, seen, 2)).toBe(0)
  })

  it('スジは無スジより安全、中張の無スジが最も危険', () => {
    const d = (n: string) => tileDanger(parseHand(n)[0].kind, threat, seen, 2)
    expect(d('1m')).toBeLessThan(d('2m')) // 1m は 4m のスジ
    expect(d('7m')).toBeLessThan(d('5s'))
    expect(d('3p')).toBeLessThan(d('5s')) // 3p は 6p のスジ
    expect(d('5s')).toBeGreaterThan(5) // 中張の無スジは高い
  })

  it('4枚とも見えている字牌（最後の1枚）は現物と同じく安全', () => {
    // 南：自分の手に1枚、立直者以外の河に2枚、ドラ表示牌に1枚
    const v = makeView({ hand: '123m456p789s12z345s', rivers: { 1: ['2z'], 2: ['6p*'], 3: ['2z'] }, dora: '2z' })
    const [t] = findThreats(v)
    const south = parseHand('2z')[0].kind
    expect(dangerCategory(south, t.safeKinds, seenCounts(v), 3)).toBe('genbutsu')
    expect(tileDanger(south, t, seenCounts(v), 3)).toBe(0)
    // 3枚見えているだけなら単騎の可能性が残る
    const v3 = makeView({ hand: '123m456p789s12z345s', rivers: { 1: ['2z'], 2: ['6p*'] }, dora: '2z' })
    expect(dangerCategory(south, findThreats(v3)[0].safeKinds, seenCounts(v3), 3)).toBe('honor-s3')
  })

  it('残りの筋の本数：どちらかの端が現物の筋は消える', () => {
    expect(openSujiLines(new Set())).toBe(18)
    expect(openSujiLines(threat.safeKinds)).toBe(14) // 4m で 1-4m・4-7m、6p で 3-6p・6-9p が消える（1z は筋と無関係）
    expect([18, 13, 12, 10, 9, 7, 6, 0].map(sujiLinesBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
  })

  it('同じ無スジでも、通った筋が多い（残りが少ない）ほど危険', () => {
    // 河：1z 4m 6p（残り14本）と、さらに筋を通した河（残り6本以下）
    const late = makeView({
      hand: '123m456p789s1122z',
      rivers: { 2: ['1z', '4m', '6p', '4s', '6s', '5m', '5p', '2s', '1m', '3m', '9p*'] },
    })
    const [t] = findThreats(late)
    expect(openSujiLines(t.safeKinds)).toBeLessThanOrEqual(6)
    const four = parseHand('4p')[0].kind // どちらの河でも無スジ4〜6
    const early = tileDanger(four, threat, seen, 3)
    expect(dangerCategory(four, t.safeKinds, seenCounts(late), 3)).toBe(dangerCategory(four, threat.safeKinds, seen, 3))
    expect(tileDanger(four, t, seenCounts(late), 3)).toBeGreaterThan(early * 1.3)
  })

  it('帯の実測がない項目は、帯なしの分類の値に戻る', () => {
    expect(dangerPercent('riichi', 'musuji-456', 9)).toBe(dangerPercent('riichi', 'musuji-456'))
  })

  it('初級は現物しか区別しない', () => {
    const lv1 = (n: string) => tileDanger(parseHand(n)[0].kind, threat, seen, 1)
    expect(lv1('1m')).toBe(lv1('5s'))
    expect(lv1('4m')).toBe(0)
  })
})

describe('押し引き', () => {
  // 搭子4つ＋孤立牌6枚の4向聴。5m は立直者の現物（切ると5向聴に戻る）
  const hand = '45m79m24p68p159s136z'

  it('脅威がなければ孤立牌から切る', () => {
    const view = makeView({ hand })
    const d = decide(view, defense, rand)
    expect(['1索', '5索', '9索', '東', '西', '發']).toContain(discardedKind(view, d.action))
  })

  it('他家の立直に対して、遠い手なら現物を切って降りる', () => {
    // ドラ表示牌を東以外にして、字牌も1枚しか見えていない（危険度が十分ある）状態にする
    const view = makeView({ hand, rivers: { 2: ['2z', '5m*'] }, dora: '9p' })
    const d = decide(view, defense, rand)
    expect(discardedKind(view, d.action)).toBe('5萬')
  })

  it('聴牌していれば無スジでも押す（聴牌を崩さない）', () => {
    // 123456789m 346p 55s → 3p か 6p を切れば聴牌維持
    const view = makeView({ hand: '123456789m3455s6p', rivers: { 2: ['2z', '1z*'] } })
    for (const profile of [speed, value]) {
      const d = decide(view, profile, rand)
      expect(['3筒', '6筒']).toContain(discardedKind(view, d.action))
    }
  })
})

describe('立直判断', () => {
  it('役なし聴牌は立直する', () => {
    // 123m 456p 789s 24s 99m + 1z → 1z切りで3s嵌張（役なし）
    const view = makeView({ hand: '123m456p789s24s99m1z', riichiAllowed: true })
    const d = decide(view, defense, rand)
    expect(d.action).toMatchObject({ type: 'discard', riichi: true })
    expect(discardedKind(view, d.action)).toBe('東')
  })

  it('役ありで満貫以上ならダマ', () => {
    // 白暗刻・赤5p・ドラ2m・ドラ7s → ダマで満貫
    const view = makeView({ hand: '555z234m067p78s99s1z', riichiAllowed: true, dora: '1m6s' })
    const d = decide(view, makeProfile('value', 3), rand)
    expect(d.action).toMatchObject({ type: 'discard' })
    expect((d.action as { riichi?: boolean }).riichi).toBeFalsy()
    expect(discardedKind(view, d.action)).toBe('東')
  })
})

describe('鳴き判断', () => {
  const ponOf = (tile: PhysicalTile, hand: PhysicalTile[]): Action[] => {
    const same = hand.filter((t) => t.kind === tile.kind)
    return [{ type: 'pon', seat: 0, tileIds: [same[0].id, same[1].id] }]
  }

  it('速攻型は役牌をポンする', () => {
    const view = makeView({ hand: '66z234m57p13s689s9m', response: { from: 3, tile: '6z', actions: ponOf } })
    expect(decide(view, speed, rand).action.type).toBe('pon')
  })

  it('役が無くなるチーはしない（中級以上）', () => {
    // 么九牌が多く、断幺九・役牌・染め手のどれにもならない
    const view = makeView({
      hand: '13m79p19s123z45s67s',
      response: {
        from: 3,
        tile: '2m',
        actions: (_tile, hand) => {
          const a = hand.find((t) => t.kind === kindOf('m', 1))!
          const b = hand.find((t) => t.kind === kindOf('m', 3))!
          return [{ type: 'chi', seat: 0, tileIds: [a.id, b.id] }]
        },
      },
    })
    expect(decide(view, speed, rand).action.type).toBe('pass')
  })
})

describe('AI同士の対局', () => {
  it('既定の3人＋牌効率ボットで東南戦3局を最後まで打てる（合法手のみ）', { timeout: 120000 }, () => {
    for (let seed = 1; seed <= 3; seed++) {
      const r = createRng(seed)
      const [a, b, c] = DEFAULT_OPPONENTS
      const game = new MahjongGame({ seed })
      playToEnd(game, { 0: efficiencyBot, 1: createAiBot(a, r), 2: createAiBot(b, r), 3: createAiBot(c, r) })
      expect(game.phase.type).toBe('gameEnd')
    }
  })

  it('ハイブリッド型を含む全タイプで最後まで打てる（合法手のみ）', { timeout: 120000 }, () => {
    const ids = PERSONALITY_IDS.filter((id) => !['speed', 'defense', 'value'].includes(id))
    for (let i = 0; i < ids.length; i += 3) {
      const r = createRng(100 + i)
      const [a, b, c] = makeOpponents([ids[i], ids[(i + 1) % ids.length], ids[(i + 2) % ids.length]], 3)
      const game = new MahjongGame({ seed: 100 + i, config: { length: 'tonpuu' } })
      playToEnd(game, { 0: efficiencyBot, 1: createAiBot(a, r), 2: createAiBot(b, r), 3: createAiBot(c, r) })
      expect(game.phase.type).toBe('gameEnd')
    }
  })

  it('強さ1〜3のすべてで最後まで打てる', { timeout: 120000 }, () => {
    const r = createRng(9)
    const game = new MahjongGame({ seed: 9, config: { length: 'tonpuu' } })
    playToEnd(game, {
      0: createAiBot(makeProfile('speed', 1), r),
      1: createAiBot(makeProfile('defense', 2), r),
      2: createAiBot(makeProfile('value', 3), r),
      3: createAiBot(makeProfile('speed', 3), r),
    })
    expect(game.phase.type).toBe('gameEnd')
  })
})

describe('卓の対戦相手', () => {
  it('席ごとに独立にランダムで選ぶ（同じタイプが3人そろうこともある）', () => {
    const r = createRng(1)
    const seen = new Set<string>()
    let triple = false
    for (let i = 0; i < 2000; i++) {
      const t = randomOpponents(r)
      t.forEach((id) => seen.add(id))
      if (t[0] === t[1] && t[1] === t[2]) triple = true
    }
    expect(seen.size).toBe(PERSONALITY_IDS.length)
    expect(triple).toBe(true)
  })

  it('同じタイプが複数いるときは名前に A・B・C をつける', () => {
    expect(makeOpponents(['defense', 'defense', 'defense'], 2).map((p) => p.name)).toEqual(['守備型A', '守備型B', '守備型C'])
    expect(makeOpponents(['speed', 'balance', 'speed'], 2).map((p) => p.name)).toEqual(['速攻型A', 'バランス型', '速攻型B'])
  })
})
