# ローカル確認・GitHub更新・Render再デプロイ

## 現在の状態

既存の `qa-app`、`feature/auth` ブランチに変更を反映しています。コミット・プッシュ・mainへのマージ・本番公開は行っていません。Prismaは6.19.3のままです。新しい依存パッケージは追加していません。元から追加途中だった認証用パッケージを使用しています。

追加マイグレーションは `20261216150000_add_answer_features` です。既存3件のマイグレーションは変更していません。元のローカルDBへの適用と、専用検証DBへの適用を行いました。DBリセットは行っていません。

## ローカルで動かす

VS Codeで元の `qa-app` フォルダを開き、ターミナルをそのフォルダで開きます。

```bash
npm run check
npm start
```

ブラウザで [http://localhost:3000](http://localhost:3000) を開きます。3000番が使用中なら、`PORT=3100 npm start` で起動し、3100番を開きます。

`.env` のDATABASE_URLはローカルの接続先を維持しています。SESSION_SECRETが未設定・短すぎる場合は、この作業でランダム値をローカルに設定しました。値を報告資料やGitへコピーしないでください。ローカルではNODE_ENVをproductionにしません。productionのCookieはHTTPS専用だからです。

新規登録でアカウントAを作り、別のブラウザまたはプライベートウィンドウでアカウントBを作ってください。通常ウィンドウを2枚開くだけではCookieが共有され、同じログイン状態になることがあります。

確認する順序：Aで質問→Bで回答→Aで通知を開く→ベストアンサー→いいね追加/取消→編集/解決状態→自分が作ったデータを削除。BにはAの質問の編集・削除ボタンが出ないことも確認します。

## 自動テストを再実行する

`npm test` はローカルの専用検証DBだけを使えます。既存のアプリ用DBや本番DBを誤って変更しないよう、ホストがlocalhost等で、DB名に `_test` または `_verify` が必要です。

初回は新しい検証DBを作成し、そのDBへの接続URLを環境変数DATABASE_URLに設定した上で、以下を実行します。実際のパスワードを含むURLは、共有資料・スクリーンショットへ出さないでください。

```bash
npx prisma migrate deploy
npx prisma generate
npm test
```

すでに今回作成した `campus_qa_codex_verify_20261216` も利用できます。`.env` の通常DBを上書きする必要はなく、検証用ターミナルの環境変数で切り替えます。
テストは毎回異なるIDでユーザー・質問を作り、そのテストが作った投稿を削除してCascadeを確認します。検証用ユーザー・匿名投稿は検証DBに残します。普段のアプリ用DBには作成しません。

## GitHubへ反映する（自分の動作確認が終わってから）

元のqa-appで実行します。

```bash
git branch --show-current
git status --short
git diff --check
git diff
```

ブランチが `feature/auth` であること、.envや接続情報が変更対象に含まれていないことを確認します。今回の作業以前からあったpackage.json・lock・認証用マイグレーションもコミットに必要です。

```bash
git add app.js lib/prisma.js lib/security.js routes/index.js routes/auth.js
git add views public/stylesheets/style.css prisma/schema.prisma
git add prisma/migrations/20261216130911_add_user_auth
git add prisma/migrations/20261216150000_add_answer_features
git add package.json package-lock.json .env.example scripts
git add STUDY_GUIDE.md DEPLOYMENT.md VERIFICATION_REPORT.md
git diff --cached --stat
git diff --cached
```

最後の差分確認時は画面共有や録画をしない状態で、秘密が含まれていないことを確認してください。

```bash
git commit -m "Add authentication, ownership, best answers, likes and notifications"
git push -u origin feature/auth
```

[GitHubのリポジトリ](https://github.com/T-Sorachi/campus-qa)で `feature/auth` → `main` のPull Requestを作り、自分の確認が済んでからマージします。Renderの自動デプロイが有効な場合、mainへのマージが公開を開始するため、先に以下の環境変数・DBパスワード更新を済ませてください。

## Renderの公開前準備

1. 以前画面に写った本番DBのパスワードを更新します。Renderの接続先や、ほかにそのDBを使う設定も必要に応じ更新します。
2. RenderのEnvironmentでDATABASE_URLが本番DBを指していることを確認します。ローカル検証DBのURLを入れないでください。
3. NODE_ENV=`production`、NODE_VERSION=`22.22.0` を維持します。
4. SESSION_SECRETに32文字以上のランダムな値を設定します。ローカルと別の値を使ってください。既に十分な値があれば不用意に変更しません（変更すると既存ログインは無効になります）。
5. 本番DBのバックアップを確保します。DBリセットや既存migrationの書き換えはしません。

秘密の生成は次のコマンドで行えます。出力は本人のRender設定だけに貼り付けます。録画・スクリーンショットに含めないでください。

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

## Renderのビルド設定

Build Commandは指定されていたものを維持します。

```bash
npm ci --include=dev && npx prisma generate && npx prisma migrate deploy && backup=$(mktemp -d) && cp -a node_modules/.prisma "$backup/" && npm uninstall prisma --legacy-peer-deps --ignore-scripts && mkdir -p node_modules/.prisma && cp -a "$backup/.prisma/." node_modules/.prisma/ && test ! -d node_modules/prisma && npm audit --omit=dev --audit-level=high
```

Start Command：

```bash
npm start
```

`prisma migrate deploy` がまだ未適用の認証用migrationと今回の追加migrationを順に適用します。Prisma Clientを先に生成して保存し、CLIを削除した後に生成物を戻す手順です。アプリ実行時はPrisma CLIを必要としません。

この手順でnpmがロックファイルを変更するのはRender上のビルド用コピーです。そのファイルをローカルのpackage-lock.jsonへ上書きしないでください。ローカル開発にはCLIが必要です。

## 再デプロイ後に自分で確認すること

main反映後、Renderで最新コミットをデプロイします。ログで4件のmigrationが適用済みになり、最終の本番依存関係監査が成功することを確認します。

[公開アプリ](https://campus-qa-en8p.onrender.com)をHTTPSで開き、次を確認します。

- A/Bの登録、重複ID拒否、誤パスワード拒否、ログイン・ログアウト。
- 再読み込み後のログイン維持、スマートフォンでのヘッダー表示。
- 質問・複数回答・編集・削除・確認ダイアログ。
- 本人のボタンだけ表示されること、他人の編集URLを直接開くと拒否されること。
- ベストアンサーの選択/変更/解除、選択された自分の回答を削除できること。
- いいね追加/取消/件数、通知と既読/未読。
- キーワード・カテゴリ・解決状態・回答件数順、0件表示。
- 自分で作った質問削除時、回答・いいね・通知も消えること。
- Renderでサーバーが再起動してもDBデータが残ること。

今回、本番への変更・操作を伴う検証はしていません。ローカルでの成功だけで公開後の環境変数やHTTPS接続が正しく設定されたとは断定できないため、公開後の確認を行ってください。

## 依存関係の注意

通常の開発環境の監査ではPrisma CLI由来のhighが4件残っています。内訳はprisma / @prisma/config / effect / deepmerge-tsです。指定されたCLI除去後は本番依存関係の監査0件を確認しました。`npm audit fix --force` やPrismaのメジャー更新は行っていません。

ログイン試行制限のカウンターはサーバーのメモリです。再起動でリセットされ、複数インスタンス間では共有されません。現在の通常の1インスタンス構成を想定した課題向けの実装です。セッション本体はPostgreSQLに保存します。
