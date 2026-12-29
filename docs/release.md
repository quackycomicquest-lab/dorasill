# 公開の手順（2027-01-01：PWA＋AdSense ／ 1月下旬：iOS＋AdMob）

設定は `src/site/config.ts` の1か所。書き換えて push すれば、アプリ・`pages/` の読み物・`ads.txt`・`sitemap.xml` に反映される。

## 1. 独自ドメイン

AdSense に登録できるのは `example.com` の形だけ。`○○.github.io` のようなサブドメインや、`/dorasill/` のようなフォルダは登録できない（[AdSense ヘルプ](https://support.google.com/adsense/answer/2784438?hl=en)、2026-12-25 確認）。

1. ドメインを買う（持ち主がやる）。
2. ドメインの会社の DNS の設定で、A レコードに GitHub Pages の4つの番号を入れる。番号は変わることがあるので、[GitHub の説明](https://docs.github.com/ja/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)で確かめる。
3. GitHub のリポジトリの Settings → Pages → Custom domain にドメインを入れ、「Enforce HTTPS」を入れる。
4. `SITE_URL` を `https://ドメイン/` に変えて push する。2・3 と同じ日に行う（ずれている間は画面が崩れる）。

**保存した記録はアドレスごとに別なので、github.io で打った記録は新しいドメインに引き継がれない。** 利用者が増える前に行う。

## 2. 問い合わせ先

`CONTACT.operator`（運営者名）は PLOT DUCK'S PRODUCTS。`CONTACT.url` と `CONTACT.label`（問い合わせ先）は X（@plotduck）。フォームなどに変えるときは、この2つと、プライバシーポリシーの「お問い合わせでいただいた情報」を直す。

## 3. AdSense

1. 独自ドメインで公開できてから、AdSense に申し込む（持ち主がやる）。
2. もらった ID（`ca-pub-…`）を `ADSENSE.client` に入れて push する。所有確認のタグ、`ads.txt`、プライバシーポリシーの広告の説明が出る。広告はまだ出ない。
3. AdSense の画面で審査を申し込む。通常は数日、場合により2〜4週間。
4. **「自動広告」はオフのままにする。** オンにすると、読み物のページで Google が決めた場所にも広告が出る。
5. 通ったら、ディスプレイ広告のユニットを2つ作り、番号を `ADSENSE.slots` に入れて push する。
6. EU などの利用者に向けて、AdSense の「プライバシーとメッセージ」で同意のメッセージを設定する。

広告が出る場所は、対局履歴の一覧の下（`history`）と、使い方・評価の見方の終わり（`article`）。対局中・復習中・作者について・プライバシーポリシー・運営のページには出さない。iPhone を縦に持って画面ごと回しているときは、対局履歴の広告も、アプリから開いた読み物の広告も出さない（回した画面では広告が崩れるため）。検索などから直接開いた読み物は回さないので、広告が出る。

自分で自分の広告を押さない（アカウントを止められる理由になる）。

## 4. 公開の前の確認

- [ ] `SITE_URL` が新しいドメイン
- [ ] 問い合わせ先が埋まっている
- [ ] iPhone と Android の実機で、対局・評価・復習・ホーム画面への追加・オフラインを試した
- [ ] プライバシーポリシーの制定日（今は 2027年1月1日）が公開日に合っている

## 5. iOS（1月下旬）

アプリの中では AdSense を使わず、AdMob に差し替える。PWA の記録は引き継がれない。まだ手を付けていない。
