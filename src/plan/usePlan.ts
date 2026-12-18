/**
 * 無料版か無制限版かを画面で使うための状態
 *
 * 購入コードは localStorage に1つだけ保存し、開くたびに署名と期限を確かめ直す。
 */
import { useCallback, useEffect, useState } from 'react'
import { checkLicense, type License } from './license'
import { FREE_LIMIT_ENABLED } from './limit'

const LICENSE_KEY = 'mahjong-analyst:license'

export interface PlanState {
  /** 確かめ終わったか（終わるまでは制限をかけない） */
  checked: boolean
  license: License | null
  /** 期限切れか */
  expired: boolean
}

function storedCode(): string | null {
  try {
    return localStorage.getItem(LICENSE_KEY)
  } catch {
    return null // 読めなければ無料版
  }
}

export function usePlan() {
  // コードが保存されていなければ、確かめるまでもなく無料版
  const [plan, setPlan] = useState<PlanState>(() => ({ checked: storedCode() === null, license: null, expired: false }))

  useEffect(() => {
    const code = storedCode()
    if (code === null) return
    // App の一番上で使う（画面から消えることはない）ので、結果が届いたらそのまま反映する
    void checkLicense(code, new Date()).then((r) => {
      setPlan(r.ok ? { checked: true, license: r.license, expired: r.expired } : { checked: true, license: null, expired: false })
    })
  }, [])

  /** コードを登録する。通らなければ理由を返す */
  const register = useCallback(async (code: string): Promise<string | null> => {
    const r = await checkLicense(code, new Date())
    if (!r.ok) return r.reason
    if (r.expired) return `このコードは ${r.license.expires} で期限が切れています`
    try {
      localStorage.setItem(LICENSE_KEY, r.license.code)
    } catch {
      return 'この端末にコードを保存できませんでした（プライベートブラウズでは保存できません）'
    }
    setPlan({ checked: true, license: r.license, expired: false })
    return null
  }, [])

  const remove = useCallback(() => {
    try {
      localStorage.removeItem(LICENSE_KEY)
    } catch {
      /* 消せなくても続行 */
    }
    setPlan({ checked: true, license: null, expired: false })
  }, [])

  // 回数制限を止めている間は、だれでも無制限
  const unlimited = !FREE_LIMIT_ENABLED || (plan.license !== null && !plan.expired)
  return { plan, unlimited, register, remove }
}
