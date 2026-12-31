/**
 * 販売の設定：購入ページ（Stripe の決済リンク）と、特定商取引法に基づく表記の中身
 *
 * ここが全部埋まるまでは、画面には「購入の受付は準備中です」と出て、購入ボタンも表記の画面も出ない
 * （表記なしで売ってしまわないように）。埋め方は docs/plan.md の「Stripe の準備」。
 */
import { IS_IOS_APP } from '../platform'
import { FREE_LIMIT_ENABLED } from './limit'

/** 住所・電話番号・氏名を表記に載せない場合に書く文（個人の販売者は、請求があれば開示すると書いて省略できる） */
export const DISCLOSE_ON_REQUEST = '請求があった場合には遅滞なく開示します'

export const STORE = {
  /** Stripe の決済リンク（https://buy.stripe.com/… ）。月額の価格で作る */
  purchaseUrl: null as string | null,
  /** 解約のページ（Stripe のカスタマーポータルのログインリンク）。なければメールで解約を受け付ける */
  cancelUrl: null as string | null,
  /** 月額の値段（税込・円） */
  monthlyPrice: null as number | null,
}

export const SELLER = {
  /** 販売事業者（個人なら氏名。載せないなら DISCLOSE_ON_REQUEST） */
  name: null as string | null,
  /** 所在地（載せないなら DISCLOSE_ON_REQUEST） */
  address: null as string | null,
  /** 電話番号（載せないなら DISCLOSE_ON_REQUEST） */
  phone: null as string | null,
  /** 問い合わせ・購入コードを送るメールアドレス（これは必ず載せる） */
  email: null as string | null,
}

/** 購入コードをメールで送るまでの目安 */
export const DELIVERY_TIME = '決済から24時間以内'

/** 売る準備が整っているか（購入ページ・値段・表記がすべて埋まっている） */
export function readyToSell(store = STORE, seller = SELLER): boolean {
  return Boolean(store.purchaseUrl && store.monthlyPrice && seller.name && seller.address && seller.phone && seller.email)
}

/** 無制限版の案内・購入コードの欄を画面に出すか。回数制限をかけておらず、売ってもいない間は、買えない物の案内になるので出さない */
export function planVisible(limitEnabled = FREE_LIMIT_ENABLED, ready = readyToSell()): boolean {
  // iOS 版では出さない（購入コードで機能を開ける仕組みは App Store の規約 3.1.1 で禁止）
  return !IS_IOS_APP && (limitEnabled || ready)
}

export const yen = (n: number) => `${n.toLocaleString()}円`
