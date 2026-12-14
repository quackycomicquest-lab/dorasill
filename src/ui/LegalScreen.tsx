/**
 * 特定商取引法に基づく表記（無制限版の販売）
 *
 * 中身は src/plan/seller.ts。売る準備が整うまでは、この画面へのリンクは出ない。
 */
import { FREE_GAMES_PER_DAY } from '../plan/limit'
import { DELIVERY_TIME, SELLER, STORE, yen } from '../plan/seller'

export function LegalScreen({ onBack }: { onBack: () => void }) {
  const rows: [string, React.ReactNode][] = [
    ['販売事業者', SELLER.name],
    ['所在地', SELLER.address],
    ['電話番号', SELLER.phone],
    ['メールアドレス', SELLER.email],
    ['商品', `DORASILL 無制限版（無料版の1日${FREE_GAMES_PER_DAY}回の対局の制限がなくなる月額の利用権）`],
    ['販売価格', STORE.monthlyPrice ? `月額 ${yen(STORE.monthlyPrice)}（税込）` : '購入ページに表示'],
    ['商品代金以外の必要料金', 'インターネットの通信料'],
    ['支払方法', 'クレジットカード（Stripe による決済）'],
    ['支払時期', '申し込み時に初回分を、以後は毎月同じ日に自動で請求します'],
    ['提供時期', `${DELIVERY_TIME}に、決済で入力したメールアドレスへ購入コードを送ります。毎月の更新ごとに、新しい購入コードを送ります`],
    ['動作環境', 'iPhone（iOS 17 以降の Safari）、Mac の最新のブラウザ'],
    [
      '解約',
      <>
        いつでも解約できます。解約すると次回以降の請求は止まり、送った購入コードはその期限まで使えます。
        {STORE.cancelUrl ? (
          <>
            {' '}
            <a href={STORE.cancelUrl} target="_blank" rel="noreferrer">
              解約のページ
            </a>
          </>
        ) : (
          <> 解約はメールでご連絡ください。</>
        )}
      </>,
    ],
    ['返品・返金', 'デジタルの利用権のため、購入後の返金はお受けしていません。購入コードが届かない・使えない場合はメールでご連絡ください'],
  ]
  return (
    <div className="page page--legal">
      <header className="page__header">
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          ← 戻る
        </button>
        <h1>特定商取引法に基づく表記</h1>
      </header>
      <dl className="legal">
        {rows.map(([k, v]) => (
          <div key={k} className="legal__row">
            <dt>{k}</dt>
            <dd>{v ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
