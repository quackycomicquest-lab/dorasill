/**
 * AIプレイヤーの設定（仕様 §2-4）
 *
 * 「性格（打ち筋）」と「強さ」を別々に設定する。
 * 性格は判断方針の重みで表し、ランダムに打たせることで個性を出すことはしない。
 */

export interface Personality {
  /** 押し引きの攻撃性 0〜1（高いほど他家の立直に押す） */
  aggression: number
  /** 鳴きやすさ 0〜1 */
  callTendency: number
  /** 打点志向 0〜1（高いほどドラ・役牌・染め手を残し、高い手を狙う） */
  valueFocus: number
  /** 立直志向 0〜1（低いと役ありの聴牌でダマを選びやすい） */
  riichiTendency: number
}

/**
 * 強さ
 * 1 初級: 受け入れ枚数を見ない／安全牌は現物だけ／役なしで鳴くことがある／判断にばらつき
 * 2 中級: 受け入れ枚数（見えている牌を考慮）／スジ・字牌の枚数で守備／役のない鳴きはしない
 * 3 上級: 中級に加えて壁・ワンチャンス、聴牌時は打点も比較、立直とダマを打点で判断、ばらつきなし
 */
export type Strength = 1 | 2 | 3

export interface AiProfile {
  id: string
  name: string
  description: string
  personality: Personality
  strength: Strength
}

export const PERSONALITIES = {
  speed: {
    label: '速攻型',
    description: '鳴きを多用して速さ重視。押し気味。',
    personality: { aggression: 0.75, callTendency: 0.85, valueFocus: 0.15, riichiTendency: 0.6 },
  },
  defense: {
    label: '守備型',
    description: '門前中心で、他家の立直には早めに降りる。',
    personality: { aggression: 0.15, callTendency: 0.2, valueFocus: 0.4, riichiTendency: 0.7 },
  },
  value: {
    label: '打点型',
    description: 'ドラ・役牌・染め手を活かして高い手を狙う。立直は積極的。',
    personality: { aggression: 0.5, callTendency: 0.45, valueFocus: 0.9, riichiTendency: 0.9 },
  },
  // ---- ハイブリッド型（上の3タイプの重みを混ぜたもの）
  speedValue: {
    label: '鳴き打点型',
    description: '役牌・染め手・ドラを鳴いて仕上げる。安い鳴きはしない。押し気味。',
    personality: { aggression: 0.65, callTendency: 0.7, valueFocus: 0.75, riichiTendency: 0.75 },
  },
  defenseValue: {
    label: '門前打点型',
    description: '門前で高い手を作って立直。他家の立直には打点を見て慎重に押し引き。',
    personality: { aggression: 0.3, callTendency: 0.25, valueFocus: 0.8, riichiTendency: 0.9 },
  },
  speedDefense: {
    label: 'かわし型',
    description: '安く早い鳴きで局を流す。他家の立直にはすぐ降りる。',
    personality: { aggression: 0.25, callTendency: 0.65, valueFocus: 0.2, riichiTendency: 0.55 },
  },
  balance: {
    label: 'バランス型',
    description: '攻守・鳴き・打点のどれにも偏らない平均的な打ち手。',
    personality: { aggression: 0.45, callTendency: 0.5, valueFocus: 0.5, riichiTendency: 0.75 },
  },
} as const satisfies Record<string, { label: string; description: string; personality: Personality }>

export type PersonalityId = keyof typeof PERSONALITIES

export function makeProfile(personality: PersonalityId, strength: Strength, name?: string): AiProfile {
  const p = PERSONALITIES[personality]
  return {
    id: `${personality}-${strength}`,
    name: name ?? p.label,
    description: p.description,
    personality: { ...p.personality },
    strength,
  }
}

export const PERSONALITY_IDS = Object.keys(PERSONALITIES) as PersonalityId[]

/**
 * 卓に座る3人の性格をランダムに選ぶ（席ごとに独立に選ぶので、守備型が3人になることもある）
 * @param rand 0以上1未満の乱数
 */
export function randomOpponents(rand: () => number = Math.random): [PersonalityId, PersonalityId, PersonalityId] {
  const pick = () => PERSONALITY_IDS[Math.floor(rand() * PERSONALITY_IDS.length)]
  return [pick(), pick(), pick()]
}

/**
 * 性格の並びから対戦相手3人を作る。同じ性格が複数いるときは名前に A・B・C をつけて見分ける
 */
export function makeOpponents(ids: PersonalityId[], strength: Strength): AiProfile[] {
  const total = new Map<PersonalityId, number>()
  for (const id of ids) total.set(id, (total.get(id) ?? 0) + 1)
  const used = new Map<PersonalityId, number>()
  return ids.map((id) => {
    const n = used.get(id) ?? 0
    used.set(id, n + 1)
    const label = PERSONALITIES[id].label
    return makeProfile(id, strength, total.get(id)! > 1 ? `${label}${'ABC'[n]}` : label)
  })
}

/** 既定の対戦相手3人（全員中級。強さは設定で変えられる。保存した対局に性格の記録がないときにも使う） */
export const DEFAULT_OPPONENT_IDS: PersonalityId[] = ['speed', 'defense', 'value']
export const DEFAULT_OPPONENTS: [AiProfile, AiProfile, AiProfile] = [
  makeProfile('speed', 2),
  makeProfile('defense', 2),
  makeProfile('value', 2),
]
