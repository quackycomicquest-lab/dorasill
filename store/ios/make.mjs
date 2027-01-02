/** App Store 用の画像を作る：node store/ios/make.mjs（Mac の Google Chrome を使う）。文は frame.html、元の画面は screens/ */
import { execFile } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'

const run = promisify(execFile)
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const here = import.meta.dirname
/** App Store Connect が受け取る横向きの大きさ（ずれると登録できない） */
const SIZES = { '6.9': [2868, 1320], '6.3': [2622, 1206] }

await Promise.all(
  Object.entries(SIZES).map(async ([dir, [w, h]]) => {
    const profile = mkdtempSync(`${tmpdir()}/store-`)
    for (let n = 1; n <= 7; n++) {
      const png = `${here}/${dir}/${n}.png`
      await run(CHROME, ['--headless=new', `--user-data-dir=${profile}`, '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1', `--window-size=${w},${h}`, `--screenshot=${png}`, `file://${encodeURI(here)}/frame.html?n=${n}`])
      // 透明の情報が入っていると断られるので、JPEG にする
      await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '92', png, '--out', png.replace('.png', '.jpg')])
      await run('rm', [png])
    }
  }),
)
