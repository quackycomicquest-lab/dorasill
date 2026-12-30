/** 利用者数を見る：npm run usage（Cloudflare にログインした Mac で） */
import { execFileSync } from 'node:child_process'
import { report, type Row } from './summary.ts'

const out = execFileSync('npx', ['--yes', 'wrangler@4.151.3', 'd1', 'execute', 'dorasill-usage', '--remote', '--json', '--command', 'SELECT * FROM daily ORDER BY day'], {
  cwd: import.meta.dirname,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
})
const rows = (JSON.parse(out) as { results: Row[] }[])[0].results
console.log(report(rows, new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)))
