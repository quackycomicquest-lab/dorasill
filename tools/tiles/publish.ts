/**
 * Blender で書き出した牌画像（tools/tiles/out/stand・flat・top）を、アプリで使う大きさに縮めて軽くし、public/tiles/ に置く。
 *
 *   SHARP_FROM=<sharp が入った node_modules の親フォルダ> npx tsx tools/tiles/publish.ts
 *
 * 幅は表示される最大の大きさの約3倍（iPhone の画面は1px に3点）。手牌は最大 52px なので 160px、卓の上の牌（flat・top）は最大 34px なので 120px。
 * 色数を減らした PNG にして、1枚あたり 10〜20KB に収める。
 */
import { mkdirSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(HERE, '..', '..', 'public', 'tiles')
const WIDTH = { stand: 160, flat: 120, top: 120 } as const

const from = process.env.SHARP_FROM
if (!from) throw new Error('SHARP_FROM に sharp が入った node_modules の親フォルダを指定してください')
const sharp = createRequire(join(from, 'package.json'))('sharp')

for (const [view, width] of Object.entries(WIDTH)) {
  const src = join(HERE, 'out', view)
  const dest = join(PUBLIC, view)
  mkdirSync(dest, { recursive: true })
  const files = readdirSync(src).filter((f) => f.endsWith('.png'))
  for (const f of files) {
    await sharp(join(src, f)).resize(width).png({ palette: true, quality: 90, compressionLevel: 9 }).toFile(join(dest, f))
  }
  console.log(`${view}: ${files.length} 枚を幅 ${width}px で ${dest} に置きました`)
}
