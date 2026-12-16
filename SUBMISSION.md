# Campus Q&A 提出物の確認

## 提出先に記載するURL

- 公開アプリ：[Campus Q&A](https://campus-qa-en8p.onrender.com)
- ソースコード：[GitHub・mainブランチ](https://github.com/T-Sorachi/campus-qa)
- 解説資料：[STUDY_GUIDE.md](STUDY_GUIDE.md)
- 動作確認の記録：[VERIFICATION_REPORT.md](VERIFICATION_REPORT.md)

学校の提出フォームで要求された項目に合わせて使用してください。氏名・学籍番号・動画のURL等は、本人が学校指定の場所へ入力します。

## アプリの説明文

Campus Q&Aは、学生同士で質問や回答を共有するWebアプリです。質問の登録・表示・編集・削除、回答、キーワード検索、カテゴリや解決状態での絞り込み、回答件数順の並べ替えに対応しています。アカウント登録とログイン、投稿者本人による操作制限、ベストアンサー、いいね、アプリ内通知も実装しました。データはPostgreSQLに保存し、Express・EJS・Prismaを使って処理しています。

## 動画で開くコード

| 処理 | 画面のコード | サーバーのコード | DB操作の開始行 |
| --- | --- | --- | --- |
| Create | `views/new.ejs` 35行 | `routes/create.js` 11行 | 同ファイル17行 |
| Update | `views/edit.ejs` 43行 | `routes/update.js` 17行 | 同ファイル25行 |
| Delete | `views/detail.ejs` 44行 | `routes/delete.js` 6行 | 同ファイル10行 |

回答が連動して削除される理由は `prisma/schema.prisma` 53行の `onDelete: Cascade` で説明します。

約5分の配分と説明例、入力からDBまでの具体例、確認問題は [STUDY_GUIDE.md](STUDY_GUIDE.md) にあります。動画ではコードを指しながら、自分の言葉で説明してください。

## 本人が完了させる項目

- [ ] 自分でアプリを操作し、コードの入力・本人確認・DB操作・画面遷移を説明できる。
- [ ] Create・Update・Deleteを説明する動画を撮影する。
- [ ] 学校指定の方法で動画をアップロードし、閲覧できることを確認する。
- [ ] 必要な氏名・学籍番号・公開URL・GitHub URL・動画等を提出フォームへ登録する。
- [ ] 提出完了を確認する。

本人の説明動画の撮影と学校への送信は、開発・公開作業とは別に必要です。このファイルで動画完成・学校への提出済みとは記録していません。

## ソースコードをZIPで求められた場合

提出用ZIPには、コード・EJS・CSS・Prisma定義・マイグレーション・資料・`.env.example` を含めます。実際の `.env`、node_modules、.git、DBバックアップ、実際のパスワードやSESSION_SECRETを含めません。

ZIP提出が必要かどうかは学校の指定に従ってください。起動方法はREADME.mdに記載しています。
