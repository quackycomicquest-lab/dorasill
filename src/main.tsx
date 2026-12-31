import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startFlagSync } from './collect/flagSync'
import { IS_IOS_APP } from './platform'
import { FROM_APP_KEY } from './site/config'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { startUsage } from './usage/usage'
import { setupViewport } from './viewport'

// iPhone は開いた時から横画面（縦持ちなら画面ごと回す）
setupViewport()

// 使い方などの読み物へ移っても横画面のままにするための印
try {
  sessionStorage.setItem(FROM_APP_KEY, '1')
} catch {
  /* 保存が禁止された端末では、読み物は縦で出る */
}

// 要検証の印を、開発者の受け取り口へ自動で送る（送り残しがあれば起動時に送る）
startFlagSync()

// 利用者数を匿名で数える（1日1回。設定で切れる）。iOS 版は App Store Connect の集計で分かるので送らない
if (!IS_IOS_APP) startUsage()

// オフライン対応：本番ビルドでのみ Service Worker を登録する（開発中はキャッシュで混乱しないよう登録しない）。
// iOS 版は全部のファイルがアプリの中に入っているので要らない
if (!IS_IOS_APP && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      /* 登録できなくても通常どおり使える */
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
