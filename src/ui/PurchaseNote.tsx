/**
 * 無制限版の買い方の案内（タイトルの回数切れの案内と、設定の無制限版の欄で使う）
 *
 * 売る準備が整うまで（src/plan/seller.ts が埋まるまで）は「準備中」とだけ出す。
 */
import { DELIVERY_TIME, readyToSell, STORE, yen } from '../plan/seller'

export function PurchaseNote({ onLegal }: { onLegal: () => void }) {
  if (!readyToSell()) return <span className="muted">（購入の受付は準備中です）</span>
  return (
    <span className="purchase">
      <a className="btn btn--riichi purchase__buy" href={STORE.purchaseUrl!} target="_blank" rel="noreferrer">
        無制限版を購入する（月額 {yen(STORE.monthlyPrice!)}）
      </a>
      <span className="purchase__note muted">
        {DELIVERY_TIME}に、決済で入力したメールアドレスへ購入コードを送ります。毎月の更新ごとに新しいコードが届きます。
        <button type="button" className="purchase__legal" onClick={onLegal}>
          特定商取引法に基づく表記
        </button>
      </span>
    </span>
  )
}
