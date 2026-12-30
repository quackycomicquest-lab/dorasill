import type { CalledMeld, Seat } from '../engine/game/types'
import type { PhysicalTile } from '../engine/rules/tile'

/**
 * 鳴き牌を置く順番（左から）。null は伏せた牌。
 * 鳴いた牌は、鳴いた相手の方向に横向きで置く（上家=左、対面=中央、下家=右）。暗槓は両端を伏せる
 */
export function meldRow(m: CalledMeld, owner: Seat): { tile: PhysicalTile | null; sideways: boolean }[] {
  if (m.type === 'ankan') return [null, m.tiles[1], m.tiles[2], null].map((tile) => ({ tile, sideways: false }))
  const called = m.calledTile!
  const rest = m.tiles.filter((t) => t.id !== called.id)
  const rel = m.from === null ? 0 : (m.from - owner + 4) % 4
  const at = rel === 3 ? 0 : rel === 2 ? 1 : rest.length
  const ordered = [...rest]
  ordered.splice(at, 0, called)
  return ordered.map((tile) => ({ tile, sideways: tile.id === called.id }))
}
