/** 段位と、次の段位までの進み具合 */
import { useState } from 'react'
import { rankOfPoints, type Career } from '../engine/coach/rank'
import { ShareDialog } from './ShareDialog'
import type { ShareContent } from '../share/content'

/** タイトル：今の段位。押すとシェアできる */
export function RankCard({ career }: { career: Career }) {
  const rank = rankOfPoints(career.points)
  const [share, setShare] = useState<ShareContent | null>(null)
  return (
    <>
      <button type="button" className="rank-card" onClick={() => setShare({ kind: 'rank', rank, promoted: null, games: career.reachedIn })}>
        <b className="rank-card__name">{rank.name}</b>
        <span className="rank-card__body">
          <span className="rank-card__next">
            {rank.next ? (
              <>
                {rank.next.name}まで あと<b>{rank.next.remaining.toLocaleString()}</b>pt
              </>
            ) : (
              <>最高段位・合計{rank.points.toLocaleString()}pt</>
            )}
          </span>
          <span className="rank-card__bar">
            <span style={{ width: `${rank.progress * 100}%` }} />
          </span>
        </span>
        <span className="rank-card__share">シェア</span>
      </button>
      {share && <ShareDialog content={share} onClose={() => setShare(null)} />}
    </>
  )
}
