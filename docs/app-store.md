# App Store に出すもの

App Store Connect の入力欄に貼る文と、申告の答え。画像は `store/ios/`。決まりは Apple の公式ページで 2027-01-02 に確かめた。

## 画像（7枚・横向き）

| フォルダ | 大きさ | 入れる欄 |
|---|---|---|
| `store/ios/6.3/` | 2622×1206 | iPhone の Dynamic Island（中）。**必須** |
| `store/ios/6.9/` | 2868×1320 | iPhone の Dynamic Island（大） |

- 番号の順に並べる。検索の結果に出るのは最初の数枚なので、1枚目に採点の画面を置いている。
- 作り直す：`node store/ios/make.mjs`（Mac の Google Chrome を使う）。文は `store/ios/frame.html`、元の画面は `store/ios/screens/`。できた画像は git に入れない。
- 元の画面は、iOS 版のビルドを iPhone の大きさの Chrome で動かして撮ったもの。点数や成績は、試験用の打ち手が実際に打った結果で、作った数字ではない。画面を変えたら撮り直す。
- 画像にも文にも、価格（「無料」など）とほかの機種の名前を入れない（規約 2.3.7・2.3.10）。

## 文

### 名前（30文字まで）

```text
DORASILL - AI麻雀トレーニング
```

### サブタイトル（30文字まで）

```text
一打ごとに100点満点で採点、苦手を復習
```

### プロモーション用テキスト（170文字まで。審査なしで変えられる）

```text
その一打、何点？ 打牌・鳴き・立直を、AIが1回ごとに100点満点で採点します。70点に届かなかった判断は、自動で復習問題に。打って、答え合わせをして、もう一度考える。自分の弱点が見える麻雀トレーニングです。
```

### キーワード（100バイトまで。日本語は1文字3バイト）

名前とサブタイトルにある言葉は入れない。

```text
牌効率,何切る,点数計算,押し引き,一人麻雀,初心者,まーじゃん,立直麻雀
```

### 説明文（4,000文字まで）

```text
その一打、何点？

DORASILL は、自分で考えて打ち、打牌のあとにAIの答え合わせを受ける、四人打ちリーチ麻雀のトレーニングアプリです。

■ 1打ごとに100点満点で採点
打牌だけでなく、ポン・チー・カン、立直、見送りも採点します。選べた候補を並べて、和了率・放銃率・受け入れ枚数と、最善の選択との差を見せます。「なんとなく」で切った1枚の良し悪しが、その場で分かります。

■ 立直か、ダマか
立直できる場面では、立直とダマの期待値を比べます。

■ 苦手は、自動で復習問題に
70点に届かなかった判断は、復習問題になります。正解すると次に出るまでの間隔が延び、間違えると10分後にもう一度出ます。

■ 弱点分析
判断を、牌効率・打点構築・リーチ判断・押し引き・ベタオリ・安全牌選択・鳴き判断・オーラスの順位判断に分けて集計します。苦手な分類だけを練習することもできます。

■ 対局を1手ずつ見直す
打った対局はすべて残ります。好きな場面に戻って、そのときの判断の点数と、ほかの候補を見直せます。

■ 点数計算テスト
和了のたびに、点数表から正しい点数を選ぶテストが出ます。符と翻の内訳も確かめられます。設定で、出さないようにもできます。

■ 打つほど上がる段位
10級から始まり、打つほど、よい判断をするほど段位が上がります。下がることはありません。

■ 自分のペースで
・相手はAIの3人。強さは初級・中級・上級から選べます
・東風戦と東南戦
・途中でやめても、続きから再開できます
・会員登録はありません
・電波のない場所でも打てます
・記録は iPhone の中だけに保存します。ファイルに書き出して、別の iPhone に移せます

■ こんな人に
・何を切るかを、なんとなくで決めている
・押すか降りるかで、いつも迷う
・点数計算を覚えたい
・ほかの人に気兼ねせず、じっくり考えて打ちたい

AIの評価は、和了率・放銃率・打点などから計算した目安で、唯一の正解を示すものではありません。
お金を賭ける機能はなく、点数をお金や景品に換えることもできません。
```

### アドレスなど

| 欄 | 入れるもの |
|---|---|
| サポート URL | `https://dorasill.plotduck.com/pages/about.html` |
| プライバシーポリシー URL | `https://dorasill.plotduck.com/pages/privacy-ios.html`（文は `pages/privacy.html` から作るので、直すのはそちら） |
| マーケティング URL（任意） | `https://dorasill.plotduck.com/` |
| 著作権 | `2027 PLOT DUCK'S PRODUCTS` |
| カテゴリ | ゲーム（ボード）。2つ目は教育 |
| 配信する国 | 日本だけ（文が日本語だけで、EU に出すと住所と電話番号の公開が要ることがあるため） |

## 申告

### 年齢区分

すべて「なし」。迷いやすいところ：

- **模擬ギャンブル**：なし。Apple の定義は「本物のお金を使わない賭け」。点数を競うだけで、賭ける操作も、賭けるための通貨もない。
- **ギャンブル**：なし。
- **コンテスト**：なし。段位は自分の記録だけで決まり、ほかの利用者と競わない。

質問の文は登録の画面で変わることがあるので、読んで事実のとおりに答える。Apple の判断で区分が上がることもある。

### プライバシー

「データを収集しない」。Apple の定義では、端末の外に送って運営者が見られる状態にするものが「収集」。iOS 版は、利用者数の計測・広告・画像の預かりを使わず、記録は端末の中だけに置く。シェアと書き出しは、利用者が選んだ相手に端末の共有メニューで渡すだけ。**AdMob を入れたら答えが変わる。**

### そのほか

- 他者のコンテンツ：含む・権利あり（数牌の絵柄は、ぱくたその写真から作った。出どころはアプリの「運営・問い合わせ」に書いている）
- 暗号の輸出：`Info.plist` の `ITSAppUsesNonExemptEncryption` を false にしてあるので、聞かれない

## 審査メモ

```text
DORASILL is a single-player riichi mahjong trainer. No account or login is required.

How to try the main features:
1. Tap the top yellow button (対局を始める) to start a game.
2. When it is your turn, tap a tile to select it and tap it again to discard.
3. The panel on the left scores that decision from 0 to 100 and compares the alternatives.
4. From the title screen, 対局履歴 opens past games. The second tab (弱点分析・復習) shows weak points and review problems.

- All opponents are AI. There is no online play and no user-generated content shown in the app.
- There is no betting, no virtual currency, no in-app purchase, and no way to exchange points for anything of value.
- The game engine, the AI opponents and the scoring all run on the device and work offline.
- The app does not collect any data. Game records stay on the device unless the user exports them through the share sheet.
```

## 出す前に残っていること

- [ ] プライバシーポリシーの iPhone アプリ版を公開する（2027-01-02 に作った。公開したら、上のアドレスが開くかを確かめる）
- [x] `ios/App/App/PrivacyInfo.xcprivacy`（ファイルの日時を読む理由 C617.1。2027-01-02、ビルドしたアプリの本体が使う機能と一致することを確かめた）。部品を足したら、宣言が要る機能が増えていないかを見直す
- [ ] 実機で確かめる（`docs/release.md` の5）
- [ ] 最初の版に広告を入れるかを決める。入れるなら、この文書の「プライバシー」と審査メモを書き換える
