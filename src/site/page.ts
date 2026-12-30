/** 読み物のページ（pages/*.html）で動くスクリプト。アプリから開いたときだけ、アプリと同じ横画面のスクロールを使う */
import { setupViewport } from '../viewport'

if (document.documentElement.classList.contains('from-app')) {
  setupViewport()
  // タイトルから直接来たときは、履歴を1つ戻す。ブラウザが覚えている画面がそのまま出るので、読み込み直しを待たない
  const home = new URL('../', location.href).href
  document.querySelector('.doc__back')?.addEventListener('click', (e) => {
    if (document.referrer !== home || location.hash) return
    e.preventDefault()
    history.back()
  })
}
