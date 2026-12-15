/**
 * 牌の表示（仕様 §8-1：白い牌・高い視認性）
 *
 * 表向きの牌は public/tiles/ の画像（m1〜m9・p1〜p9・s1〜s9・z1〜z7、赤5は m0・p0・s0）。
 * 画像は Blender で作った立体の牌を自分の席から斜めに見たもの（tools/tiles/）。
 * 手牌は立てた牌（stand/：上面が見える）、それ以外は卓に寝かせた牌（flat/：手前の側面が見える）。
 * 3D の卓の上に置く牌（solid）は、真上から見た画像（top/）を上面にし、4つの側面を CSS で組み立てた箱にする。
 * z1〜z7 はアプリの字牌の並び（東南西北白發中）。裏向きの牌は CSS で描く。
 */
import { kindName, rankOf, suitOf, type PhysicalTile } from '../engine/rules/tile'

export type TileSize = 'hand' | 'river' | 'meld' | 'mini'
/** 3D の卓の上に箱として置く：寝かせる（河・鳴き牌）／立てる（相手の手牌） */
export type TileSolid = 'lying' | 'standing'

/** 牌画像のパス（公開先のサブパスにも対応） */
function tileImageUrl(tile: PhysicalTile, size: TileSize, solid?: TileSolid): string {
  const suit = suitOf(tile.kind)
  const rank = tile.red ? 0 : rankOf(tile.kind)
  const view = solid ? 'top' : size === 'hand' ? 'stand' : 'flat'
  return `${import.meta.env.BASE_URL}tiles/${view}/${suit}${rank}.png`
}

interface Props {
  tile: PhysicalTile | null // null は裏向き
  size?: TileSize
  selected?: boolean
  disabled?: boolean
  highlight?: boolean
  /** 横向き（鳴いた牌・立直宣言牌） */
  sideways?: boolean
  /** 鳴かれて河から消えた牌 */
  ghost?: boolean
  /** 3D の卓の上に箱として置く */
  solid?: TileSolid
  onClick?: () => void
  onPointerEnter?: () => void
}

export function Tile({ tile, size = 'hand', selected, disabled, highlight, sideways, ghost, solid, onClick, onPointerEnter }: Props) {
  const cls = [
    'tile',
    `tile--${size}`,
    solid ? `solid solid--${solid}` : '',
    tile ? 'tile--face' : 'tile--back',
    selected ? 'is-selected' : '',
    disabled ? 'is-disabled' : '',
    highlight ? 'is-highlight' : '',
    sideways ? 'is-sideways' : '',
    ghost ? 'is-ghost' : '',
    onClick && !disabled ? 'is-clickable' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const label = tile ? (tile.red ? '赤' : '') + kindName(tile.kind) : '裏向きの牌'
  const img = tile ? (
    <img className={`tile__img ${solid ? 'solid__top' : ''}`} src={tileImageUrl(tile, size, solid)} alt="" draggable={false} />
  ) : null
  // 箱にするときは、上面（表向きなら牌の画像、裏向きなら黄色い面）と4つの側面を置く
  const content = solid ? (
    <>
      {img ?? <span className="solid__top" />}
      <span className="solid__side solid__side--n" />
      <span className="solid__side solid__side--e" />
      <span className="solid__side solid__side--s" />
      <span className="solid__side solid__side--w" />
    </>
  ) : (
    img
  )
  if (onClick) {
    return (
      <button
        type="button"
        className={cls}
        aria-label={label}
        aria-pressed={selected}
        disabled={disabled}
        onClick={onClick}
        onPointerEnter={onPointerEnter}
      >
        {content}
      </button>
    )
  }
  return (
    <span className={cls} role="img" aria-label={label}>
      {content}
    </span>
  )
}
