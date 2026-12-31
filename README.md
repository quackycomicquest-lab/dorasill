# DORASILL（打牌解析エンジン）

> 2026-12 に「MAHJONG ANALYST」から改名（一時「DORASHIRU」、のち「DORASILL」）。公開URLもリポジトリ名とともに `/dorasill/` に変えた（旧 `/mahjong-analyst/` は開けない）。保存データの名前（`mahjong-analyst`）・iCloud Drive の `MahjongAnalyst` フォルダは、データと手順を引き継ぐため旧名のまま。

自分で考えて打ち、打牌のあとに AI の答え合わせを受ける、個人用の麻雀トレーニングアプリ（四人打ち・日本式リーチ麻雀、Mac / iPhone 向け PWA）。

基準文書：[docs/SPEC.md](docs/SPEC.md)

## 起動

```bash
npm install
npm run dev
```

ブラウザで http://localhost:5173 を開く。iPhone で試すときは、同じネットワークから `npm run dev -- --host` で表示されたアドレスを開く。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` | 本番ビルド（型チェック込み・Service Worker 生成） |
| `npx vite preview` | 本番ビルドの確認（オフライン動作の確認用） |
| `npm test` | テスト一式 |
| `npm run bench` | シャンテン数・牌効率の速度計測 |
| `npm run league -- 40` | AI同士のリーグ戦（打ち筋と強さの比較） |
| `npm run eval-demo` | 打牌評価の例 |
| `npm run eval-timing` | 打牌評価の処理時間 |
| `npm run calibrate` | AI 同士の大量対局で評価の定数を実測（`GAMES=1000` で 8,000 半荘） |
| `npm run validate -- 40` | 評価の予測と実際の結果の比較 |
| `npx tsx bench/verify-flags.ts <JSON>` | アプリで書き出した「要検証」の判断を詳しく再評価 |
| `npx tsx bench/strategy-check.ts` | 自作の局面で、評価エンジンが定石・統計どおりの判断をするか照合（[strategy-check.md](docs/strategy-check.md)） |
| `npx tsx bench/flags-inbox.ts` | iCloud Drive の MahjongAnalyst に送った要検証のうち、未分析の判断を取り出す（[flags-workflow.md](docs/flags-workflow.md)） |
| `npm run golden:shanten` / `npm run golden:score` | 正解データの再生成（Python `mahjong` を使用、要 uv） |

## 構成

| 場所 | 内容 | 資料 |
|---|---|---|
| `src/engine/rules/` | ① ルールエンジン（牌・シャンテン数・和了判定・点数計算） | [phase0-engine-evaluation.md](docs/phase0-engine-evaluation.md) |
| `src/engine/game/` | 対局進行（配牌〜終局、プレイヤー視点） | [SPEC.md §2-1](docs/SPEC.md) |
| `src/engine/ai/` | ② AIプレイヤー（性格×強さ） | [ai-player.md](docs/ai-player.md) |
| `src/engine/evaluator/` | ③ 判断評価エンジン（打牌・鳴き・和了・カン・九種九牌） | [evaluator.md](docs/evaluator.md)・[nnkr-comparison.md](docs/nnkr-comparison.md)（何切る問題との照合）・[flags-review.md](docs/flags-review.md)（要検証の判断の再評価）・[strategy-check.md](docs/strategy-check.md)（定石との照合） |
| `src/engine/calibration/` | 評価・AI の定数（AI 同士の 8,000 半荘で実測） | [calibration.md](docs/calibration.md) |
| `src/engine/coach/` | ④ 弱点分析・復習問題（判断の分類、5 つの能力値、出題間隔） | [coach.md](docs/coach.md) |
| `src/ui/` `src/workers/` | 対局画面・評価パネル・履歴・評価 Web Worker | 下記 |
| `src/storage/` | 対局と打牌評価の保存（IndexedDB） | [storage-and-pwa.md](docs/storage-and-pwa.md) |
| `src/plan/` | 無料版の回数（1日3回）と無制限版の購入コード | [plan.md](docs/plan.md) |
| `src/collect/` | 要検証の印を Google スプレッドシートの受け取り口へ自動で送る（受け取り口は `tools/flags-collector/Code.gs`） | [flags-workflow.md](docs/flags-workflow.md) |

## 素材

- 牌画像：`public/tiles/stand/`（手牌用。立てた牌を斜め上から）と `public/tiles/flat/`（結果画面などの牌用。寝かせた牌を手前から斜めに）と `public/tiles/top/`（3D の卓の上の牌の上面。真上から）。本体と字牌の絵柄はこのプロジェクトで作ったもの。数牌（萬子・筒子・索子）の絵柄は[ぱくたそ](https://www.pakutaso.com)の写真から切り出し、色を直したもの。写真に無い一萬は二萬から、赤5筒は5筒から作った（原本は `asset/pakutaso/`・git 管理外。docs/plan.md）。`tools/tiles/make-tiles.ts` で表面の絵柄を作り（字牌の書体は BIZ UD明朝・SIL OFL）、`tools/tiles/render3d.py` で Blender の立体に貼って書き出す。`m1`〜`m9`・`p1`〜`p9`・`s1`〜`s9`・`z1`〜`z7`（東南西北白發中）、赤5は `m0`・`p0`・`s0`
- 立直棒：`public/tiles/riichi-stick.svg`（このプロジェクトで描いたもの）

## 対局画面の操作

- **Mac**：牌をクリックで打牌。←→ で牌を選び Enter で打牌、Esc で立直の取り消し／鳴きのスキップ。評価パネルは右側。
- **iPhone**：横画面で打つ（手牌を画面の下いっぱいに、右側の列に局の情報・ドラ・音・速さ・終了とAI評価を、その左に卓を手前に傾けた立体で置く。ポン・立直などのボタンは手牌の右上）。開いた時から横画面：縦持ちのときは画面ごと90度回して表示するので、画面の向きのロック中でも端末を左に倒して持てば横画面で使える（`src/viewport.ts`）。タイトル・弱点分析・振り返りも横画面に合わせて詰めて並べる。牌を1回タップで選択、もう一度タップで打牌。AI評価は右の列に常に出す（見出しをタップすると畳める。畳んだかどうかは保存される）。
- **設定**：タイトルの「⚙ 設定」（または開始ボタンの下の設定の要約）から開く。対局形式・相手の強さ・相手の打牌の速さ・音・評価の精度・点数計算テストを選ぶ。iPhone の横画面でもスクロールせずに収まる。見出しの右の「記録の移動・削除」で、その端末の対局履歴・弱点分析・復習問題・点数計算テストの成績を、1つのファイルに書き出す・ファイルから読み込む・すべて消すことができる（設定は対象外。消すと元には戻せない）。
- **相手の打牌の速さ**：速い・普通・遅め の3段階。設定のほか、対局中も上の「速さ」ボタンで切り替えられる（待ち時間は 打牌 0.55秒／1.2秒／2秒。2026-12 に以前の「遅め」を「普通」にした）。
- 立直・カン・九種九牌は確認してから実行。
- 立直した後は、ツモ切りしか選べないときは自動で切る（ツモ和了・カンを選べるとき、ロンできるときだけボタンが出て自分で選ぶ）。選択肢のない自動の打牌は評価しない。
- **打牌音・発声**：打牌のたびに牌の音、リーチ・ポン・チー・カン・ロン・ツモは声で知らせる（端末の日本語音声で読み上げ、席ごとに声の高さを変える。音源ファイルは使わない）。設定と、対局中の 🔊 ボタンで「効果音＋発声／効果音だけ／なし」を切り替える。iPhone はマナーモード（消音スイッチ）だと鳴らないことがある。
- 打牌・ポン・チー・カン・スキップ・ロン・ツモ・九種九牌のどれを選んでも、その直前の局面で選べた全ての行動を比較した評価（100点満点・判断損失・良かった点／改善点）が表示される。立直できる場面では「立直／ダマ」の比較も出る。判断損失（最善の選択との期待値の差）だけを足した**機会損失の累計**を、この局・この半荘の2つで表示する（和了・放銃による点数の増減は入れない）。詳細・専門分析はタブで切り替え。
- **配牌の方針**：局の最初の打牌の評価から、配牌を和了率（速さ）と和了時の打点で「全力で押す／先制を取りに行く／手を育てる／降り気味」の4つに分ける（上のバーと AI評価パネルに表示）。実際の卓で配牌を見て押し引きの方針を決める練習用。弱点分析では方針ごとの局数と判断の平均点を並べる（[coach.md](docs/coach.md)）。
- 対局終了時に、打牌評価の振り返り（平均点・判断損失の合計・評価の低かった打牌）を表示。
- 対局と評価は自動で保存される。アプリを閉じてもタイトルの「続きから」で再開でき、「対局履歴」で過去の判断を局面つきで見直せる。
- 和了した局の終わりには、点数を見せる前に点数計算テストが出る（設定でオフにできる）。親・子、ロン・ツモに合わせた点数表（符×翻のマスと、満貫〜二倍役満の欄）が出るので、その和了の点数のマスを選ぶ。正答率は弱点分析に表示される。
- 卓は CSS の 3D で手前に傾けて描く。卓の縁・中央の局情報パネル・卓の上の牌（河・鳴き牌・相手の手牌）は、上面と側面を組み立てた箱（`src/ui/Board.tsx`・`src/ui/Tile.tsx` の `solid`）。
- 画面は雀魂の画面構成を参考にしている（中央の局情報パネルに各家の風と点数、手番の家が光る、卓上の立直棒、四隅のプレイヤー表示、大きな丸い操作ボタン、演出のある結果画面）。雀魂のロゴ・キャラクター・画像素材は使っていない。
- **対局履歴**：「対局」と「弱点分析・復習」の2つのタブ。対局を選ぶと牌譜を再生する。巡目を送ると自分の判断ごとに止まり、その判断の点数と候補の比較が出る。
- **弱点分析・復習**：判断を 8 つの分類に分け、分類ごとの成績・配牌の方針ごとの成績を、直近 10 半荘・30 半荘・累計で表示。70 点未満だった判断は復習問題になり、間隔を空けて再出題される。苦手な分類だけの重点練習もできる（[coach.md](docs/coach.md)）。

## 無料版と無制限版

> 今は回数制限を止め、売ってもいないので、画面には無制限版の案内も購入コードの欄も出ない（`src/plan/seller.ts` の `planVisible`）。

無料版は1日3回まで新しい対局を始められる（再開・分析・履歴は回数に関係なく使える）。無制限版（月額）は購入コードを設定画面で入れると回数の制限がなくなる。売り方は Stripe の決済リンク（毎月の自動請求）で、購入コードは `npx tsx bench/issue-license.ts --email` で作ってメールで送る。購入ボタンと特定商取引法の表記は `src/plan/seller.ts` を埋めると出る。仕組み・Stripe の準備・限界は [plan.md](docs/plan.md)。

## オフライン・iPhone

公開URL：**https://dorasill.plotduck.com/**（`main` に push すると GitHub Actions がテスト・ビルドして自動で公開）

公開先のアドレス・問い合わせ先・広告の設定は [src/site/config.ts](src/site/config.ts) の1か所にまとめてある。使い方・評価の見方・作者について・プライバシーポリシー・運営のページは `pages/`。公開の手順は [release.md](docs/release.md)。

iPhone の Safari で開き、共有 →「ホーム画面に追加」で、オフラインでも対局と評価ができるアプリとして使える（PWA）。詳しくは [storage-and-pwa.md](docs/storage-and-pwa.md)。
