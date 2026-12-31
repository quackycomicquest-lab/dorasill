/**
 * X へのシェア。画像と文を見せてから、投稿の画面へ渡す（投稿するのは本人。アプリから勝手には投稿しない）。
 *
 * - スマホ：端末の共有メニューに、画像と文を渡す。X を選ぶと、画像の付いた投稿画面が開く。
 *   受け取ったアプリが文を捨てることがあるので、文はコピーもしておく
 * - パソコン：X の投稿画面のアドレスを開く。文とアドレスしか渡せないので、画像を受け口に預け（share/upload.ts）、
 *   画像つきページのアドレスを渡す。X がそのページを読んで、投稿に大きな画像を出す
 * - 預けられないとき（電波がない・受け口が止まっているなど）：画像をコピーしておき、投稿欄に貼り付けてもらう
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { drawCard } from '../share/card'
import { postUrl, shareText, sheetText, type ShareContent } from '../share/content'
import { uploadCard } from '../share/upload'

const TITLES: Record<ShareContent['kind'], string> = {
  result: '結果をシェア',
  challenge: 'DORASILLチャレンジ',
  rank: '段位をシェア',
}

/** スマホで、画像を共有メニューに渡せるか（パソコンの共有メニューには X が出ないので使わない） */
const canSend = (file: File) => window.matchMedia('(pointer: coarse)').matches && (navigator.canShare?.({ files: [file] }) ?? false)

export function ShareDialog({ content, onClose }: { content: ShareContent; onClose: () => void }) {
  const [image, setImage] = useState<{ file: File; url: string; send: boolean } | null>(null)
  const [error, setError] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  /** 文を一緒に渡すと共有メニューが開かない端末だった。次からは画像だけを渡す */
  const [imageOnly, setImageOnly] = useState(false)
  /** 画像つきページのアドレス（パソコン）。undefined は預けている途中、null は預けていない */
  const [page, setPage] = useState<string | null | undefined>(undefined)
  const link = postUrl(content, page ?? null)

  useEffect(() => {
    let url: string | null = null
    let closed = false
    drawCard(content)
      .then(({ png, jpeg }) => {
        if (closed) return null
        url = URL.createObjectURL(png)
        const file = new File([png], `dorasill-${content.kind}.png`, { type: 'image/png' })
        const send = canSend(file)
        setImage({ file, url, send })
        // 押す前に預け終えておく。押してから待つと、ブラウザが投稿画面を開かせなくなることがある
        return send ? null : uploadCard(content.kind, jpeg())
      })
      .then(
        (uploaded) => {
          if (!closed) setPage(uploaded)
        },
        () => {
          setError(true)
          setPage(null)
        },
      )
    return () => {
      closed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [content])

  /** スマホ：共有メニューに画像と文を渡す。待たずに呼ぶ（待つと、押した直後と見なされず断られる） */
  const send = (file: File) => {
    const text = sheetText(content)
    navigator.clipboard?.writeText(text).catch(() => {})
    navigator.share(imageOnly ? { files: [file] } : { files: [file], text }).then(
      () => setNote('文が入っていないときは、投稿欄に貼り付けてください（コピーしてあります）。'),
      (e: unknown) => {
        // 共有メニューを閉じただけ
        if (e instanceof DOMException && e.name === 'AbortError') return
        setImageOnly(true)
        setNote('共有メニューを開けませんでした。もう一度押してください。')
      },
    )
  }

  /** 預けられなかったとき：画像をコピーしてから、X の投稿画面を開く */
  const copyAndPost = async () => {
    const copied = image ? await copyImage(image.file) : false
    setNote(copied ? '画像をコピーしました。X の投稿欄に貼り付けてください。' : '画像はコピーできませんでした。保存してから投稿に付けてください。')
    // コピーを待つ間に、ブラウザが新しいタブを開かせなくなることがある。そのときは下のリンクから開いてもらう
    const w = window.open(link, '_blank')
    if (w) w.opener = null
  }

  const guide = () => {
    if (error) return 'X の投稿画面が開きます。'
    if (image?.send) return '押すと共有メニューが開きます。X を選ぶと、画像の付いた投稿画面になります。'
    if (page === undefined) return '投稿の準備をしています…'
    return page
      ? '画像の準備ができました。開いた画面で「ポスト」を押すと、画像つきで投稿されます。'
      : '画像を自動で付けられませんでした。押すと画像がコピーされるので、投稿欄に貼り付けてください。'
  }

  // 評価の欄など、はみ出しを切る入れ物の中から開いても全体に出るよう、画面のいちばん外側に置く
  return createPortal(
    <div className="modal modal--share" role="dialog" aria-modal="true" aria-label={TITLES[content.kind]}>
      <div className="modal__card share">
        <div className="share__image">
          {image ? (
            <img src={image.url} alt="シェアする画像" width={1200} height={630} />
          ) : (
            <p className="muted">{error ? '画像を作れませんでした。文だけで投稿できます。' : '画像を作っています…'}</p>
          )}
        </div>
        <div className="share__body">
          <p className="share__text">{shareText(content)}</p>
          <p className="share__note" role="status">
            {note ?? guide()}
            {note && !image?.send && (
              <>
                {' '}
                <a href={link} target="_blank" rel="noreferrer">
                  X が開かないときはこちら
                </a>
              </>
            )}
          </p>
          <div className="share__buttons">
            {image?.send ? (
              <button type="button" className="btn btn--riichi" onClick={() => send(image.file)}>
                画像つきでシェア
              </button>
            ) : page ? (
              <a className="btn btn--riichi" href={link} target="_blank" rel="noopener noreferrer">
                Xで投稿
              </a>
            ) : (
              <button type="button" className="btn btn--riichi" disabled={page === undefined} onClick={() => void copyAndPost()}>
                Xで投稿
              </button>
            )}
            {image && !image.send && (
              <a className="btn btn--plain" href={image.url} download={image.file.name}>
                画像を保存
              </a>
            )}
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
