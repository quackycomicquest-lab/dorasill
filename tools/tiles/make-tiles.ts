/**
 * 牌の表面の絵柄を図形（SVG）で組み立て、PNG に書き出す。絵柄はすべてこのファイルで描くので、権利はこのプロジェクトのもの。
 * 漢字の書体は BIZ UD明朝（SIL Open Font License 1.1。tools/tiles/fonts/OFL.txt）。
 *
 *   SHARP_FROM=<sharp が入った node_modules の親フォルダ> npx tsx tools/tiles/make-tiles.ts [出力先] [牌の名前...]
 *
 * 書き出すのは絵柄だけ（背景は透明）。牌の本体は Blender で立体に作り、この絵柄を表面に貼る（tools/tiles/render3d.py）。
 * 出力先の既定は tools/tiles/out/faces/。牌の名前を省くと37種すべて（m1〜m9・p1〜p9・s1〜s9・z1〜z7、赤5の m0・p0・s0）。
 * 絵柄の座標は牌の表面全体を 66×90 とした値で、8倍の 528×720px に書き出す。
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const W = 66
const H = 90
const SCALE = 8

// 色（デザインルールの色を、牌の上で沈まないよう少し深くしたもの）
const INK = '#20251f'
const RED = '#b8322a'
const GREEN = '#2a7048'
// 筒子の色：一般的な牌と同じく、墨色と赤の2色（Blender の光で薄くなるので、赤はほかより鮮やかにする）
const PIN_INK = '#1b1f27'
const PIN_RED = '#d6202a'

const FONT = `font-family="BIZ UDMincho" text-anchor="middle"`

// ---------------------------------------------------------------- 表面の絵柄だけの画像

function faceOnly(face: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}">
  ${face}
</svg>`
}

/** 漢字1文字。同じ色の線で縁取って、明朝の細い横画を太らせる */
function kanji(ch: string, x: number, y: number, size: number, color: string, weight = 0.9): string {
  return `<text x="${x}" y="${y}" font-size="${size}" ${FONT} fill="${color}" stroke="${color}" stroke-width="${weight}" stroke-linejoin="round">${ch}</text>`
}

// ---------------------------------------------------------------- 萬子

const NUMERALS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']

function manzu(n: number, red: boolean): string {
  return kanji(NUMERALS[n], 33, 41, 34, red ? RED : INK, 1.7) + kanji('萬', 33, 81, 34, RED, 1.2)
}

// ---------------------------------------------------------------- 筒子

/** 筒の円：外の輪（outer）の内側に、白い隙間をはさんで輪と中心の点（inner）を重ねた同心円 */
function coin(cx: number, cy: number, r: number, outer: string, inner: string): string {
  const ring = (k: number, fill: string) => `<circle cx="${cx}" cy="${cy}" r="${(r * k).toFixed(2)}" fill="${fill}"/>`
  const bg = '#fbf9f1'
  return `<g>${ring(1, outer)}${ring(0.8, bg)}${ring(0.66, inner)}${ring(0.5, bg)}${ring(0.34, inner)}${ring(0.13, bg)}</g>`
}

/** 1筒：大きな円。外は墨色の太い輪、内側は赤の輪を重ね、輪のあいだに細い墨色の輪をはさむ */
function pinzuOne(red: boolean): string {
  const ink = red ? PIN_RED : PIN_INK
  const ring = (k: number, fill: string) => `<circle cx="33" cy="45" r="${(23 * k).toFixed(2)}" fill="${fill}"/>`
  const bg = '#fbf9f1'
  return [
    ring(1, ink),
    ring(0.84, bg),
    ring(0.76, PIN_RED),
    ring(0.62, bg),
    ring(0.55, ink),
    ring(0.47, bg),
    ring(0.38, PIN_RED),
    ring(0.2, bg),
    ring(0.1, PIN_RED),
  ].join('')
}

/** 円の色：黒（墨色だけ）・赤（外が墨色で内側が赤）。赤5筒はすべて赤 */
type Coin = 'black' | 'red'
type Spot = [x: number, y: number, r: number, kind: Coin]

function pinzuSpots(n: number): Spot[] {
  switch (n) {
    case 2:
      return [
        [33, 25, 13, 'black'],
        [33, 65, 13, 'black'],
      ]
    case 3:
      return [
        [17, 20, 11, 'black'],
        [33, 45, 11, 'red'],
        [49, 70, 11, 'black'],
      ]
    case 4:
      return [
        [20, 28, 11.5, 'black'],
        [46, 28, 11.5, 'black'],
        [20, 62, 11.5, 'black'],
        [46, 62, 11.5, 'black'],
      ]
    case 5:
      return [
        [18.5, 20, 10, 'black'],
        [47.5, 20, 10, 'black'],
        [33, 45, 10, 'red'],
        [18.5, 70, 10, 'black'],
        [47.5, 70, 10, 'black'],
      ]
    case 6:
      return [
        [20, 19, 10, 'black'],
        [46, 19, 10, 'black'],
        [20, 46, 10, 'red'],
        [46, 46, 10, 'red'],
        [20, 71, 10, 'red'],
        [46, 71, 10, 'red'],
      ]
    case 7:
      return [
        [15, 15, 8, 'black'],
        [33, 24, 8, 'black'],
        [51, 33, 8, 'black'],
        [20, 54, 9, 'red'],
        [46, 54, 9, 'red'],
        [20, 74, 9, 'red'],
        [46, 74, 9, 'red'],
      ]
    case 8:
      return [17, 36, 55, 74].flatMap((y): Spot[] => [
        [20, y, 8.8, 'black'],
        [46, y, 8.8, 'black'],
      ])
    case 9:
      return (
        [
          [21, 'black'],
          [45, 'red'],
          [69, 'black'],
        ] as const
      ).flatMap(([y, kind]): Spot[] => [15.5, 33, 50.5].map((x): Spot => [x, y, 8.3, kind]))
  }
  return []
}

function pinzu(n: number, red: boolean): string {
  if (n === 1) return pinzuOne(red)
  return pinzuSpots(n)
    .map(([x, y, r, kind]) => (red ? coin(x, y, r, PIN_RED, PIN_RED) : coin(x, y, r, PIN_INK, kind === 'red' ? PIN_RED : PIN_INK)))
    .join('')
}

// ---------------------------------------------------------------- 索子

/** 竹の棒：丸い両端・2つの節・明るい筋 */
function stick(cx: number, cy: number, h: number, color: string, w = 8.5, angle = 0): string {
  const x = cx - w / 2
  const y = cy - h / 2
  const nodes = [1 / 3, 2 / 3]
    .map((t) => {
      const ny = y + h * t
      return `<rect x="${x - 0.7}" y="${ny - 1.1}" width="${w + 1.4}" height="2.2" rx="1.1" fill="${color}"/><line x1="${x + 0.8}" y1="${ny}" x2="${x + w - 0.8}" y2="${ny}" stroke="#fbf9f1" stroke-width="0.7"/>`
    })
    .join('')
  return `<g${angle ? ` transform="rotate(${angle} ${cx} ${cy})"` : ''}>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w / 2}" fill="${color}"/>
    <rect x="${x + w * 0.22}" y="${y + 2}" width="${w * 0.18}" height="${h - 4}" rx="${w * 0.09}" fill="#ffffff" fill-opacity="0.35"/>
    ${nodes}
  </g>`
}

/** 竹の棒の置き方。angle は傾き（度。正で右に倒れる「/」、負で左に倒れる「\\」） */
type Stick = [x: number, y: number, h: number, color: string, angle?: number]

function souzuSticks(n: number, red: boolean): Stick[] {
  const g = red ? RED : GREEN
  const r = RED
  switch (n) {
    case 2:
      return [
        [33, 25.5, 31, g],
        [33, 64.5, 31, g],
      ]
    case 3:
      return [
        [33, 25.5, 31, g],
        [20, 64.5, 31, g],
        [46, 64.5, 31, g],
      ]
    case 4:
      return [
        [21, 25.5, 31, g],
        [45, 25.5, 31, g],
        [21, 64.5, 31, g],
        [45, 64.5, 31, g],
      ]
    case 5:
      return [
        [16, 25.5, 31, g],
        [50, 25.5, 31, g],
        [33, 45, 31, red ? RED : r],
        [16, 64.5, 31, g],
        [50, 64.5, 31, g],
      ]
    case 6:
      return [16, 33, 50].flatMap((x): Stick[] => [
        [x, 25.5, 31, g],
        [x, 64.5, 31, g],
      ])
    case 7:
      return [
        [33, 17, 22, r],
        ...[16, 33, 50].flatMap((x): Stick[] => [
          [x, 45, 22, g],
          [x, 71, 22, g],
        ]),
      ]
    case 8:
      // 上の段は「W」（外の2本は立て、内の2本を V 字に）、下の段は「M」（内の2本を山形に）
      return [
        [11.5, 25.5, 31, g],
        [25.5, 25.5, 31, g, -20],
        [40.5, 25.5, 31, g, 20],
        [54.5, 25.5, 31, g],
        [11.5, 64.5, 31, g],
        [25.5, 64.5, 31, g, 20],
        [40.5, 64.5, 31, g, -20],
        [54.5, 64.5, 31, g],
      ]
    case 9:
      return [16, 33, 50].flatMap((x): Stick[] =>
        [19, 45, 71].map((y): Stick => [x, y, 22, x === 33 ? r : g]),
      )
  }
  return []
}

/** 1索：尾羽を扇のように広げた鳥（このアプリ独自の絵柄）。羽の先に目玉模様、脚とくちばしは赤 */
function souzuOne(): string {
  const bg = '#fbf9f1'
  const [ox, oy] = [33, 55]
  const feathers = Array.from({ length: 9 }, (_, i) => {
    const a = ((-152 + (124 * i) / 8) * Math.PI) / 180
    const tip = (k: number) => [ox + Math.cos(a) * 31 * k, oy + Math.sin(a) * 31 * k] as const
    const [ex, ey] = tip(0.86)
    const [mx, my] = tip(0.5)
    const nx = -Math.sin(a) * 2.2
    const ny = Math.cos(a) * 2.2
    // 羽：根元から細く伸び、先が膨らむ形
    const vane = `<path d="M${ox} ${oy} Q${(mx + nx).toFixed(2)} ${(my + ny).toFixed(2)} ${ex.toFixed(2)} ${ey.toFixed(2)} Q${(mx - nx).toFixed(2)} ${(my - ny).toFixed(2)} ${ox} ${oy}Z" fill="${GREEN}"/>`
    const eye = `<circle cx="${ex.toFixed(2)}" cy="${ey.toFixed(2)}" r="3.6" fill="${GREEN}"/><circle cx="${ex.toFixed(2)}" cy="${ey.toFixed(2)}" r="2" fill="${bg}"/><circle cx="${ex.toFixed(2)}" cy="${ey.toFixed(2)}" r="0.9" fill="${RED}"/>`
    return vane + eye
  }).join('')
  const leg = (x1: number, x2: number) =>
    `<path d="M${x1} 70 L${x2} 79 M${x2} 79 l-3.6 1.4 M${x2} 79 l0.2 3 M${x2} 79 l3.2 1.6" stroke="${RED}" stroke-width="1.3" stroke-linecap="round" fill="none"/>`
  // 全体を少し上に寄せて、牌の中央に置く
  return `<g transform="translate(0 -4)">${feathers}
    ${leg(30.5, 29)}${leg(35.5, 37.5)}
    <ellipse cx="34" cy="61" rx="8.5" ry="11" transform="rotate(-18 34 61)" fill="${GREEN}"/>
    <ellipse cx="31.5" cy="63" rx="4.6" ry="7.6" transform="rotate(-28 31.5 63)" fill="#5c9f73"/>
    <circle cx="40.5" cy="50.5" r="4.8" fill="${GREEN}"/>
    <path d="M44.8 49.6 L49.4 51.4 L44.6 52.6Z" fill="${RED}"/>
    <circle cx="41.6" cy="49.6" r="1.3" fill="${bg}"/>
    <circle cx="41.8" cy="49.6" r="0.6" fill="${INK}"/></g>`
}

function souzu(n: number, red: boolean): string {
  if (n === 1) return souzuOne()
  return souzuSticks(n, red)
    .map(([x, y, h, color, angle]) => stick(x, y, h, color, undefined, angle))
    .join('')
}

// ---------------------------------------------------------------- 字牌

function honor(n: number): string {
  switch (n) {
    case 1:
      return kanji('東', 33, 63, 50, INK, 2)
    case 2:
      return kanji('南', 33, 63, 50, INK, 2)
    case 3:
      return kanji('西', 33, 63, 50, INK, 2)
    case 4:
      return kanji('北', 33, 63, 50, INK, 2)
    case 5:
      // 白：何も描かない
      return ''
    case 6:
      return kanji('發', 33, 63, 50, GREEN, 1.6)
    case 7:
      return kanji('中', 33, 64, 54, RED, 2.4)
  }
  return ''
}

// ---------------------------------------------------------------- 書き出し

export function tileSvg(name: string): string {
  const suit = name[0]
  const rank = Number(name[1])
  const red = rank === 0
  const n = red ? 5 : rank
  const face = suit === 'm' ? manzu(n, red) : suit === 'p' ? pinzu(n, red) : suit === 's' ? souzu(n, red) : honor(n)
  return faceOnly(face)
}

export const ALL_TILES = [
  ...['m', 'p', 's'].flatMap((s) => Array.from({ length: 10 }, (_, i) => `${s}${i}`)),
  ...Array.from({ length: 7 }, (_, i) => `z${i + 1}`),
]

/**
 * 自作せず、配布素材（麻雀豆腐の牌画像。asset/pai-images/・git 管理外）の絵柄をそのまま使う牌。
 * 素材は牌の形まで描かれた 66×90px なので、白い地から絵柄の部分だけを切り抜いて、表面の模様の大きさ（8倍）に引き伸ばす。
 * 素材が無いときは、このファイルで描いた絵柄を使う。商用で使う前に、素材の利用許諾を確かめること（docs/plan.md）。
 */
const BORROWED: Record<string, string> = { s1: 'sou1', s8: 'sou8' }
const ASSET_DIR = join(HERE, '..', '..', 'asset', 'pai-images')

async function cutOut(sharp: any, file: string): Promise<Buffer> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info as { width: number; height: number }
  const out = Buffer.alloc(width * height * 4)
  const EDGE = 4 // 牌の縁と影は使わない
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (x < EDGE || y < EDGE || x >= width - EDGE || y >= height - EDGE || data[i + 3] === 0) continue
      // 白い地に描かれた色を、透明な地に描いた色に戻す（白との混ざり具合を不透明度にする）
      const m = Math.min(data[i], data[i + 1], data[i + 2])
      const a = Math.min(1, Math.max(0, (1 - m / 255 - 0.06) / 0.94))
      if (a === 0) continue
      for (let c = 0; c < 3; c++) out[i + c] = Math.max(0, Math.min(255, Math.round(255 - (255 - data[i + c]) / a)))
      out[i + 3] = Math.round(a * 255)
    }
  }
  return sharp(out, { raw: { width, height, channels: 4 } })
    .resize(W * SCALE, H * SCALE, { kernel: 'lanczos3' })
    .sharpen({ sigma: 1.2 })
    .png({ compressionLevel: 9 })
    .toBuffer()
}

async function main() {
  const [outArg, ...names] = process.argv.slice(2)
  const out = resolve(outArg ?? join(HERE, 'out', 'faces'))
  mkdirSync(out, { recursive: true })
  // sharp（SVG→PNG）は、このリポジトリの依存に入れていないので、置き場所を環境変数で受け取る
  const from = process.env.SHARP_FROM
  if (!from) throw new Error('SHARP_FROM に sharp が入った node_modules の親フォルダを指定してください')
  // 書体はこのフォルダの fonts/ から読む
  const conf = join(out, 'fonts.conf')
  writeFileSync(conf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${join(HERE, 'fonts')}</dir><cachedir>${join(out, '.fontcache')}</cachedir></fontconfig>`)
  process.env.FONTCONFIG_FILE = conf
  // 書体の設定を読ませてから sharp を読み込む
  const sharp = createRequire(join(from, 'package.json'))('sharp')
  for (const name of names.length ? names : ALL_TILES) {
    const borrowed = BORROWED[name] && join(ASSET_DIR, `${BORROWED[name]}-66-90-l.png`)
    if (borrowed && existsSync(borrowed)) {
      writeFileSync(join(out, `${name}.png`), await cutOut(sharp, borrowed))
      continue
    }
    const svg = tileSvg(name)
    writeFileSync(join(out, `${name}.svg`), svg)
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  }
  console.log(`${names.length || ALL_TILES.length} 種の絵柄を ${out} に書き出しました`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
