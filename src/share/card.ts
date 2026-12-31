/**
 * シェア用の画像（1200×630。X の大きな画像のカードと同じ比率）を端末の中で描く。預けるのは upload.ts。
 *
 * 結果とチャレンジは「右に対局画面、左に点数」。卓と手牌は table.ts が描く。
 * 載せるのは、自分の席から見えていた情報だけ（最善の答えと、ほかの人の手牌は出さない）。
 */
import { scoreGrade, roundLabel, SEAT_NAMES, tileLabel } from '../ui/labels'
import { challengeQuestion, choiceName, lengthName, type ShareContent } from './content'
import { drawHand, drawTable, FONT, loadTiles, type TileImages } from './table'
import { toUpload, UPLOAD_H, UPLOAD_W } from './upload'

const CARD_W = UPLOAD_W
const CARD_H = UPLOAD_H
/** 拡大されても牌が読めるよう、縦横2倍の細かさで描く */
const DENSITY = 2

const INK = '#20251f'
const MUTED = '#68736b'
const YELLOW = '#f5c842'
const BG = '#f5f6f3'
const LINE = '#e2e5df'
const TONES = { great: '#2e7d4f', good: '#4f7a28', fair: '#a35200', poor: '#c2412d' } as const
const SITE = 'dorasill.plotduck.com'
/** 左の点数の欄：左端と幅 */
const LEFT = 36
const LEFT_W = 290

type Ctx = CanvasRenderingContext2D
type Challenge = Extract<ShareContent, { kind: 'challenge' }>
type Result = Extract<ShareContent, { kind: 'result' }>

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

function frame(ctx: Ctx, title: string, right: string): void {
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.fillStyle = YELLOW
  ctx.fillRect(0, 0, CARD_W, 72)
  text(ctx, title, LEFT, 37, { size: 36, bold: true })
  text(ctx, right, CARD_W - 36, 37, { size: 34, bold: true, align: 'right' })
}

/** 右側に、対局画面（卓と自分の手牌）を描く */
function screen(ctx: Ctx, imgs: TileImages, c: Challenge | Result): void {
  const cx = 772
  const challenge = c.kind === 'challenge'
  drawTable(ctx, imgs, c.view, {
    cx,
    // 手前の縁は、対局画面と同じように手牌の後ろに隠す
    cy: 283,
    unit: 6.5,
    points: challenge ? c.view.players.map((p) => p.points) : c.points,
    active: challenge,
  })
  const chosenId = challenge && c.action.type === 'discard' ? c.action.tileId : -1
  drawHand(ctx, imgs, c.view, { cx, bottom: CARD_H - 8, maxW: 832, chosenId })
}

/** 左の欄の下端：タグとアドレス */
function sideFooter(ctx: Ctx): void {
  text(ctx, '#DORASILL', LEFT, 574, { size: 30, bold: true })
  text(ctx, SITE, LEFT, 605, { size: 19, color: MUTED })
}

function drawChallenge(ctx: Ctx, imgs: TileImages, c: Challenge): void {
  const v = c.view
  const r = v.round
  frame(ctx, 'DORASILLチャレンジ', challengeQuestion(c.decision))
  screen(ctx, imgs, c)

  const g = scoreGrade(c.score)
  const w = text(ctx, `${c.score}`, LEFT, 152, { size: 116, bold: true, color: TONES[g.tone] })
  text(ctx, '点', LEFT + w + 8, 178, { size: 44, bold: true, color: TONES[g.tone] })
  text(ctx, g.label, LEFT, 234, { size: 28, bold: true, color: TONES[g.tone] })

  text(ctx, '私の選択', LEFT, 286, { size: 20, color: MUTED })
  text(ctx, choiceName(c), LEFT, 320, { size: 36, bold: true, max: LEFT_W })
  if (v.responseTo) {
    const s = `${SEAT_NAMES[v.responseTo.seat]}の「${tileLabel(v.responseTo.tile)}」に対して`
    text(ctx, s, LEFT, 356, { size: 21, max: LEFT_W })
  }

  ctx.fillStyle = LINE
  ctx.fillRect(LEFT, 382, LEFT_W, 2)
  text(ctx, roundLabel(r.wind, r.dealer, r.honba), LEFT, 411, { size: 25, bold: true })
  text(ctx, `${v.players[v.seat].river.length + 1}巡目`, LEFT + LEFT_W, 411, { size: 23, color: MUTED, align: 'right' })
  let x = LEFT + text(ctx, 'ドラ表示', LEFT, 466, { size: 21, color: MUTED }) + 12
  for (const kind of v.doraIndicators) {
    ctx.drawImage(imgs('flat', { id: -1, kind, red: false }), x, 436, 38, 58)
    x += 41
  }
  sideFooter(ctx)
}

function drawResult(ctx: Ctx, imgs: TileImages, c: Result): void {
  frame(ctx, 'DORASILL', `${lengthName(c.length)}の結果`)
  screen(ctx, imgs, c)

  const w = text(ctx, `${c.place}`, LEFT, 150, { size: 116, bold: true })
  text(ctx, '位', LEFT + w + 8, 176, { size: 44, bold: true })
  text(ctx, `${c.points[0].toLocaleString()}点`, LEFT, 240, { size: 50, bold: true, max: LEFT_W })

  // 4人の持ち点（順位順）
  c.order.forEach((seat, i) => {
    const y = 302 + i * 38
    if (seat === 0) {
      ctx.fillStyle = '#fdf3d2'
      ctx.fillRect(LEFT - 8, y - 18, LEFT_W + 16, 36)
    }
    text(ctx, `${i + 1}`, LEFT, y, { size: 24, bold: true })
    text(ctx, seat === 0 ? '自分' : SEAT_NAMES[seat], LEFT + 34, y, { size: 24, bold: seat === 0 })
    text(ctx, c.points[seat].toLocaleString(), LEFT + LEFT_W, y, { size: 24, bold: true, align: 'right' })
  })

  ctx.fillStyle = LINE
  ctx.fillRect(LEFT, 446, LEFT_W, 2)
  const facts: [string, string][] = [
    ...(c.rank ? [['段位', c.rank] as [string, string]] : []),
    ['好判断', `${c.great} / ${c.decisions}回`],
  ]
  facts.forEach(([name, value], i) => {
    text(ctx, name, LEFT, 474 + i * 36, { size: 22, color: MUTED })
    text(ctx, value, LEFT + LEFT_W, 474 + i * 36, { size: 26, bold: true, align: 'right' })
  })
  sideFooter(ctx)
}

function drawRank(ctx: Ctx, c: Extract<ShareContent, { kind: 'rank' }>): void {
  frame(ctx, 'DORASILL', c.promoted ? `${c.promoted}しました` : '今の段位')
  text(ctx, c.rank.name, CARD_W / 2, 240, { size: 220, bold: true, align: 'center' })
  const points = `段位ポイント ${c.rank.points.toLocaleString()}pt`
  text(ctx, c.games ? `${c.games.toLocaleString()}対局で達成` : points, CARD_W / 2, 406, { size: 52, bold: true, align: 'center' })
  // 次の段位までの進み具合
  const [x, y, w, h] = [240, 464, 720, 18]
  ctx.fillStyle = LINE
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = YELLOW
  ctx.fillRect(x, y, w * c.rank.progress, h)
  const next = c.rank.next
  const goal = next ? `${next.name}まで あと${next.remaining.toLocaleString()}pt` : '最高段位'
  text(ctx, c.games ? `${points}　${goal}` : goal, CARD_W / 2, 510, { size: 26, color: MUTED, align: 'center' })
  text(ctx, 'よい判断で打ち切るほど、早く上がる', 40, 592, { size: 24, color: MUTED })
  text(ctx, '#DORASILL', CARD_W - 40, 574, { size: 32, bold: true, align: 'right' })
  text(ctx, SITE, CARD_W - 40, 606, { size: 20, color: MUTED, align: 'right' })
}

/** シェア用の画像を作る。png は見せる・送る・保存する用（2倍の細かさ）、jpeg は預ける用（base64。預けるときだけ作る） */
export async function drawCard(c: ShareContent): Promise<{ png: Blob; jpeg: () => string | null }> {
  const canvas = document.createElement('canvas')
  canvas.width = CARD_W * DENSITY
  canvas.height = CARD_H * DENSITY
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('この端末では画像を作れません')
  ctx.scale(DENSITY, DENSITY)
  if (c.kind === 'rank') drawRank(ctx, c)
  else {
    const imgs = await loadTiles(c.view)
    if (c.kind === 'challenge') drawChallenge(ctx, imgs, c)
    else drawResult(ctx, imgs, c)
  }
  const png = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を作れませんでした'))), 'image/png'),
  )
  return { png, jpeg: () => toUpload(canvas) }
}
