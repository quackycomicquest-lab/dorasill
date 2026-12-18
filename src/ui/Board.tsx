/**
 * 麻雀卓（雀魂の画面構成を参考にしたレイアウト）
 *
 * - 中央の局情報パネル：各辺にその席の風と点数を、その席の向きで表示。手番の席の辺が光る
 * - 各席の河・立直棒・他家の手牌・副露は「卓と同じ大きさのレイヤー」を席の向きに回転させて置く
 * - 卓の四隅にプレイヤー表示（自分は左下、下家は右下、対面は右上、上家は左上）
 * 自分（席0）が下、下家（席1）が右、対面（席2）が上、上家（席3）が左。
 *
 * 卓は CSS の 3D で手前に傾けて描く（遠近法）。卓の上の牌・卓の縁・中央パネルは、上面と側面を組み立てた箱。
 * 箱の側面は <Sides /> で4枚置き、向きと色は CSS（.solid__side・.board__side など）で決める。
 */
import type { CalledMeld, RiverTile, Seat } from '../engine/game/types'
import type { PhysicalTile } from '../engine/rules/tile'
import type { PlayerView } from '../engine/game/view'
import { Tile, type TileSize, type TileSolid } from './Tile'
import { seatWind } from './labels'
import type { PlayerInfo } from './useGame'

interface Props {
  view: PlayerView
  players: PlayerInfo[]
  /** 手番の席 */
  activeSeat: Seat | null
  /** 振り返り用：他家の手牌を表向きで見せる（席順。ツモった牌は右端に少し離して置く） */
  openHands?: { hands: PhysicalTile[][]; drawn: { seat: Seat; tileId: number } | null }
}

const RIICHI_STICK = `${import.meta.env.BASE_URL}tiles/riichi-stick.png`

export function Board({ view, players, activeSeat, openHands }: Props) {
  const r = view.round
  return (
    <div className="board" aria-label="麻雀卓">
      <div className="board__felt" aria-hidden />
      {/* 卓の厚み（下へ垂れる4つの側面）と、フェルトを囲む縁 */}
      <Sides className="board__side" />
      {(['n', 'e', 's', 'w'] as const).map((d) => (
        <div key={d} className={`board__rim board__rim--${d}`} aria-hidden>
          <span className="board__rim-top" />
          <Sides className="board__rim-side" />
        </div>
      ))}
      {view.players.map((p) => {
        const pos = (p.seat - view.seat + 4) % 4
        const wind = seatWind(p.seat, r.dealer)
        return (
          <div key={p.seat} className={`board__layer board__layer--${pos}`}>
            {/* 中央パネルのこの席の辺：風と点数 */}
            <div className={`center-side ${activeSeat === p.seat ? 'is-active' : ''}`}>
              <span className={`center-side__wind ${p.seat === r.dealer ? 'is-dealer' : ''}`}>{wind}</span>
              <span className="center-side__points">{p.points.toLocaleString()}</span>
            </div>
            {p.riichi && <img className="riichi-stick" src={RIICHI_STICK} alt="立直棒" />}
            <River river={p.river} last={view.lastDiscard?.seat === p.seat} />
            {pos !== 0 && (
              <div className="board__edge">
                {openHands ? (
                  <OpenHand hand={openHands.hands[p.seat]} drawnId={openHands.drawn?.seat === p.seat ? openHands.drawn.tileId : null} />
                ) : (
                  <div className="opp-hand" aria-label={`${players[p.seat].name}の手牌 ${p.handCount}枚`}>
                    {Array.from({ length: p.handCount }, (_, i) => (
                      <Tile key={i} tile={null} size="mini" solid="standing" />
                    ))}
                  </div>
                )}
                <Melds melds={p.melds} owner={p.seat} size="mini" solid="lying" />
              </div>
            )}
          </div>
        )
      })}

      <div className="board__center">
        <Sides className="board__center-side" />
        <div className="board__center-top">
          <div className="center__round">
            {['東', '南', '西', '北'][r.wind - 27]}
            {r.dealer + 1}局
          </div>
          <div className="center__wall" aria-label={`山の残り ${view.wallRemaining}枚`}>
            残 <b>{view.wallRemaining}</b>
          </div>
          <div className="center__sticks">
            <span title="本場">◆{r.honba}</span>
            <span title="供託">┃{r.kyoutaku}</span>
          </div>
        </div>
      </div>

      {view.players.map((p) => {
        const pos = (p.seat - view.seat + 4) % 4
        const info = players[p.seat]
        return (
          <div
            key={p.seat}
            className={`player-plate player-plate--${pos} ${activeSeat === p.seat ? 'is-active' : ''} ${p.riichi ? 'is-riichi' : ''}`}
          >
            <span className={`avatar avatar--${p.seat}`} aria-hidden>
              {info.name.slice(0, 1)}
            </span>
            <span className="player-plate__text">
              <span className="player-plate__name">{info.name}</span>
              {p.riichi && <span className="player-plate__riichi">立直</span>}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function River({ river, last }: { river: RiverTile[]; last: boolean }) {
  return (
    <div className="river">
      {river.map((rt, i) => (
        <Tile
          key={rt.tile.id}
          tile={rt.tile}
          size="river"
          solid="lying"
          sideways={rt.riichi}
          ghost={rt.calledBy !== null}
          highlight={last && i === river.length - 1}
        />
      ))}
    </div>
  )
}

/** 表向きにした他家の手牌（理牌して、ツモった牌は右端） */
function OpenHand({ hand, drawnId }: { hand: PhysicalTile[]; drawnId: number | null }) {
  const rest = hand.filter((t) => t.id !== drawnId).sort((a, b) => a.kind - b.kind || Number(b.red) - Number(a.red))
  const drawn = hand.find((t) => t.id === drawnId)
  return (
    <div className="opp-hand is-open">
      {rest.map((t) => (
        <Tile key={t.id} tile={t} size="mini" solid="lying" />
      ))}
      {drawn && (
        <span className="opp-hand__drawn">
          <Tile tile={drawn} size="mini" solid="lying" />
        </span>
      )}
    </div>
  )
}

/** 箱の4つの側面（北・東・南・西） */
function Sides({ className }: { className: string }) {
  return (
    <>
      {(['n', 'e', 's', 'w'] as const).map((d) => (
        <span key={d} className={`${className} ${className}--${d}`} aria-hidden />
      ))}
    </>
  )
}

export function Melds({ melds, owner, size, solid }: { melds: CalledMeld[]; owner: Seat; size: TileSize; solid?: TileSolid }) {
  return (
    <div className="melds">
      {melds.map((m, i) => {
        const tiles = [...m.tiles]
        if (m.type === 'ankan') {
          return (
            <div key={i} className="meld" aria-label="暗槓">
              <Tile tile={null} size={size} solid={solid} />
              <Tile tile={tiles[1]} size={size} solid={solid} />
              <Tile tile={tiles[2]} size={size} solid={solid} />
              <Tile tile={null} size={size} solid={solid} />
            </div>
          )
        }
        // 鳴いた牌を、鳴いた相手の方向に横向きで置く（上家=左、対面=中央、下家=右）
        const called = m.calledTile!
        const rest = tiles.filter((t) => t.id !== called.id)
        const rel = m.from === null ? 0 : (m.from - owner + 4) % 4
        const at = rel === 3 ? 0 : rel === 2 ? 1 : rest.length
        const ordered = [...rest]
        ordered.splice(at, 0, called)
        return (
          <div key={i} className="meld" aria-label={m.type}>
            {ordered.map((t) => (
              <Tile key={t.id} tile={t} size={size} solid={solid} sideways={t.id === called.id} />
            ))}
          </div>
        )
      })}
    </div>
  )
}
