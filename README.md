# Campus Q&A

学生同士で質問と回答を共有するWebアプリです。Webプログラミング最終課題として、質問・回答のCRUDと、ログイン・権限管理などの発展機能を実装しました。

- [公開アプリ](https://campus-qa-en8p.onrender.com)
- [ソースコード（main）](https://github.com/T-Sorachi/campus-qa)
- [提出物の確認](SUBMISSION.md)
- [コードの学習ガイド・約5分の動画説明例](STUDY_GUIDE.md)
- [検証結果](VERIFICATION_REPORT.md)

## 使用技術

Node.js 22.22.0 / Express / EJS / JavaScript（CommonJS）/ Prisma 6.19.3 / PostgreSQL。公開先はRenderです。

## 実装した機能

| 区分 | 内容 |
| --- | --- |
| 基本課題 | 質問の登録・一覧・詳細・更新・削除、削除前確認、質問削除時の回答削除、複数回答の登録・表示・削除 |
| 検索 | タイトルまたは内容のキーワード検索、カテゴリ絞り込み、検索0件表示 |
| A | アカウント登録、ログイン・ログアウト、PostgreSQLのセッション、パスワードハッシュ、ログインID重複拒否 |
| B | ログインした人だけ投稿可能。質問編集・削除・解決状態変更と回答削除は本人のみ |
| C | 質問者によるベストアンサーの選択・変更・解除 |
| D | 回答へのいいね追加・取消・件数表示・重複防止 |
| E | 解決状態での絞り込み、回答件数順 |
| F | 自分の質問への回答通知、既読・未読、ヘッダーの未読件数 |
| G | 解決済み・未解決の双方向変更と保存 |

カテゴリは「授業」「課外活動」「その他」です。投稿者名はログイン中の表示名から保存します。既存の匿名投稿は維持し、誰のアカウントにも割り当てません。

## 主なファイル

| ファイル | 役割 |
| --- | --- |
| `app.js` | セッション・CSRFなどの共通設定と各ルーターの登録 |
| `routes/create.js` | 質問投稿画面・登録 |
| `routes/update.js` | 質問編集画面・更新 |
| `routes/delete.js` | 質問削除 |
| `routes/index.js` | 質問一覧・詳細・検索・回答・発展機能 |
| `routes/auth.js` | アカウント登録・ログイン・ログアウト |
| `lib/question.js` | カテゴリと質問入力の共通チェック |
| `lib/security.js` | 入力変換・本人確認・ハッシュ化・セッション再生成 |
| `views/` | EJSの画面 |
| `prisma/schema.prisma` | DB定義・関連・一意制約・Cascade |

## ローカルでの起動

Node.jsとPostgreSQLを準備し、プロジェクトのフォルダで実行します。

```bash
cp -n .env.example .env
```

`.env` のDATABASE_URLを自分のローカルPostgreSQLへ設定し、SESSION_SECRETへ32文字以上のランダム値を設定します。実際の値はGitに登録しません。

```bash
npm ci --include=dev
npx prisma generate
npx prisma migrate deploy
npm run check
npm start
```

[http://localhost:3000](http://localhost:3000) を開きます。初回は新規登録して利用します。既に `.env` がある場合は、上のコピーで上書きせず現在の設定を使ってください。

## テスト

`npm run check` でJavaScriptと全EJSの文法を確認します。
`npm test` は、通常のアプリ用DBと分離したローカル検証DBへ接続して実行します。誤操作防止のため、DB名に `_test` または `_verify` が必要です。詳細は [DEPLOYMENT.md](DEPLOYMENT.md) にあります。

## セキュリティと公開

パスワードはscryptでハッシュ化し、POSTではCSRFと必要な本人確認を行います。DB操作にはPrisma、画面表示にはEJSのエスケープを使います。ログイン試行回数を制限し、本番のセッションCookieはHTTPS専用です。

Renderのビルド時にはマイグレーションを適用し、Prisma CLIを除去してから本番依存関係を監査します。Prismaのメジャーバージョンは変更していません。設定と既知の制限は [DEPLOYMENT.md](DEPLOYMENT.md) と [VERIFICATION_REPORT.md](VERIFICATION_REPORT.md) を参照してください。
