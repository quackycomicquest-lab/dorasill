/** 読み物のページ（pages/*.html）で動くスクリプト。アプリから開いたときだけ、アプリと同じ横画面のスクロールを使う */
import { setupViewport } from '../viewport'

if (document.documentElement.classList.contains('from-app')) setupViewport()
