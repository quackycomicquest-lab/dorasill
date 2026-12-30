import { Component, type ReactNode } from 'react'
import { CONTACT } from '../site/config'

/**
 * 画面を描いている途中でエラーが起きたとき、真っ白にせず、開き直すための画面を出す。
 * React がこの役目を持たせられるのはクラスの部品だけなので、ここだけクラスで書く。
 * ボタンを押したときや時間待ちの後のエラーは届かない（AI の行動のエラーは useGame が描画に渡している）
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="modal" role="alert">
        <div className="modal__card limit crash">
          <h1 className="modal__message">画面を表示できなくなりました</h1>
          <p>開き直すとタイトルに戻ります。これまでの記録は残っています。対局の途中だったときは「続きから」で再開できます。</p>
          <p className="muted">
            何度も出るときは、次の文を添えて
            {CONTACT.url ? <a href={CONTACT.url}>{CONTACT.label}</a> : '運営者'}
            までお知らせください。
          </p>
          <p className="crash__detail">{error.message || error.name}</p>
          <div className="modal__buttons">
            <button type="button" className="btn btn--riichi" onClick={() => window.location.reload()}>
              開き直す
            </button>
          </div>
        </div>
      </div>
    )
  }
}
