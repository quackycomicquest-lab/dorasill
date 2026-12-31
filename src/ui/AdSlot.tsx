/**
 * 広告の枠（Google AdSense）。src/site/config.ts に ID とユニットの番号が入っている場所にだけ出る。
 *
 * 対局中・復習中・操作ボタンのそばには置かない（誤って押させる配置は AdSense の規約で禁止）。
 * 縦持ちの iPhone で画面ごと90度回しているときは出さない（広告は画面の幅を測って自分で大きさを決めるため、回した画面では崩れる）。
 */
import { useEffect, useRef } from 'react'
import { IS_IOS_APP } from '../platform'
import { ADSENSE } from '../site/config'

declare global {
  interface Window {
    adsbygoogle?: object[]
  }
}

export function AdSlot({ place }: { place: 'history' }) {
  const { client, slots } = ADSENSE
  const slot = slots[place]
  // AdSense はアプリの中では使えない（規約）
  if (IS_IOS_APP || !client || !slot || document.documentElement.classList.contains('phone-rotated')) return null
  return <Unit client={client} slot={slot} />
}

function Unit({ client, slot }: { client: string; slot: string }) {
  const requested = useRef(false)
  useEffect(() => {
    // 1つの枠に2回頼むとエラーになる
    if (requested.current) return
    requested.current = true
    const src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`
    if (!document.querySelector(`script[src="${src}"]`)) {
      const script = document.createElement('script')
      script.src = src
      script.async = true
      script.crossOrigin = 'anonymous'
      document.head.append(script)
    }
    // スクリプトが届く前に頼んだ分は、届いたときにまとめて処理される
    ;(window.adsbygoogle ??= []).push({})
  }, [client])
  return (
    <aside className="ad" aria-label="広告">
      <span className="ad__label">広告</span>
      <ins
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  )
}
