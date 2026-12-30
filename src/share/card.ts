/**
 * シェア用の画像（1200×675 の PNG）を端末の中で描く。どこにも送らない。
 *
 * チャレンジの画像には、その場面で自分の席から見えていた情報だけを載せる（最善の答えと、ほかの人の手牌は出さない）。
 */
import type { CalledMeld, RiverTile, Seat } from '../engine/game/types'
import type { PlayerView } from '../engine/game/view'
import { rankOf, suitOf, type PhysicalTile } from '../engine/rules/tile'
import { roundLabel, scoreGrade, SEAT_NAMES, seatWind, tileLabel } from '../ui/labels'
import { challengeQuestion, choiceName, lengthName, type ShareContent } from './content'

export const CARD_W = 1200
export const CARD_H = 675

const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", Meiryo, sans-serif'
const INK = '#20251f'
const MUTED = '#68736b'
const YELLOW = '#f5c842'
const BG = '#f5f6f3'
const LINE = '#e2e5df'
const TONES = { great: '#2e7d4f', good: '#4f7a28', fair: '#a35200', poor: '#c2412d' } as const
/** 牌画像（public/tiles/top/）の縦÷横 */
const TILE_RATIO = 163 / 120

type Ctx = CanvasRenderingContext2D
type Images = Map<string, HTMLImageElement>

const tileKey = (t: PhysicalTile) => `${suitOf(t.kind)}${t.red ? 0 : rankOf(t.kind)}`
const loose = (kind: number): PhysicalTile => ({ id: -1, kind, red: false })

async function loadTiles(tiles: PhysicalTile[]): Promise<Images> {
  const keys = [...new Set(tiles.map(tileKey))]
  const loaded = await Promise.all(
    keys.map(async (k) => {
      const img = new Image()
      img.src = `${import.meta.env.BASE_URL}tiles/top/${k}.png`
      await img.decode()
      return [k, img] as const
    }),
  )
  return new Map(loaded)
}

interface TextStyle {
  size: number
  color?: string
  bold?: boolean
  align?: CanvasTextAlign
  /** この幅に収まるまで文字を小さくする */
  max?: number
}

/** 文字を書き、書いた幅を返す。y は文字の縦の中央 */
function text(ctx: Ctx, s: string, x: number, y: number, { size, color = INK, bold, align = 'left', max }: TextStyle): number {
  const font = (px: number) => `${bold ? 700 : 400} ${px}px ${FONT}`
  ctx.font = font(size)
  const natural = ctx.measureText(s).width
  if (max && natural > max) ctx.font = font(Math.floor((size * max) / natural))
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
  return Math.min(natural, max ?? Infinity)
}

/** 牌を1枚描く。横向き（立直宣言牌・鳴いた牌）は下端をそろえる。描いた幅を返す */
function tile(ctx: Ctx, imgs: Images, t: PhysicalTile, x: number, y: number, w: number, o: { sideways?: boolean; faded?: boolean } = {}): number {
  const h = w * TILE_RATIO
  const img = imgs.get(tileKey(t))!
  ctx.save()
  if (o.faded) ctx.globalAlpha = 0.35
  if (o.sideways) {
    ctx.translate(x, y + h)
    ctx.rotate(-Math.PI / 2)
    ctx.drawImage(img, 0, 0, w, h)
  } else ctx.drawImage(img, x, y, w, h)
  ctx.restore()
  return o.sideways ? h : w
}

type Piece = { t: PhysicalTile; sideways?: boolean; faded?: boolean } | { gap: number }

/** 牌の並びを、最大の幅に収まる大きさで左から描く（gap は牌の幅を1とした長さ） */
function tileRow(ctx: Ctx, imgs: Images, pieces: Piece[], x: number, centerY: number, maxW: number, tileW: number): void {
  const units = pieces.reduce((n, p) => n + ('gap' in p ? p.gap : (p.sideways ? TILE_RATIO : 1) + 0.04), 0)
  const w = Math.min(tileW, maxW / Math.max(1, units))
  let cx = x
  for (const p of pieces) {
    if ('gap' in p) cx += p.gap * w
    else cx += tile(ctx, imgs, p.t, cx, centerY - (w * TILE_RATIO) / 2, w, p) + 0.04 * w
  }
}

const riverPieces = (river: RiverTile[]): Piece[] => river.map((r) => ({ t: r.tile, sideways: r.riichi, faded: r.calledBy !== null }))
const meldPieces = (melds: CalledMeld[], gap: number): Piece[] =>
  melds.flatMap((m): Piece[] => [{ gap }, ...m.tiles.map((t) => ({ t }))])

function frame(ctx: Ctx, title: string, right: string): void {
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.fillStyle = YELLOW
  ctx.fillRect(0, 0, CARD_W, 84)
  text(ctx, title, 40, 43, { size: 38, bold: true })
  text(ctx, right, CARD_W - 40, 43, { size: 34, bold: true, align: 'right' })
}

function footer(ctx: Ctx): void {
  text(ctx, '#DORASILL', CARD_W - 40, 612, { size: 32, bold: true, align: 'right' })
  text(ctx, 'dorasill.plotduck.com', CARD_W - 40, 648, { size: 20, color: MUTED, align: 'right' })
}

function drawChallenge(ctx: Ctx, imgs: Images, c: Extract<ShareContent, { kind: 'challenge' }>): void {
  const v: PlayerView = c.view
  const r = v.round
  const me = v.players[0]
  frame(ctx, 'DORASILLチャレンジ', challengeQuestion(c.decision))

  // 局の情報
  const y0 = 118
  let x = 40
  x += text(ctx, roundLabel(r.wind, r.dealer, r.honba), x, y0, { size: 28, bold: true }) + 28
  x += text(ctx, `${me.river.length + 1}巡目　残り${v.wallRemaining}枚　供託${r.kyoutaku}`, x, y0, { size: 24, color: MUTED }) + 28
  x += text(ctx, 'ドラ表示', x, y0, { size: 24, color: MUTED }) + 10
  for (const k of v.doraIndicators) x += tile(ctx, imgs, loose(k), x, y0 - 22, 32) + 3
  if (v.responseTo) {
    const s = `${SEAT_NAMES[v.responseTo.seat]}の「${tileLabel(v.responseTo.tile)}」に対して`
    text(ctx, s, CARD_W - 40, y0, { size: 26, bold: true, align: 'right', max: CARD_W - 40 - x - 24 })
  }

  // 4人の河と鳴き（上家・対面・下家・自分）
  ;([3, 2, 1, 0] as Seat[]).forEach((seat, i) => {
    const p = v.players[seat]
    const y = 152 + i * 74
    ctx.fillStyle = seat === 0 ? '#fdf3d2' : '#ffffff'
    ctx.fillRect(40, y, CARD_W - 80, 68)
    ctx.strokeStyle = LINE
    ctx.strokeRect(40, y, CARD_W - 80, 68)
    text(ctx, `${seatWind(seat, r.dealer)} ${seat === 0 ? '自分' : SEAT_NAMES[seat]}`, 54, y + 22, { size: 22, bold: true })
    text(ctx, p.points.toLocaleString(), 54, y + 48, { size: 20, color: MUTED })
    if (p.riichi) text(ctx, '立直', 204, y + 35, { size: 22, bold: true, color: TONES.poor, align: 'right' })
    // 自分の鳴きは手牌の横に出す
    tileRow(ctx, imgs, [...riverPieces(p.river), ...(seat === 0 ? [] : meldPieces(p.melds, 0.6))], 218, y + 34, CARD_W - 40 - 218 - 12, 42)
  })

  // 自分の手牌（ツモった牌は少し離す）と鳴き
  const sorted = v.hand.filter((t) => t.id !== v.drawn?.id).sort((a, b) => a.kind - b.kind || Number(b.red) - Number(a.red))
  const hand: Piece[] = sorted.map((t) => ({ t }))
  if (v.drawn) hand.push({ gap: 0.3 }, { t: v.drawn })
  hand.push(...meldPieces(me.melds, 0.5))
  tileRow(ctx, imgs, hand, 40, 516, CARD_W - 80, 76)

  // 自分の選択と点数
  const g = scoreGrade(c.score)
  const w = text(ctx, `${c.score}点`, 40, 628, { size: 56, bold: true, color: TONES[g.tone] })
  text(ctx, '私の選択', 40 + w + 24, 610, { size: 20, color: MUTED })
  text(ctx, choiceName(c), 40 + w + 24, 642, { size: 32, bold: true, max: 560 })
  footer(ctx)
}

function drawResult(ctx: Ctx, c: Extract<ShareContent, { kind: 'result' }>): void {
  const g = scoreGrade(c.average)
  frame(ctx, 'DORASILL', `${lengthName(c.length)}の結果`)
  text(ctx, '判断の平均', CARD_W / 2, 150, { size: 32, color: MUTED, align: 'center' })
  text(ctx, `${c.average.toFixed(1)}点`, CARD_W / 2, 260, { size: 150, bold: true, color: TONES[g.tone], align: 'center' })
  text(ctx, g.label, CARD_W / 2, 368, { size: 40, bold: true, color: TONES[g.tone], align: 'center' })
  const cells: [string, string][] = [
    ['順位', `${c.place}位`],
    ['持ち点', c.points.toLocaleString()],
    ['好判断', `${c.great} / ${c.decisions}回`],
    ...(c.rank ? [['段位', c.rank] as [string, string]] : []),
  ]
  const w = (CARD_W - 80) / cells.length
  cells.forEach(([name, value], i) => {
    const x = 40 + w * i
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x + 6, 424, w - 12, 124)
    text(ctx, name, x + w / 2, 456, { size: 24, color: MUTED, align: 'center' })
    text(ctx, value, x + w / 2, 508, { size: 44, bold: true, align: 'center', max: w - 36 })
  })
  text(ctx, '自分で考えて打ち、AIの答え合わせを受ける麻雀トレーニング', 40, 628, { size: 24, color: MUTED })
  footer(ctx)
}

function drawRank(ctx: Ctx, c: Extract<ShareContent, { kind: 'rank' }>): void {
  frame(ctx, 'DORASILL', c.promoted ? `${c.promoted}しました` : '今の段位')
  text(ctx, c.rank.name, CARD_W / 2, 280, { size: 230, bold: true, align: 'center' })
  text(ctx, `段位ポイント ${c.rank.points.toLocaleString()}pt`, CARD_W / 2, 452, { size: 40, bold: true, align: 'center' })
  // 次の段位までの進み具合
  const [x, y, w, h] = [240, 500, 720, 18]
  ctx.fillStyle = LINE
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = YELLOW
  ctx.fillRect(x, y, w * c.rank.progress, h)
  const next = c.rank.next
  text(ctx, next ? `${next.name}まで あと${next.remaining.toLocaleString()}pt` : '最高段位', CARD_W / 2, 546, { size: 26, color: MUTED, align: 'center' })
  text(ctx, 'よい判断で打ち切るほど、早く上がる', 40, 628, { size: 24, color: MUTED })
  footer(ctx)
}

/** シェア用の画像を作る */
export async function drawCard(c: ShareContent): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('この端末では画像を作れません')
  if (c.kind === 'challenge') {
    const v = c.view
    const tiles = [
      ...v.hand,
      ...v.doraIndicators.map(loose),
      ...v.players.flatMap((p) => [...p.river.map((r) => r.tile), ...p.melds.flatMap((m) => m.tiles)]),
    ]
    drawChallenge(ctx, await loadTiles(tiles), c)
  } else if (c.kind === 'result') drawResult(ctx, c)
  else drawRank(ctx, c)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を作れませんでした'))), 'image/png'),
  )
}
