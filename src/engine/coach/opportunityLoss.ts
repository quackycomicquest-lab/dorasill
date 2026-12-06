/**
 * 機会損失の累計
 *
 * 判断ごとの「最善の選択との差」（判断損失＝最善の期待値 − あなたの期待値。0 未満にはならない）だけを足していく。
 * 局の点数の増減（和了・放銃）は入れない。最善を選び続ければ 0 のまま。
 * 値は保存しない。保存してある判断ごとの評価から、毎回計算し直す。
 */

export interface OpportunityLoss {
  /** 最後の判断の局での累計（点） */
  round: number
  /** 対局の最初から最後の判断までの累計（点） */
  game: number
}

/**
 * decisions は対局の判断を古い順に並べたもの。評価できなかった判断（loss が null）は 0 として数える。
 * 判断が1つもなければ両方 0。
 */
export function opportunityLoss(decisions: { roundIndex: number; loss: number | null }[]): OpportunityLoss {
  const last = decisions[decisions.length - 1]
  let round = 0
  let game = 0
  for (const d of decisions) {
    const loss = d.loss ?? 0
    game += loss
    if (d.roundIndex === last.roundIndex) round += loss
  }
  return { round, game }
}
