/**
 * 牌の表面の絵柄を PNG に書き出す。数牌（萬子・筒子・索子）はぱくたその写真から切り出し（PHOTO）、字牌はこのファイルで図形（SVG）として描く。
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
      // 上の段は「M」（外の2本は立て、内の2本を山形に）、下の段は「W」（内の2本を V 字に）
      return [
        [11.5, 25.5, 31, g],
        [25.5, 25.5, 31, g, 20],
        [40.5, 25.5, 31, g, -20],
        [54.5, 25.5, 31, g],
        [11.5, 64.5, 31, g],
        [25.5, 64.5, 31, g, -20],
        [40.5, 64.5, 31, g, 20],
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
 * 数牌の絵柄は、ぱくたその写真（商用利用可・加工可。https://www.pakutaso.com/userpolicy.html ）から切り出す。
 * 写真の原本は asset/pakutaso/（git に入れない）。原本が無いときは、このファイルで描いた絵柄を使う。
 * 値は写真（2000×1333px）の中の、その牌が写っている範囲 [左, 上, 幅, 高さ]
 */
const PHOTO = join(HERE, '..', '..', 'asset', 'pakutaso', 'mahjong-tiles.webp')
const PHOTO_BOX: Record<string, [number, number, number, number]> = {
  s0: [450, 4, 142, 192],
  s1: [1790, 206, 142, 190],
  s2: [1500, 806, 140, 190],
  s3: [1347, 806, 142, 190],
  s4: [4, 612, 140, 190],
  s5: [599, 406, 142, 192],
  s6: [899, 406, 142, 190],
  s7: [1347, 206, 142, 190],
  s8: [1641, 206, 142, 190],
  s9: [1347, 606, 142, 190],
  p1: [1495, 1006, 146, 192],
  p2: [450, 206, 142, 192],
  p3: [746, 4, 142, 190],
  p4: [1495, 404, 142, 186],
  p5: [151, 812, 144, 192],
  p6: [901, 606, 142, 192],
  p7: [1050, 4, 140, 190],
  p8: [600, 606, 142, 190],
  p9: [1196, 206, 142, 188],
  m0: [1346, 1006, 142, 190],
  m2: [450, 406, 142, 192],
  m3: [1196, 4, 142, 188],
  m4: [1196, 404, 142, 188],
  m5: [1795, 404, 140, 186],
  m6: [150, 4, 142, 192],
  m7: [1645, 404, 142, 184],
  m8: [753, 1010, 142, 190],
  m9: [1794, 4, 142, 186],
}
// 写真に無い2種は、写っている牌から作る：一萬は二萬の上の短い線を消したもの、赤5筒は5筒を赤一色にしたもの
PHOTO_BOX.m1 = PHOTO_BOX.m2
PHOTO_BOX.p0 = PHOTO_BOX.p5
/** 写真に上下逆さに写っている牌（180度回して使う） */
const PHOTO_TURNED = new Set(['m3', 'm7', 'm9'])
/** 写真の1px を、牌の表面（66×90）のいくつ分の大きさで置くか */
const PHOTO_UNIT = 0.4
/** 青みがかった写真の墨色を、種類ごとの色に直す [濃いところ, 薄いところ]。PHOTO_COLOR=photo なら写真の色のまま */
const PHOTO_INK: Record<string, [string, string]> = {
  s: ['#184a2f', '#3f8a5e'],
  p: ['#14202e', '#3a5a78'],
  m: ['#14171a', '#434a4e'],
}
const PHOTO_RECOLOR = process.env.PHOTO_COLOR !== 'photo'

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

async function cutOut(sharp: any, name: string): Promise<Buffer> {
  const [left, top, w, h] = PHOTO_BOX[name]
  const k = PHOTO_UNIT * SCALE
  // sharp は1回の処理の中では回転を切り出しより先に行うので、切り出しを済ませてから回す
  const box = await sharp(PHOTO).extract({ left, top, width: w, height: h }).png().toBuffer()
  // 先に拡大してから切り抜くと、輪郭がなめらかになる
  const { data, info } = await sharp(box)
    .rotate(PHOTO_TURNED.has(name) ? 180 : 0)
    .resize(Math.round(w * k), Math.round(h * k), { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info as { width: number; height: number }
  const n = width * height
  const out = Buffer.alloc(n * 4)
  // 筒子の円の中と「萬」のすき間には、青や桃色の影が広く残るので、索子より強く薄める
  const strong = name[0] !== 's'
  const blueCut = strong ? 1.4 : 0.8
  const [dark, light] = PHOTO_INK[name[0]].map(rgb)
  const redDark = rgb('#8e211b')
  const redLight = rgb('#cf4a40')
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]]
    const isRed = r - Math.max(g, b) > 10
    // 白い地と、彫りのまわりの薄い青を透明にし、線だけを残す
    // （線の上の白っぽい反射は残し、青い色は地に近いものとして薄く扱う）
    const ink = isRed ? (g + b) / 2 : (r + g + b) / 3 + Math.max(0, b - r - 25) * blueCut
    const pink = strong ? Math.max(0, Math.min(r, b) - g - 4) * 2.5 : 0
    const a = clamp01((198 - ink - pink) / 45)
    if (a === 0) continue
    let c = [r, g, b]
    if (PHOTO_RECOLOR) {
      // 彫りの濃淡は残して、色だけを墨・緑・赤に置き換える
      const t = clamp01(isRed ? (r - 90) / 150 : (ink - 25) / 110)
      const [from, to] = isRed || name === 'p0' ? [redDark, redLight] : [dark, light]
      c = from.map((v, x) => Math.round(v + (to[x] - v) * t))
    }
    out.set([...c, Math.round(a * 255)], i * 4)
  }
  // 範囲の端に触れている部分（牌どうしのすき間の影）と、ごく小さい点を消す
  const seen = new Uint8Array(n)
  let [x0, y0, x1, y1] = [width, height, 0, 0]
  let topPart: number[] | null = null
  for (let start = 0; start < n; start++) {
    if (seen[start] || out[start * 4 + 3] === 0) continue
    const part = [start]
    seen[start] = 1
    let edge = false
    for (let q = 0; q < part.length; q++) {
      const x = part[q] % width
      const y = (part[q] - x) / width
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge = true
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const m = ny * width + nx
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[m] || out[m * 4 + 3] === 0) continue
        seen[m] = 1
        part.push(m)
      }
    }
    if (edge || part.length < 40) {
      for (const m of part) out[m * 4 + 3] = 0
      continue
    }
    // 上の行から順に見ているので、最初に残ったかたまりが一番上の線
    topPart ??= part
    for (const m of part) {
      const x = m % width
      const y = (m - x) / width
      ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
    }
  }
  // 一萬：二萬の上の短い線を消す（範囲は二萬のまま使い、「萬」の高さをほかの牌とそろえる）
  if (name === 'm1') for (const m of topPart ?? []) out[m * 4 + 3] = 0
  // 絵柄の範囲だけを、牌の中央に置く
  const [aw, ah] = [x1 - x0 + 1, y1 - y0 + 1]
  console.log(`${name}: ${(aw / SCALE).toFixed(1)}×${(ah / SCALE).toFixed(1)}`)
  const art = await sharp(out, { raw: { width, height, channels: 4 } })
    .extract({ left: x0, top: y0, width: aw, height: ah })
    .png()
    .toBuffer()
  return sharp({ create: { width: W * SCALE, height: H * SCALE, channels: 4, background: '#0000' } })
    .composite([{ input: art, left: Math.round((W * SCALE - aw) / 2), top: Math.round((H * SCALE - ah) / 2) }])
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
    if (PHOTO_BOX[name] && existsSync(PHOTO)) {
      writeFileSync(join(out, `${name}.png`), await cutOut(sharp, name))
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
