/**
 * 見るだけの自分の手牌（振り返りと、復習問題の答え合わせで使う）。
 * 選んだ牌は黄色の枠、最善の牌は枠線で示す
 */
import type { Action } from '../engine/game/types'
import type { PlayerView } from '../engine/game/view'
import type { Evaluation } from '../engine/evaluator/types'
import type { PhysicalTile } from '../engine/rules/tile'
import { Melds } from './Board'
import { Tile } from './Tile'

export function MyHand({
  hand,
  drawnId,
  melds,
  action,
  evaluation,
}: {
  hand: PhysicalTile[]
  drawnId: number | null
  melds: PlayerView['players'][number]['melds']
  /** 印を付ける判断（なければ印なし） */
  action: Action | null
  evaluation: Evaluation | null
}) {
  const rest = hand.filter((t) => t.id !== drawnId).sort((a, b) => a.kind - b.kind || Number(b.red) - Number(a.red))
  const drawn = hand.find((t) => t.id === drawnId)
  const ordered = drawn ? [...rest, drawn] : rest
  const chosenId = action?.type === 'discard' ? action.tileId : -1
  const bestKind = action?.type === 'discard' ? evaluation?.best?.kind : undefined
  return (
    <div className="hand-row">
      <div className="hand" aria-label="自分の手牌">
        {ordered.map((t) => (
          <span key={t.id} className={drawn && t.id === drawn.id ? 'hand__drawn' : undefined}>
            <Tile tile={t} size="hand" selected={t.id === chosenId} highlight={t.kind === bestKind && t.id !== chosenId} />
          </span>
        ))}
      </div>
      {melds.length > 0 && (
        <div className="my-melds">
          <Melds melds={melds} owner={0} size="meld" />
        </div>
      )}
    </div>
  )
}
