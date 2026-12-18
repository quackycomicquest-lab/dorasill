/**
 * 要検証の受け取り口（Google スプレッドシートに付ける Apps Script。docs/flags-workflow.md）
 *
 * - アプリ（src/collect/flagSync.ts）が、印をつけた・書き換えた・外した判断を POST で送ってくる。1件を1行に足す。
 * - Mac（bench/flags-inbox.ts）が、合言葉（TOKEN）つきの GET で全件を読む。合言葉がないと読めない。
 *
 * 1行の中身：受信日時・端末・アプリのエンジン・判断（gameId:decisionId）・理由・メモ・データ（JSON）。
 * スプレッドシートの1つのマスには約5万文字までしか入らないので、データの JSON は 45,000 文字ごとに右のマスへ分けて入れる。
 *
 * 合言葉は「プロジェクトの設定 → スクリプト プロパティ」の TOKEN に入れる。
 * （local-data/flags-collector-Code.gs には合言葉を書き込んだ版がある。それを貼れば設定は要らない）
 */
const TOKEN = PropertiesService.getScriptProperties().getProperty('TOKEN') || 'PASTE_TOKEN_HERE'
const SHEET_NAME = '要検証'
const HEADER = ['受信日時', '端末', 'エンジン', '判断', '理由', 'メモ', 'データ（JSON。長いときは右のマスに続く）']
const CHUNK = 45000
/** 1回に受け取る件数と大きさの上限（いたずら対策） */
const MAX_ITEMS = 50
const MAX_BYTES = 2000000

function sheet_() {
  const book = SpreadsheetApp.getActiveSpreadsheet()
  let sh = book.getSheetByName(SHEET_NAME)
  if (!sh) {
    sh = book.insertSheet(SHEET_NAME)
    sh.appendRow(HEADER)
    sh.setFrozenRows(1)
  }
  return sh
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON)
}

/** アプリから：{ kind: 'mahjong-analyst/flags-sync', device, engineVersion, items: [{ key, deleted?, flag?, record? }] } */
function doPost(e) {
  const text = e && e.postData ? e.postData.contents : ''
  if (!text || text.length > MAX_BYTES) return json_({ ok: false, error: 'size' })
  let body
  try {
    body = JSON.parse(text)
  } catch (err) {
    return json_({ ok: false, error: 'json' })
  }
  if (body.kind !== 'mahjong-analyst/flags-sync' || !Array.isArray(body.items) || body.items.length > MAX_ITEMS) {
    return json_({ ok: false, error: 'kind' })
  }
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const sh = sheet_()
    const now = new Date()
    const rows = body.items.map((it) => {
      const data = JSON.stringify(it)
      const chunks = []
      for (let i = 0; i < data.length; i += CHUNK) chunks.push(data.slice(i, i + CHUNK))
      const flag = it.flag || {}
      return [
        now,
        String(body.device || '').slice(0, 64),
        String(body.engineVersion || '').slice(0, 64),
        String(it.key || '').slice(0, 128),
        it.deleted ? '（印を外した）' : (flag.reasons || []).join(','),
        it.deleted ? '' : String(flag.note || '').slice(0, 2000),
      ].concat(chunks)
    })
    for (const row of rows) sh.appendRow(row)
  } finally {
    lock.releaseLock()
  }
  return json_({ ok: true, received: body.items.length })
}

/** Mac から：?token=合言葉 で全件を返す（古い順） */
function doGet(e) {
  if (!e || !e.parameter || e.parameter.token !== TOKEN || TOKEN === 'PASTE_TOKEN_HERE') {
    return json_({ ok: false, error: 'token' })
  }
  const values = sheet_().getDataRange().getValues().slice(1)
  const items = []
  for (const r of values) {
    const data = r.slice(6).join('')
    if (!data) continue
    try {
      const it = JSON.parse(data)
      it.receivedAt = r[0] instanceof Date ? r[0].toISOString() : String(r[0])
      it.device = String(r[1])
      items.push(it)
    } catch (err) {
      // 壊れた行は飛ばす
    }
  }
  return json_({ ok: true, items: items })
}
