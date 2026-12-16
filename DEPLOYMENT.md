# 起動・検証・Render公開の手順

提出版は、質問の登録・更新・削除を `routes/create.js`・`update.js`・`delete.js` に分けています。技術構成・URL・フォーム・DB定義は維持しています。

## ローカルで起動する

初めて取得したソースの場合は、Node.js 22.22.0とPostgreSQLを用意して次を実行します。既存の.envは上書きしません。

```bash
cp -n .env.example .env
```

.envのDATABASE_URLをローカルDBへ設定し、SESSION_SECRETには32文字以上のランダム値を設定します。NODE_ENVはdevelopmentにします。実際の接続情報はGitに登録しません。

```bash
npm ci --include=dev
npx prisma generate
npx prisma migrate deploy
npm run check
npm start
```

[http://localhost:3000](http://localhost:3000)を開きます。3000番が使用中なら `PORT=3100 npm start` とし、3100番へアクセスします。

新しいDBには既存4件のマイグレーションが適用されます。今回のファイル分割では、DB定義やmigrationを変更していません。既存DBへの `migrate deploy` は未適用のmigrationだけを適用します。DBリセットは必要ありません。

## 自動テストを実行する

`npm run check` はJavaScriptと全EJSの文法チェックです。
`npm test` は実際のHTTPとPostgreSQLを使う99項目のテストです。専用DBのホストがlocalhost等で、DB名に `_test` または `_verify` を含む場合だけ動きます。

専用の検証DBを作成し、その接続先をターミナルの環境変数DATABASE_URLへ設定した状態で実行します。通常のアプリ用.envを検証用に書き換える必要はありません。本番の接続先を使わないでください。

```bash
npx prisma migrate deploy
npx prisma generate
npm test
```

テストは毎回異なる名前で検証ユーザー・質問を作り、そのテストが作った投稿を削除してCascadeを確認します。検証用ユーザーと匿名投稿は専用検証DBに残ります。普段のアプリ用DBには作りません。

## GitHubへ反映する

変更前に現在のmainを取り込み、作業用ブランチで編集します。今回の提出準備は `refactor/crud-routes` ブランチで行っています。

```bash
git status --short
git diff --check
npm run check
```

変更内容を確認し、.envや接続情報を含めずコミットします。ブランチをpushした後、GitHubでmainへのPull Requestを作成し、確認後にマージします。Renderはmainへの変更で自動デプロイします。

## Renderで維持する設定

| 項目 | 設定 |
| --- | --- |
| Repository | T-Sorachi/campus-qa |
| Branch | main |
| Auto-Deploy | On Commit |
| NODE_VERSION | 22.22.0 |
| NODE_ENV | production |
| DATABASE_URL | 既存の本番PostgreSQLへの接続先 |
| SESSION_SECRET | 設定済みの32文字以上のランダム値 |
| Start Command | npm start（npm run startでも同じ） |

本番DBパスワードの更新は本人が完了済みです。SESSION_SECRETも本人がRenderで生成・保存済みです。既存の値を不用意に変更するとログイン中のセッションが無効になるので維持します。

Build Commandは次の手順を維持します。

```bash
npm ci --include=dev && npx prisma generate && npx prisma migrate deploy && backup=$(mktemp -d) && cp -a node_modules/.prisma "$backup/" && npm uninstall prisma --legacy-peer-deps --ignore-scripts && mkdir -p node_modules/.prisma && cp -a "$backup/.prisma/." node_modules/.prisma/ && test ! -d node_modules/prisma && npm audit --omit=dev --audit-level=high
```

Prisma Clientを生成・保存してから、実行時に不要なPrisma CLIを除去し、生成物を戻して本番依存関係を監査します。ビルド用コピーで変更されたlockファイルをローカル開発用へ戻さないでください。

## 公開後の確認

Renderで対象のコミットがLiveになり、Build successful、マイグレーション適用済み、最後のnpm auditが成功していることを確認します。

[公開アプリ](https://campus-qa-en8p.onrender.com)をHTTPSで開き、一覧・登録・ログインと、2アカウントによる質問・回答・編集・削除・本人権限・ベストアンサー・いいね・通知を確認します。テストでは専用のデータだけを使い、既存の利用者データは変更しません。

## 既知の制限と依存関係

- Prismaは6.19.3を維持。強制メジャー更新や監査の無効化はしていません。
- 前回の監査では開発用Prisma CLI由来のhighが4件あり、CLI除去後の本番依存関係監査は0件でした。今回の公開でもビルドの最終監査を確認します。
- ログイン試行制限のカウンターはメモリにあり、再起動でリセットされます。複数インスタンス間で共有しません。ログインセッション本体はPostgreSQLです。
- Renderの無料インスタンスは休止後の初回表示に時間がかかることがあります。
- プロフィール変更・アカウント削除・パスワード再設定・メール通知・リアルタイム通信は課題対象外のため実装していません。
