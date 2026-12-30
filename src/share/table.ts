/**
 * シェア用の画像に、対局画面の卓と手牌を描く。
 *
 * 対局画面の卓は CSS の 3D（src/index.css の .board）。画面をそのまま撮る方法は iPhone の Safari で 3D が崩れるので、
 * 同じ配置・同じ傾きを計算して描く。長さの単位は CSS の cqw と同じ「卓の一辺の 1/100」で、値も CSS にそろえてある。
 *
 * 卓の上の座標は、左上が (0, 0)、右が x、手前が y、上が z。
 */
import type { Seat } from '../engine/game/types'
import type { PlayerView } from '../engine/game/view'
import { rankOf, suitOf, type PhysicalTile } from '../engine/rules/tile'
import { seatWind } from '../ui/labels'
import { meldRow } from '../ui/meldRow'

type Ctx = CanvasRenderingContext2D
type Point = readonly [x: number, y: number]
/** 上から見た（top）・立てた（stand）・寝かせた（flat）牌の画像。public/tiles/ のフォルダ名 */
type TileView = 'top' | 'stand' | 'flat'

export const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", Meiryo, sans-serif'
const INK = '#20251f'
const YELLOW = '#f5c842'
const IVORY = '#f6f1e3'
const RIM = '#2c322b'

/** 卓を手前に傾ける角度と、目までの距離（CSS の --tilt と perspective） */
const TILT = (46 * Math.PI) / 180
const EYE = 200
/** 目の位置の x（卓の中央の真上） */
const MID = 50
const CENTER_H = 2.4
const RIM_W = 2.6
const RIM_H = 1.8
/** 牌の幅：河 5、鳴き牌と相手の手牌 3.4。縦は 1.3554 倍、厚みは 0.73 倍 */
const RIVER_W = 5
const MINI_W = 3.4
const TOP_RATIO = 1.3554
const THICK = 0.73
const STAND_RATIO = 1.5307

/** 卓の上の点が、画像のどこに見えるか（卓の中央を原点、卓の一辺を 100 とした長さ） */
export function project(x: number, y: number, z: number): Point {
  const dx = x - 50
  const dy = y - 50
  const near = dy * Math.sin(TILT) + z * Math.cos(TILT)
  const s = EYE / (EYE - near)
  return [dx * s, (dy * Math.cos(TILT) - z * Math.sin(TILT)) * s]
}

/** 自分から見た席の位置（0＝手前・1＝右・2＝奥・3＝左）に合わせて、卓の中央を軸に点を回す */
export function turn(pos: number, x: number, y: number): Point {
  const dx = x - 50
  const dy = y - 50
  return ([[x, y], [50 + dy, 50 - dx], [50 - dx, 50 - dy], [50 - dy, 50 + dx]] as const)[pos]
}

// ------------------------------------------------------------------ 牌の画像

const tileKey = (t: PhysicalTile) => `${suitOf(t.kind)}${t.red ? 0 : rankOf(t.kind)}`

export type TileImages = (view: TileView, t: PhysicalTile) => HTMLImageElement

/** この場面を描くのに要る牌の画像を読み込む */
export async function loadTiles(v: PlayerView): Promise<TileImages> {
  const melds = v.players.flatMap((p) => p.melds.flatMap((m) => m.tiles))
  const dora = v.doraIndicators.map((kind) => ({ id: -1, kind, red: false }))
  const paths = new Set([
    ...[...v.players.flatMap((p) => p.river.map((r) => r.tile)), ...melds].map((t) => `top/${tileKey(t)}`),
    ...v.hand.map((t) => `stand/${tileKey(t)}`),
    ...[...v.players[v.seat].melds.flatMap((m) => m.tiles), ...dora].map((t) => `flat/${tileKey(t)}`),
  ])
  const images = new Map(
    await Promise.all(
      [...paths].map(async (path) => {
        const img = new Image()
        img.src = `${import.meta.env.BASE_URL}tiles/${path}.png`
        await img.decode()
        return [path, img] as const
      }),
    ),
  )
  return (view, t) => images.get(`${view}/${tileKey(t)}`)!
}

// ------------------------------------------------------------------ 立体を描く道具

function fill(ctx: Ctx, points: Point[], color: string): void {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

/** 置いてある箱。x0〜x1・y0〜y1 は卓の上の範囲、z0〜z1 は高さ */
interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
}

const rect = (b: Box, z: number): Point[] => [
  project(b.x0, b.y0, z),
  project(b.x1, b.y0, z),
  project(b.x1, b.y1, z),
  project(b.x0, b.y1, z),
]

/** 箱の、手前から見える面だけを塗る（手前の面と、卓の中央を向いた横の面と、上の面） */
function drawBox(ctx: Ctx, b: Box, color: string, top = true): void {
  const side = (x0: number, y0: number, x1: number, y1: number, shade: number) => {
    const face = [project(x0, y0, b.z0), project(x1, y1, b.z0), project(x1, y1, b.z1), project(x0, y0, b.z1)]
    fill(ctx, face, color)
    fill(ctx, face, `rgb(32 37 31 / ${shade})`)
  }
  if (b.x1 < MID) side(b.x1, b.y0, b.x1, b.y1, 0.16)
  if (b.x0 > MID) side(b.x0, b.y0, b.x0, b.y1, 0.1)
  side(b.x0, b.y1, b.x1, b.y1, 0.04)
  if (top) fill(ctx, rect(b, b.z1), color)
}

/**
 * 卓に平行な面（高さ z）の上に、席 pos の向きで絵や字を描く。draw の中では (x, y) が原点で、長さは 1/10 単位。
 * 1枚の牌や1行の文字ほどの大きさなら、遠近のゆがみは無視できるので、平行四辺形で近似する
 */
function onPlane(ctx: Ctx, pos: number, x: number, y: number, z: number, draw: () => void): void {
  const at = (px: number, py: number) => project(...turn(pos, px, py), z)
  const [l, r, t, b, c] = [at(x - 2, y), at(x + 2, y), at(x, y - 2), at(x, y + 2), at(x, y)]
  ctx.save()
  ctx.transform((r[0] - l[0]) / 40, (r[1] - l[1]) / 40, (b[0] - t[0]) / 40, (b[1] - t[1]) / 40, c[0], c[1])
  draw()
  ctx.restore()
}

// ------------------------------------------------------------------ 卓

/** 奥から手前へ描くための、部品と順番 */
interface Part {
  y: number
  /** 卓の中央からの横のずれ */
  off: number
  draw: () => void
}

interface TileSpot {
  tile: PhysicalTile | null
  /** 牌の中心（自分の席から見た向きでの位置） */
  x: number
  y: number
  w: number
  sideways?: boolean
  /** 立てた牌（相手の手牌） */
  standing?: boolean
  /** 鳴かれた牌 */
  ghost?: boolean
  /** 最後の捨て牌 */
  mark?: boolean
}

function tileParts(ctx: Ctx, imgs: TileImages, pos: number, s: TileSpot): Part[] {
  const depth = s.standing ? s.w * THICK : s.w * TOP_RATIO
  const height = s.standing ? (s.w * 90) / 66 : s.w * THICK
  const [hw, hd] = s.sideways ? [depth / 2, s.w / 2] : [s.w / 2, depth / 2]
  /** 牌の奥行きの一部（from〜to、0＝奥・1＝持ち主の側）と高さから箱を作る */
  const box = (from: number, to: number, z0: number, z1: number): Box => {
    const a = turn(pos, s.x - hw, s.y - hd + 2 * hd * from)
    const b = turn(pos, s.x + hw, s.y - hd + 2 * hd * to)
    return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]), z0, z1 }
  }
  const part = (b: Box, draw: () => void): Part => ({
    y: (b.y0 + b.y1) / 2,
    off: Math.abs((b.x0 + b.x1) / 2 - MID),
    draw: () => {
      ctx.save()
      if (s.ghost) ctx.globalAlpha = 0.32
      draw()
      ctx.restore()
    },
  })
  if (s.standing) {
    const back = box(0, 0.37, 0, height)
    const front = box(0.37, 1, 0, height)
    return [part(back, () => drawBox(ctx, back, YELLOW)), part(front, () => drawBox(ctx, front, IVORY))]
  }
  // 寝かせた牌：下が黄色い背、上が白い表。伏せた牌はその逆
  const split = height * (s.tile ? 0.37 : 0.63)
  const lower = box(0, 1, 0, split)
  const upper = box(0, 1, split, height)
  return [
    part(upper, () => {
      drawBox(ctx, lower, s.tile ? YELLOW : IVORY, false)
      drawBox(ctx, upper, s.tile ? IVORY : YELLOW)
      if (s.tile) {
        const img = imgs('top', s.tile)
        onPlane(ctx, pos, s.x, s.y, height, () => {
          if (s.sideways) ctx.rotate(Math.PI / 2)
          const [w, h] = [s.w * 10, depth * 10]
          ctx.drawImage(img, -w / 2, -h / 2, w, h)
          if (!s.mark) return
          ctx.lineWidth = 6
          ctx.strokeStyle = YELLOW
          ctx.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4)
        })
      }
    }),
  ]
}

/** 河の牌の置き場所（1段6枚。立直宣言牌は横向き） */
function riverSpots(v: PlayerView, seat: Seat): TileSpot[] {
  const depth = RIVER_W * TOP_RATIO
  const river = v.players[seat].river
  let x = 0
  return river.map((r, i) => {
    if (i % 6 === 0) x = 50 - (6 * RIVER_W + 3) / 2
    const w = r.riichi ? depth : RIVER_W
    const spot: TileSpot = {
      tile: r.tile,
      x: x + w / 2,
      y: 66.8 + depth / 2 + Math.floor(i / 6) * (depth + 0.2),
      w: RIVER_W,
      sideways: r.riichi,
      ghost: r.calledBy !== null,
      mark: v.lastDiscard?.seat === seat && i === river.length - 1,
    }
    x += w + 0.2
    return spot
  })
}

/** 相手の手牌（伏せて立てた牌）と鳴き牌の置き場所。右端を辺の 72% の位置にそろえる */
function edgeSpots(v: PlayerView, seat: Seat): TileSpot[] {
  const p = v.players[seat]
  const depth = MINI_W * TOP_RATIO
  const spots: TileSpot[] = []
  let x = 0
  for (let i = 0; i < p.handCount; i++) {
    spots.push({ tile: null, standing: true, x: x + MINI_W / 2, y: 96.5 - (MINI_W * THICK) / 2, w: MINI_W })
    x += MINI_W + 0.15
  }
  p.melds.forEach((m, i) => {
    x += i ? 0.8 : 1.4
    for (const { tile, sideways } of meldRow(m, seat)) {
      const w = sideways ? depth : MINI_W
      spots.push({ tile, sideways, x: x + w / 2, y: 96.5 - depth / 2, w: MINI_W })
      x += w + 0.2
    }
  })
  return spots.map((s) => ({ ...s, x: s.x + 72 - x }))
}

/** 文字を (x, y) を中心に書く */
function label(ctx: Ctx, s: string, x: number, y: number, size: number, color = INK): void {
  ctx.font = `700 ${size}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(s, x, y)
}

function drawCenter(ctx: Ctx, v: PlayerView, points: readonly number[], active: boolean): void {
  const r = v.round
  const panel: Box = { x0: 37, x1: 63, y0: 37, y1: 63, z0: 0, z1: CENTER_H }
  drawBox(ctx, panel, '#d9dcd5', false)
  fill(ctx, rect(panel, CENTER_H), '#ffffff')
  onPlane(ctx, 0, 50, 50, CENTER_H, () => {
    label(ctx, `${['東', '南', '西', '北'][r.wind - 27]}${r.dealer + 1}局`, 0, -26, 36)
    label(ctx, `残 ${v.wallRemaining}`, 0, 10, 26, '#68736b')
    label(ctx, `${r.honba}本場 供託${r.kyoutaku}`, 0, 38, 17, '#68736b')
  })
  v.players.forEach((p) => {
    const pos = (p.seat - v.seat + 4) % 4
    onPlane(ctx, pos, 50, 60.2, CENTER_H, () => {
      const dealer = p.seat === r.dealer
      ctx.beginPath()
      ctx.arc(-62, 0, 17, 0, Math.PI * 2)
      ctx.fillStyle = dealer ? '#c2412d' : '#eceee9'
      ctx.fill()
      label(ctx, seatWind(p.seat, r.dealer), -62, 1, 22, dealer ? '#ffffff' : INK)
      label(ctx, points[p.seat].toLocaleString(), 14, 0, 29)
      if (!active || pos !== 0) return
      ctx.fillStyle = YELLOW
      ctx.fillRect(-84, 20, 168, 6)
    })
  })
}

/** 立直棒（中央パネルの縁に添える） */
function drawStick(ctx: Ctx, pos: number): void {
  onPlane(ctx, pos, 50, 64.2, CENTER_H, () => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-65, -7.5, 130, 15)
    ctx.strokeStyle = '#cfd3cb'
    ctx.lineWidth = 1.5
    ctx.strokeRect(-65, -7.5, 130, 15)
    ctx.beginPath()
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
    ctx.fillStyle = '#c2412d'
    ctx.fill()
  })
}

/**
 * 卓を描く。(cx, cy) に卓の中央が来て、卓の一辺の 1/100 が unit px になる。
 * 描くのは自分の席から見えるものだけ（相手の手牌は伏せたまま）
 */
export function drawTable(
  ctx: Ctx,
  imgs: TileImages,
  v: PlayerView,
  { cx, cy, unit, points, active }: { cx: number; cy: number; unit: number; points: readonly number[]; active: boolean },
): void {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(unit, unit)

  // 卓の厚み・フェルト・奥と左右の縁
  drawBox(ctx, { x0: 0, x1: 100, y0: 0, y1: 100, z0: -3.5, z1: 0 }, RIM)
  fill(ctx, rect({ x0: 0, x1: 100, y0: 0, y1: 100, z0: 0, z1: 0 }, 0), '#dfe1db')
  for (const [x0, x1, y0, y1] of [[0, 100, 0, RIM_W], [0, RIM_W, 0, 100], [100 - RIM_W, 100, 0, 100]]) {
    drawBox(ctx, { x0, x1, y0, y1, z0: 0, z1: RIM_H }, '#3a4139')
  }

  const parts: Part[] = [{ y: 50, off: 0, draw: () => drawCenter(ctx, v, points, active) }]
  for (const p of v.players) {
    const pos = (p.seat - v.seat + 4) % 4
    const spots = [...riverSpots(v, p.seat), ...(pos === 0 ? [] : edgeSpots(v, p.seat))]
    parts.push(...spots.flatMap((s) => tileParts(ctx, imgs, pos, s)))
    if (p.riichi) {
      const [x, y] = turn(pos, 50, 64.2)
      parts.push({ y: Math.max(y, 50.1), off: Math.abs(x - MID), draw: () => drawStick(ctx, pos) })
    }
  }
  // 奥から手前へ、同じ列では外側から内側へ描くと、手前の牌が奥の牌を正しく隠す
  parts.sort((a, b) => (Math.abs(a.y - b.y) > 0.01 ? a.y - b.y : b.off - a.off))
  for (const p of parts) p.draw()

  drawBox(ctx, { x0: 0, x1: 100, y0: 100 - RIM_W, y1: 100, z0: 0, z1: RIM_H }, RIM)
  ctx.restore()
}

// ------------------------------------------------------------------ 手牌

/** 自分の手牌と鳴き牌を、下端 bottom・中央 cx にそろえ、幅 maxW に収めて描く。chosenId の牌は持ち上げて枠を付ける */
export function drawHand(
  ctx: Ctx,
  imgs: TileImages,
  v: PlayerView,
  { cx, bottom, maxW, chosenId }: { cx: number; bottom: number; maxW: number; chosenId: number },
): void {
  const drawnId = v.drawn?.id
  const hand = v.hand.filter((t) => t.id !== drawnId).sort((a, b) => a.kind - b.kind || Number(b.red) - Number(a.red))
  const MELD = 0.72
  const pieces: { tile: PhysicalTile | null; x: number; size: number; sideways: boolean; meld: boolean }[] = []
  let x = 0
  for (const tile of hand) {
    pieces.push({ tile, x, size: 1, sideways: false, meld: false })
    x += 1.04
  }
  if (v.drawn) {
    pieces.push({ tile: v.drawn, x: x + 0.3, size: 1, sideways: false, meld: false })
    x += 1.34
  }
  for (const m of v.players[v.seat].melds) {
    x += 0.25
    for (const { tile, sideways } of meldRow(m, v.seat)) {
      pieces.push({ tile, x, size: MELD, sideways, meld: true })
      x += (sideways ? STAND_RATIO : 1) * MELD + 0.03
    }
  }
  const w = Math.min(58, maxW / x)
  const left = cx - (x * w) / 2
  for (const p of pieces) {
    const [tw, th] = [p.size * w, p.size * w * STAND_RATIO]
    const px = left + p.x * w
    const chosen = !p.meld && p.tile?.id === chosenId
    const top = bottom - th - (chosen ? th * 0.16 : 0)
    if (!p.tile) {
      // 伏せた牌。角の丸みは、丸い線で縁取って付ける
      ctx.fillStyle = ctx.strokeStyle = YELLOW
      ctx.lineJoin = 'round'
      ctx.lineWidth = 6
      ctx.fillRect(px + 4, top + 4, tw - 8, th - 8)
      ctx.strokeRect(px + 4, top + 4, tw - 8, th - 8)
    } else if (p.sideways) {
      ctx.save()
      ctx.translate(px, bottom)
      ctx.rotate(-Math.PI / 2)
      ctx.drawImage(imgs('flat', p.tile), 0, 0, tw, th)
      ctx.restore()
    } else ctx.drawImage(imgs(p.meld ? 'flat' : 'stand', p.tile), px, top, tw, th)
    if (chosen) {
      ctx.strokeStyle = INK
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3.5
      ctx.strokeRect(px, top, tw, th)
    }
  }
}
