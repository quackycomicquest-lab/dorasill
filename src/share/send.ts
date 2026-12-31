/** 端末の共有メニューに、ファイルを渡す（シェアの画像・記録の書き出し） */
import { IS_IOS_APP } from '../platform'

/**
 * Android のブラウザでは、画像だけを共有メニューに渡す。
 * 記録のファイル（gzip）は、共有で送れる種類の一覧になく、押してから断られるおそれがある。保存なら確実にできる。
 */
const savesInstead = (file: File) => /Android/i.test(navigator.userAgent) && !file.type.startsWith('image/')

/** スマホで、ファイルを共有メニューに渡せるか（パソコンの共有メニューには X が出ず、ファイルは普通に保存できるので使わない） */
export const canSend = (file: File) =>
  IS_IOS_APP ||
  (window.matchMedia('(pointer: coarse)').matches && !savesInstead(file) && (navigator.canShare?.({ files: [file] }) ?? false))

/** 共有メニューを開く。閉じただけなら false。押した直後に、何も待たずに呼ぶ（待つと、押した直後と見なされず断られる） */
export function sendFile(file: File, text?: string): Promise<boolean> {
  // IS_IOS_APP と同じ判定。ここに直接書かないと、Web 版の出力にも iOS 用のファイルが作られる
  if (import.meta.env.MODE === 'ios') return import('./native').then((m) => m.shareNative(file, text))
  return navigator.share(text === undefined ? { files: [file] } : { files: [file], text }).then(
    () => true,
    (e: unknown) => {
      if (e instanceof DOMException && e.name === 'AbortError') return false
      throw e
    },
  )
}
