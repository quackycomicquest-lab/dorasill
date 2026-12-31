/**
 * シェアする画像を受け口（tools/share/worker.ts）に預け、画像つきページのアドレスをもらう。
 *
 * X の投稿画面には、文とアドレスしか渡せない。アドレスの先に画像があれば、X が投稿に大きな画像を出してくれる。
 * スマホは共有メニューで画像を直接渡せるので、使わない（ui/ShareDialog.tsx）。送るのは画像と種類だけ。受け口が使えないときは null を返し、画面は「コピーして貼り付け」に戻る。
 */
import type { ShareContent } from './content'

/** 画像を預ける受け口。null にすると送らず、いつも「コピーして貼り付け」になる */
export const SHARE_URL: string | null = 'https://share.plotduck.com/'

export type ShareKind = ShareContent['kind']
/** 預ける画像の大きさ（X の大きな画像のカードと同じ 1.91:1）。受け口は、これと違う大きさを断る */
export const UPLOAD_W = 1200
export const UPLOAD_H = 630
/** 預ける画像の上限（base64 の文字数。画像にすると約 210KB） */
export const UPLOAD_MAX = 280_000

/** 描いた画像を、預ける大きさの JPEG（base64）にする。上限に収まるまで画質を下げる */
export function toUpload(canvas: HTMLCanvasElement): string | null {
  const small = document.createElement('canvas')
  small.width = UPLOAD_W
  small.height = UPLOAD_H
  const ctx = small.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, UPLOAD_W, UPLOAD_H)
  for (const quality of [0.92, 0.85, 0.75, 0.6]) {
    const [head, data] = small.toDataURL('image/jpeg', quality).split(',')
    if (head.startsWith('data:image/jpeg') && data.length <= UPLOAD_MAX) return data
  }
  return null
}

/** 預けて、画像つきページのアドレスを返す。失敗したら null */
export async function uploadCard(kind: ShareKind, jpeg: string | null): Promise<string | null> {
  if (!SHARE_URL || !jpeg) return null
  try {
    // 文字列の本文は text/plain で送られ、ブラウザの事前確認（CORS の preflight）が要らない
    const res = await fetch(`${SHARE_URL}?kind=${kind}`, {
      method: 'POST',
      body: jpeg,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok ? await res.text() : null
  } catch {
    return null
  }
}
