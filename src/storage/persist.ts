import { IS_IOS_APP } from '../platform'

/**
 * 記録を消えにくくする。
 *
 * ブラウザは、端末の空きが足りないときや、サイトをしばらく開かないときに、保存データを自分の判断で消すことがある。
 * 「残してほしい」と頼んで認められると、その対象から外れる。認めるかどうかはブラウザが決める
 * （iPhone の Safari は、ホーム画面から開いているかなどで決める）。
 */
export async function keepRecords(storage: StorageManager | undefined = globalThis.navigator?.storage): Promise<boolean> {
  try {
    if (!storage?.persist) return false
    // すでに認められていれば、もう一度は頼まない（ブラウザによっては確認が出るため）
    if (await storage.persisted()) return true
    return await storage.persist()
  } catch {
    return false
  }
}

/**
 * ホーム画面への追加をすすめるか。iPhone・iPad のブラウザで開いているときだけ true。
 * standalone は iPhone・iPad だけにある項目で、ホーム画面から開くと true になる
 */
export function shouldSuggestHomeScreen(nav: object | undefined = globalThis.navigator): boolean {
  return !IS_IOS_APP && (nav as { standalone?: boolean } | undefined)?.standalone === false
}
