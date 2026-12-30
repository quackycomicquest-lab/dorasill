/**
 * X へのシェア。画像と文を見せてから、X の投稿画面を開く（投稿するのは本人。アプリから勝手には投稿しない）。
 *
 * ウェブから X の投稿画面へは、文とアドレスは渡せるが画像は渡せない。そこで画像をコピーしておき、投稿欄に貼り付けてもらう。
 * 端末の共有メニューなら画像を直接渡せるが、iPhone では画像と文を一緒に渡すと片方が落ちることがあるので、
 * #DORASILL が必ず入る「Xで投稿」を主な操作にする。
 */
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { drawCard } from '../share/card'
import { postUrl, shareText, type ShareContent } from '../share/content'

const TITLES: Record<ShareContent['kind'], string> = {
  result: '結果をシェア',
  challenge: 'DORASILLチャレンジ',
  rank: '段位をシェア',
}

export function ShareDialog({ content, onClose }: { content: ShareContent; onClose: () => void }) {
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [error, setError] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const link = postUrl(content)

  useEffect(() => {
    let url: string | null = null
    let closed = false
    drawCard(content).then(
      (blob) => {
        if (closed) return
        url = URL.createObjectURL(blob)
        setImage({ file: new File([blob], `dorasill-${content.kind}.png`, { type: 'image/png' }), url })
      },
      () => setError(true),
    )
    return () => {
      closed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [content])

  // スマホで、画像を共有メニューに渡せるか（パソコンの共有メニューには X が出ないので、画像の保存にする）
  const canSend = useMemo(
    () =>
      image !== null &&
      window.matchMedia('(pointer: coarse)').matches &&
      (navigator.canShare?.({ files: [image.file] }) ?? false),
    [image],
  )

  const post = async () => {
    const copied = image ? await copyImage(image.file) : false
    setNote(copied ? '画像をコピーしました。X の投稿欄に貼り付けてください。' : '画像はコピーできませんでした。保存してから投稿に付けてください。')
    // コピーを待つ間に、ブラウザが新しいタブを開かせなくなることがある。そのときは下のリンクから開いてもらう
    const w = window.open(link, '_blank')
    if (w) w.opener = null
  }

  // 評価の欄など、はみ出しを切る入れ物の中から開いても全体に出るよう、画面のいちばん外側に置く
  return createPortal(
    <div className="modal modal--share" role="dialog" aria-modal="true" aria-label={TITLES[content.kind]}>
      <div className="modal__card share">
        <div className="share__image">
          {image ? (
            <img src={image.url} alt="シェアする画像" width={1200} height={675} />
          ) : (
            <p className="muted">{error ? '画像を作れませんでした。文だけで投稿できます。' : '画像を作っています…'}</p>
          )}
        </div>
        <div className="share__body">
          <p className="share__text">{shareText(content)}</p>
          <p className="share__note" role="status">
            {note ?? '押すと画像がコピーされ、X の投稿画面が開きます。画像は投稿欄に貼り付けてください。'}
            {note && (
              <>
                {' '}
                <a href={link} target="_blank" rel="noreferrer">
                  X が開かないときはこちら
                </a>
              </>
            )}
          </p>
          <div className="share__buttons">
            <button type="button" className="btn btn--riichi" disabled={!image && !error} onClick={() => void post()}>
              Xで投稿
            </button>
            {image &&
              (canSend ? (
                <button
                  type="button"
                  className="btn btn--plain"
                  // 共有メニューを閉じただけでもエラーになるので、何もしない
                  onClick={() => void navigator.share({ files: [image.file] }).catch(() => {})}
                >
                  画像を保存・送る
                </button>
              ) : (
                <a className="btn btn--plain" href={image.url} download={image.file.name}>
                  画像を保存
                </a>
              ))}
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              閉じる
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.getElementById('root')!,
  )
}

/** 画像をクリップボードに入れる。できなければ false */
async function copyImage(file: File): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })])
    return true
  } catch {
    return false
  }
}
