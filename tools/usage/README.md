# 利用者数の計測

DORASILL を何人が使い、続けているかを、1人ずつ見分けずに数える。

- 送る側：`src/usage/usage.ts`。公開中のアプリを開いた日に1回、札を1枚送る。設定で切れる
- 受け口：`worker.ts`（Cloudflare Workers）。札を確かめ、集計表 `daily`（Cloudflare D1）の人数を足す。1人ごとの行は作らない
- 受け口のアドレス：`src/usage/config.ts` の `USAGE_URL`（null にすると送らない）

## 数字を見る

```bash
npm run usage
```

Cloudflare にログインした Mac で使う。ログインが切れていたら `npx wrangler@4.151.3 login`。

## 数え方の決まり

- 1週間・1か月の人数は `week_new`・`month_new` を足して出す。1日の人数を足すと、同じ人を何度も数えてしまう
- 端末のデータを消した人、ブラウザとホーム画面の両方で使う人は、別の人として数える（多めに出る）
- 電波のない日・設定で切った人は数えない（少なめに出る）
- 開発用のアドレスからは送らない。公開版を自動操作で開くときは、Chrome に `--enable-automation` を付けると送らない

## 受け口を直したとき

```bash
cd tools/usage && npx wrangler@4.151.3 d1 migrations apply dorasill-usage --remote && npx wrangler@4.151.3 deploy
```
