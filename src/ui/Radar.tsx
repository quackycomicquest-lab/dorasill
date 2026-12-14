/**
 * レーダーチャート（能力値・気風）
 *
 * 0〜100 の値を、上から時計回りに並べた軸に打って結ぶ。値が無い軸（データ不足）は中心に置き、ラベルに「—」と出す。
 * 色はデザインルールどおり：面はアヒルイエロー（薄く）、線と文字はインクブラック。黄色を線や文字にはしない。
 */
export interface RadarAxis {
  label: string
  value: number | null
}

const W = 320
const H = 250
const CX = W / 2
const CY = H / 2 + 4
const R = 78

function point(i: number, n: number, r: number): [number, number] {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / n
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)]
}

export function Radar({ axes, title }: { axes: RadarAxis[]; title: string }) {
  const n = axes.length
  const ring = (f: number) =>
    axes
      .map((_, i) => point(i, n, R * f))
      .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ')
  const shape = axes
    .map((a, i) => point(i, n, (R * (a.value ?? 0)) / 100))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ')
  return (
    <svg className="radar" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}：${axes.map((a) => `${a.label} ${a.value ?? 'データ不足'}`).join('、')}`}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={ring(f)} className={f === 0.5 ? 'radar__ring radar__ring--mid' : 'radar__ring'} />
      ))}
      {axes.map((_, i) => {
        const [x, y] = point(i, n, R)
        return <line key={i} x1={CX} y1={CY} x2={x} y2={y} className="radar__spoke" />
      })}
      <polygon points={shape} className="radar__shape" />
      {axes.map((a, i) => {
        const [x, y] = point(i, n, (R * (a.value ?? 0)) / 100)
        return a.value == null ? null : <circle key={i} cx={x} cy={y} r={3} className="radar__dot" />
      })}
      {axes.map((a, i) => {
        const [x, y] = point(i, n, R + 18)
        const anchor = Math.abs(x - CX) < 4 ? 'middle' : x > CX ? 'start' : 'end'
        return (
          <text key={i} x={x} y={y} textAnchor={anchor} className="radar__label">
            <tspan x={x} dy="-0.2em">
              {a.label}
            </tspan>
            <tspan x={x} dy="1.2em" className="radar__value">
              {a.value == null ? '—' : Math.round(a.value)}
            </tspan>
          </text>
        )
      })}
    </svg>
  )
}
