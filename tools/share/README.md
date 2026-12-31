# シェアした画像の置き場

X の投稿画面には、文とアドレスしか渡せない。アドレスの先のページに画像があると、X が投稿に大きな画像を出す。そのページと画像を置く。

- 送る側：`src/share/upload.ts`。パソコンなどでシェアの画面を開いたときに、画像（1200×630 の JPEG）と種類だけを送る。スマホは共有メニューで画像を直接渡すので、送らない
- 受け口：`worker.ts`（Cloudflare Workers、`https://share.plotduck.com/`）。画像は D1 の表 `images` に入れる
- 使えないとき：アプリは「画像をコピーして貼り付け」に戻る。`SHARE_URL` を null にしても同じ

## 決まり

- 新しい 1,500 枚を残し、古いものから消す。1日に預かるのは 300 枚まで、同じ相手からは1分に10回まで
- 受け取るのは、決まった大きさの JPEG だけ。ページの文は `worker.ts` に書いたものだけで、利用者の書いた文字は出さない
- X は画像を自分の所に写しておくので、ここで消しても、投稿の画像がしばらく残ることがある

## 画像を消す（問い合わせが来たとき）

ページのアドレスの最後の12文字が番号。

```bash
cd tools/share && npx wrangler@4.151.3 d1 execute dorasill-share --remote --command "DELETE FROM images WHERE id = '番号'"
```

## 受け口を直したとき

```bash
cd tools/share && npx wrangler@4.151.3 d1 migrations apply dorasill-share --remote && npx wrangler@4.151.3 deploy
```

## 手元で試す

```bash
cd tools/share && npx wrangler@4.151.3 d1 migrations apply dorasill-share --local && npx wrangler@4.151.3 dev --var APP_ORIGIN:http://localhost:5173
```
