# 公開の手順（2027-01-01：PWA＋AdSense ／ 1月下旬：iOS＋AdMob）

設定は `src/site/config.ts` の1か所。書き換えて push すれば、アプリ・`pages/` の読み物・`ads.txt`・`sitemap.xml` に反映される。

## 1. 独自ドメイン

アプリのアドレスは `https://dorasill.plotduck.com/`（2026-12-29 に github.io から切り替え）。

- `plotduck.com` の登録と更新はエックスサーバー、DNS は Cloudflare。`https://plotduck.com/` は法人HPが使う（学習系アプリのリポジトリの D-077・D-078）。
- DNS：Cloudflare に `CNAME` `dorasill` → `quackycomicquest-lab.github.io`（プロキシはオフ＝DNS only。オンにすると GitHub が証明書を作れないことがある）。
- GitHub：リポジトリの Settings → Pages → Custom domain に `dorasill.plotduck.com`。GitHub に登録してから DNS を足す（逆だと、ほかの人にそのアドレスを使われるおそれがある）。DNS を消すときは、先に GitHub 側の設定も外す。
- https：証明書は GitHub が自動で作り、自動で更新する。DNS を足す前に登録した場合など、作られないままのときは、GitHub の Custom domain を一度外して同じ値を入れ直すと始まる（2026-12-29 は約1分で発行、全部のサーバーに行き渡るまで約2分）。「Enforce HTTPS」はオン。
- アプリ：`SITE_URL`。
- 前のアドレス（`https://quackycomicquest-lab.github.io/dorasill/`）を開くと、新しいアドレスへ転送される。**記録はアドレスごとに別なので引き継がれない。** ホーム画面のアイコンも追加し直す。

AdSense に登録できるのは `plotduck.com` の形だけで、`dorasill.plotduck.com` では登録できない（[AdSense ヘルプ](https://support.google.com/adsense/answer/12170421?hl=en)、2026-12-29 確認）。先に法人HPを公開する。`ads.txt` も `https://plotduck.com/ads.txt` に置く見込み（サブドメインでの扱いはヘルプに書かれておらず、申し込むときに確かめる）。

## 2. 問い合わせ先

`CONTACT.operator`（運営者名）は PLOT DUCK'S PRODUCTS。`CONTACT.url` と `CONTACT.label`（問い合わせ先）は X（@plotduck）。フォームなどに変えるときは、この2つと、プライバシーポリシーの「お問い合わせでいただいた情報」を直す。

## 3. AdSense

1. 法人HP（`https://plotduck.com/`）を公開してから、`plotduck.com` で AdSense に申し込む（持ち主がやる）。所有確認のタグか `ads.txt` は法人HPの側にも入れる。
2. もらった ID（`ca-pub-…`）を `ADSENSE.client` に入れて push する。所有確認のタグ、`ads.txt`、プライバシーポリシーの広告の説明が出る。広告はまだ出ない。プライバシーポリシーは「使う予定・まだ出していない」と書かれ、`slots` を入れると「使っています」に変わる。（ID は 2026-12-31 に取得。審査は法人HPの meta タグで持ち主を確かめる）
3. AdSense の画面で審査を申し込む。通常は数日、場合により2〜4週間。
4. **「自動広告」はオフのままにする。** オンにすると、読み物のページで Google が決めた場所にも広告が出る。
5. 通ったら、ディスプレイ広告のユニットを2つ作り、番号を `ADSENSE.slots` に入れて push する。
6. EU などの利用者に向けて、AdSense の「プライバシーとメッセージ」で同意のメッセージを設定する。

広告が出る場所は、対局履歴の一覧の下（`history`）と、使い方・評価の見方の終わり（`article`）。対局中・復習中・作者について・プライバシーポリシー・運営のページには出さない。iPhone を縦に持って画面ごと回しているときは、対局履歴の広告も、アプリから開いた読み物の広告も出さない（回した画面では広告が崩れるため）。検索などから直接開いた読み物は回さないので、広告が出る。

自分で自分の広告を押さない（アカウントを止められる理由になる）。

## 4. 公開の前の確認

- [x] `SITE_URL` が新しいドメイン
- [x] 問い合わせ先が埋まっている
- [ ] iPhone と Android の実機で、対局・評価・復習・ホーム画面への追加・オフラインを試した
- [ ] プライバシーポリシーの制定日（今は 2027年1月1日）が公開日に合っている

## 5. iOS（1月下旬）

アプリの中では AdSense を使わず、AdMob に差し替える。PWA の記録は引き継がれない。まだ手を付けていない。
