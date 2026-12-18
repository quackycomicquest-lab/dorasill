import { describe, expect, it } from 'vitest'
import { labelChunks } from './labels'

describe('候補の名前の区切り', () => {
  it('鳴きの候補は、鳴く牌・＋鳴いた牌・→切る牌に分ける', () => {
    expect(labelChunks('チー（6筒7筒＋8筒） → 9筒切り')).toEqual(['チー', '（6筒7筒', '＋8筒）', '→9筒', '切り'])
  })
  it('途中の赤ドラの前でも分ける（先頭の赤は分けない）', () => {
    expect(labelChunks('チー（4筒赤5筒＋3筒） → 8索切り')).toEqual(['チー', '（4筒', '赤5筒', '＋3筒）', '→8索', '切り'])
  })
  it('括弧の付く候補は、括弧の前で分ける', () => {
    expect(labelChunks('暗槓（4萬）')).toEqual(['暗槓', '（4萬）'])
    expect(labelChunks('赤5萬（立直）')).toEqual(['赤5萬', '（立直）'])
  })
  it('区切りのない名前はそのまま', () => {
    expect(labelChunks('スキップ')).toEqual(['スキップ'])
  })
  it('つなげると元の名前に戻る（→ の前後の空白だけ詰める）', () => {
    const l = 'ポン（8索8索＋8索） → 北切り'
    expect(labelChunks(l).join('')).toBe(l.replace(' → ', '→'))
  })
})
