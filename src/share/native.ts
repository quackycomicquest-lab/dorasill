/**
 * iOS 版のシェア。アプリの中の画面からは、ブラウザの共有の仕組み（navigator.share）が確実には使えないので、iPhone の共有メニューを直接呼ぶ。
 * 共有メニューに渡せるのはファイルの場所だけなので、画像をいったん一時フォルダに書く（同じ名前に上書きするので増えない）。
 */
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

const base64Of = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    // 先頭の「data:image/png;base64,」を除く
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(reader.error ?? new Error('画像を読めませんでした'))
    reader.readAsDataURL(file)
  })

/** 共有メニューを開く。閉じただけなら false */
export async function shareNative(file: File, text: string | undefined): Promise<boolean> {
  const { uri } = await Filesystem.writeFile({ path: file.name, data: await base64Of(file), directory: Directory.Cache })
  try {
    await Share.share({ files: [uri], text })
    return true
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return false
    throw e
  }
}
