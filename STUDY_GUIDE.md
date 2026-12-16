# Campus Q&A 学習ガイド

この資料は、質問のCreate・Update・Deleteを授業と同じように別ファイルへ分けた提出版のコードに対応しています。GitHubのmainブランチとVS Codeの同じファイルを使い、コードを指しながら動画を説明できます。

行番号はこの資料の更新時点の正確な番号です。VS Codeでファイルを開いて `Control + G` を押すと、指定した行へ移動できます。以後コードに行を追加すると番号も変わります。

## 1. アプリ全体とファイルの役割

```text
qa-app/
├── app.js                   全体の設定と各ルーターへの振り分け
├── bin/www                  HTTPサーバーの起動
├── routes/
│   ├── index.js             一覧・詳細・検索・回答・その他の発展機能
│   ├── create.js            質問投稿画面（GET）と質問登録（POST）
│   ├── update.js            質問編集画面（GET）と質問更新（POST）
│   ├── delete.js            質問削除（POST）
│   ├── auth.js              登録・ログイン・ログアウト
│   └── users.js             既存の雛形。app.jsには登録していない
├── lib/
│   ├── prisma.js            共有するPrisma Client
│   ├── question.js          カテゴリと質問入力の共通チェック
│   └── security.js          本人確認・入力変換・ハッシュ化など
├── views/
│   ├── new.ejs              質問投稿フォーム
│   ├── edit.ejs             質問編集フォーム
│   ├── detail.ejs           質問詳細・削除・回答など
│   ├── index.ejs            一覧と検索フォーム
│   ├── login.ejs / register.ejs / notifications.ejs / error.ejs
│   └── partials/header.ejs  共通ヘッダー
├── public/stylesheets/style.css
├── prisma/schema.prisma    DBの項目・型・関連・制約
├── prisma/migrations/      DB構造を変更した履歴
└── scripts/                文法チェックとHTTP機能テスト
```

ファイルを分けても、ブラウザから見えるURLは同じです。「どの質問か」はURLやフォームの値から決まり、ファイル名がURLを決めるわけではありません。

| 技術・変数 | 役割 |
| --- | --- |
| Node.js | サーバー側でJavaScriptを実行する |
| Express | URLとGET/POSTに対応する処理を呼び、応答を返す |
| EJS | DBから取得した値などをHTMLに埋め込み、画面を作る |
| Prisma | `create` / `findUnique` / `update` / `delete` などでDBを操作する |
| PostgreSQL | 質問・回答・ユーザーなどを実際に保存する |
| schema.prisma | 保存項目・型・テーブルの関連・削除時の連動を定義する |
| `req` | ブラウザから届いたリクエスト。本文やURLの値を持つ |
| `res` | ブラウザにHTMLや移動先などの応答を返すために使う |
| `const` | 値を再代入しない変数を宣言する |
| `async` / `await` | DBなどの処理の完了を待ち、その結果を使う |

### app.jsの順序

`app.js` の33行でフォーム本文を読み取ります。その後、セッション、CSRF、ログインユーザー取得を行い、82〜87行で各ルーターへ渡します。88行の404は最後です。

```js
app.use('/', require('./routes/auth'));
app.use('/', require('./routes/create'));
app.use('/', require('./routes/update'));
app.use('/', require('./routes/delete'));
app.use('/', require('./routes/index'));
```

`require` は別のファイルを読み込みます。各ルートファイルの `module.exports = router` が、そのファイルのルーターをapp.jsへ渡します。これはCommonJS形式です。

Expressは登録順に一致する処理を探します。`create.js` の `/questions/new` を `index.js` の `/questions/:id` より先に登録することで、`new` がIDとして処理されるのを防ぎます。CSRFなどの共通チェックも、分割した各ルーターへ進む前に必ず通ります。

### GET・POSTと、値を取り出す場所

GETは画面の表示や検索に、POSTは登録・変更・削除などに使います。POSTにしただけで安全になるわけではなく、入力・ログイン・所有者・CSRFの確認も必要です。

| 例 | 取り出し方 | 役割 |
| --- | --- | --- |
| 検索URL `/?keyword=Node` | `req.query.keyword` | 検索条件 |
| 更新URL `/questions/12/edit` | `req.params.id` | 対象の質問ID（最初は文字列の `"12"`） |
| フォームの `name="title"` | `req.body.title` | 投稿・更新するタイトル |

ブラウザのフォーム → app.js → create.js / update.js / delete.js → Prisma → PostgreSQL → リダイレクト → index.jsが詳細・一覧を取得 → EJSでHTML表示、という順に処理します。

## 2. Create：質問を登録する（動画7点）

### ファイルと正確な行番号

| 場所 | 何をするか・なぜ必要か |
| --- | --- |
| `views/new.ejs` 35行 | formの送信先・POSTを指定する |
| `views/new.ejs` 36行 | セッションと一致するCSRFトークンを送る |
| `views/new.ejs` 45行 | ログイン中の投稿者名を読み取り専用で表示する |
| `views/new.ejs` 59行・103行・78行 | title・content・categoryという項目名を付ける |
| `routes/create.js` 1〜5行 | Express、Prisma、入力検査などを読み込む |
| `routes/create.js` 7〜9行 | GETで投稿フォームを表示。ログイン確認も行う |
| `routes/create.js` 11行 | POST `/questions/new` の登録処理を開始する |
| `routes/create.js` 12〜14行 | 本文からタイトル・内容・カテゴリを受け取る |
| `routes/create.js` 15行 | 空欄・文字数・カテゴリを検査する |
| `routes/create.js` 16行 | ログイン中のユーザー情報を取得する |
| `routes/create.js` 17〜26行 | Prismaで質問をDBへ保存する |
| `routes/create.js` 27行 | 保存した質問の詳細へ移動する |
| `routes/create.js` 30行 | ルーターをapp.jsで使えるようにする |

### フォームと受け取りの対応

```html
<form action="/questions/new" method="POST" class="form">
```

`form` は送信項目をまとめる範囲、`action` は送り先、`method` は送信方法です。inputやtextareaの `name` が、サーバーで受け取る項目名になります。`id` はラベルからHTML要素を特定する名前で、送信項目の名前を決めるものではありません。

```js
const title = getText(req.body.title);
const content = getText(req.body.content);
const category = getText(req.body.category);
validateQuestion(title, content, category);
```

app.jsの `express.urlencoded` が本文を読み取るため、`req.body` から値を取り出せます。`getText` は文字列かを確認して前後の空白を取り除きます。`validateQuestion` は `lib/question.js` の6行からの関数です。必須項目・文字数・正しいカテゴリを確認し、失敗したら400のエラーへ進みます。

HTMLのrequiredやmaxlengthも入力を確認しますが、ブラウザの検査を外して送信される可能性があるため、サーバー側の検査が必要です。

### 具体例：入力から保存まで

ここではログインユーザーを「表示名：そら、ID：7」と仮定します。IDは説明用の例で、実際の値はDBが発行します。

| 段階 | 値・動き |
| --- | --- |
| フォーム入力 | タイトル `  Node.jsの課題について  `、内容 `提出方法を教えてください。`、カテゴリ `授業` |
| POST | 同じ `/questions/new` へtitle・content・category・_csrfを送る |
| `getText(req.body.title)` | 前後の空白を除いた `Node.jsの課題について` がtitleに入る |
| `validateQuestion(...)` | 空欄ではなく、文字数とカテゴリも正しいため保存へ進む |
| `res.locals.currentUser` | ログイン情報から `{ id: 7, name: 'そら', ... }` を得る |
| `prisma.question.create` | 入力に加えauthor=`そら`、userId=7、isResolved=falseを保存する |
| 戻り値 `question` | 保存された質問。仮にDBがid=12を付けたとする |
| `res.redirect(303, ...)` | `/questions/12` をGETで開くようにブラウザへ伝える |
| `routes/index.js` 35行 | 質問12をDBから取得し、detail.ejsで表示する |

### 保存部分の変数と意味

```js
const question = await prisma.question.create({
  data: {
    title: title,
    content: content,
    author: user.name,
    category: category,
    userId: user.id,
    isResolved: false
  }
});
```

`prisma` はDBを操作する道具、`question` はQuestionモデル、`create` は1件追加、`data` は保存する内容です。例えば `title: title` の左側はDB項目名、右側は受け取った変数です。左の `question` という変数には保存結果が入ります。

投稿者名・userIdはフォームから信用せず、ログイン情報で決めます。別のユーザー名を送ってなりすますことを防ぐためです。`false` は未解決です。`await` で保存が終わるのを待ってから、結果のIDを使います。

create.jsの27行の303は「次のページはGETで開く」という応答です。POSTの後に詳細表示をGETへ分け、再読み込みで登録リクエストを再送しにくくしています。

## 3. Update：質問を更新する（動画7点）

### ファイルと正確な行番号

| 場所 | 何をするか・なぜ必要か |
| --- | --- |
| `routes/update.js` 8行 | GET `/questions/:id/edit` で編集画面を開く |
| `routes/update.js` 10〜11行 | URLのIDを数値として確認し、現在の質問をDBから探す |
| `routes/update.js` 12行 | 存在する質問で、投稿者本人かを確認する |
| `routes/update.js` 13行 | 現在の質問とカテゴリをedit.ejsへ渡す |
| `views/edit.ejs` 43〜48行 | 同じ質問IDへPOSTするフォームとCSRFを用意する |
| `views/edit.ejs` 72行・116行 | 現在のタイトル・内容を編集欄に入れる |
| `routes/update.js` 17行 | POSTの更新処理を開始する |
| `routes/update.js` 18〜20行 | POSTでも対象の質問と所有者を確認する |
| `routes/update.js` 21〜24行 | 変更後の入力を受け取り、共通の入力検査を行う |
| `routes/update.js` 25〜35行 | whereで対象、dataで変更内容を指定してDB更新する |
| `routes/update.js` 36行 | 更新した質問の詳細へ移動する |
| `routes/update.js` 39行 | ルーターをapp.jsへ渡す |

### GETとPOSTで2回確認する理由

編集画面を表示するGETでは、質問の現在の値を取得し、本人が編集できるかを確認します。質問が見つからなければ404、他人の質問なら403になります。

```js
const id = getId(req.params.id);
const question = await prisma.question.findUnique({ where: { id: id } });
requireOwner(question, res.locals.currentUser);
```

`req.params.id` はURLに埋め込まれたIDです。`getId` は正の整数として使えるかを確認し数値へ変換します。`findUnique` はIDに対応する1件を取得します。

`requireOwner` は質問の `userId` とログインユーザーの `id` を比べる関数です。画面でボタンを隠すことに加え、サーバー側でも拒否するために使います。GETを通さずPOSTだけを直接送れるため、POSTでも再度本人確認が必要です。

### 具体例：質問12のタイトルを変更する

同じユーザー「そら（ID7）」が、自分の質問12を編集する例です。

1. GET `/questions/12/edit` へアクセスする。
2. `req.params.id` の `"12"` を `getId` で数値12にする。
3. `findUnique` で質問12を取り出し、そのuserId=7がログイン中のユーザーID=7と同じか確認する。
4. 現在のタイトル・カテゴリ・内容を編集フォームに表示する。
5. タイトルを `Node.jsの提出期限について`、カテゴリを `その他`、内容を `提出期限を教えてください。` に変更し、POST `/questions/12/edit` を送る。
6. POST側でも質問12の所有者を確認し、変更内容を `req.body` から受け取って検査する。
7. `update` のwhereにid=12・userId=7を指定し、dataに新しい3項目を入れる。
8. 更新完了後、GET `/questions/12` でDBから更新後の値を読み、詳細画面を表示する。

### whereとdataを説明する

```js
await prisma.question.update({
  where: {
    id: id,
    userId: res.locals.currentUser.id
  },
  data: {
    title: title,
    content: content,
    category: category
  }
});
```

`where` は「どの質問を変更するか」です。IDだけでなくuserIdも条件にして、本人の質問だけを対象にします。`data` は「その質問の何をどう変えるか」です。表示名・投稿日時・所有者はここに含まれず維持されます。

`await` が正常に終わると、DBのその行に変更が反映されています。後続の詳細表示では、DBから更新後の値を取得します。編集フォームの値を変えただけではDB更新にはならず、このPOSTのupdateが必要です。

## 4. Delete：質問を削除する（動画6点）

### ファイルと正確な行番号

| 場所 | 何をするか・なぜ必要か |
| --- | --- |
| `views/detail.ejs` 11行・28行 | 投稿者本人だけに操作を表示する |
| `views/detail.ejs` 44行 | 削除先とPOSTを指定し、confirmで誤操作を防ぐ |
| `views/detail.ejs` 45行 | CSRFトークンを送る |
| `views/detail.ejs` 46行 | 削除ボタン |
| `routes/delete.js` 7行 | POST `/questions/:id/delete` の処理を開始する |
| `routes/delete.js` 9〜11行 | URLのIDから質問を取得し、投稿者本人かを確認する |
| `routes/delete.js` 13〜18行 | ID・所有者が一致する質問をDBから削除する |
| `routes/delete.js` 20行 | 一覧へ戻す |
| `routes/delete.js` 23行 | ルーターをapp.jsへ渡す |
| `prisma/schema.prisma` 45行・53行 | questionIdとCascadeで、質問削除時の回答削除を定義する |

### 確認ダイアログと権限確認

削除フォームは質問者本人だけに表示します。フォームの `onsubmit` 内の `confirm(...)` は、ブラウザに確認ダイアログを出します。キャンセルでfalseが返るとフォームを送信しません。

確認ダイアログは誤操作を防ぐものです。サーバーは直接POSTされる可能性もあるため、`requireLogin` と `requireOwner` でも変更を制限します。CSRFもapp.jsで確認します。

### 具体例：自分の質問12を削除する

1. 詳細画面で削除ボタンを押し、確認ダイアログでOKを選ぶ。
2. POST `/questions/12/delete` に `_csrf` を送る。
3. app.jsでCSRFとログイン情報を確認してdelete.jsへ渡す。
4. `getId(req.params.id)` で12を取り出し、`findUnique` で質問12を探す。
5. `requireOwner` で質問のuserIdがログイン中のユーザーID=7と同じかを確認する。
6. `prisma.question.delete` のwhereにid=12・userId=7を指定して削除する。
7. DBのCascadeにより、questionId=12の回答も消える。対応するいいね・通知も連動して消える。
8. 303で `/` の質問一覧へ移動する。削除した質問の詳細には移動しない。

```js
await prisma.question.delete({
  where: {
    id: id,
    userId: res.locals.currentUser.id
  }
});
res.redirect(303, '/');
```

`delete` はwhereに合う1件を削除する操作です。`id` は質問の番号、`userId` は所有者の番号です。存在しない質問は404、他人の質問は403になり、削除に進みません。

### QuestionとAnswer、CascadeとSetNull

質問1件に対して、回答は複数登録できます。Answerの `questionId` がQuestionの `id` を参照して「どの質問の回答か」を表します。

```prisma
question Question @relation(fields: [questionId], references: [id], onDelete: Cascade)
```

`onDelete: Cascade` は、参照先の質問が消えたら対応する回答もDBが連動して消す設定です。今回もその設定をそのまま使い、migrationやDBの構造は変更していません。

回答だけを削除するときは、ベストアンサーの参照に `SetNull` が働き、質問を残してbestAnswerIdを空にします。回答に属するいいね・通知はCascadeで消えます。回答の削除処理自体は引き続きindex.jsにあります。

### CRUDで使う共通関数と変数

| 名前 | 定義・役割 |
| --- | --- |
| `asyncRoute` | `lib/security.js` 5行。非同期処理のエラーをExpressのエラー処理へ渡す |
| `getText` | `lib/security.js` 15行。文字列の確認と前後の空白除去 |
| `getId` | `lib/security.js` 19行。URLの値が正しいIDか確認し数値へ変換 |
| `requireLogin` | `lib/security.js` 26行。ログインしているか確認 |
| `requireOwner` | `lib/security.js` 33行。対象の存在と投稿者本人かを確認 |
| `validateQuestion` | `lib/question.js` 6行。必須項目・文字数・カテゴリを確認 |
| `categories` | `lib/question.js` 4行。3種類のカテゴリの配列 |
| `title` / `content` / `category` | フォームから受け取って検査する値 |
| `user` / `currentUser` | ログイン中のユーザー。名前やIDを使う |
| `id` | 操作する質問のID。ユーザーIDとは別の番号 |
| `question` | DBから取得した質問、またはcreateで保存した結果 |
| `data` | DBへ登録・更新する項目と値をまとめたオブジェクト |
| `where` | DBで操作対象を特定する条件をまとめたオブジェクト |

## 5. 発展機能

### A：ログインとユーザー管理

1. `routes/auth.js` の登録処理で表示名・ログインID・パスワードを検査します。
2. ログインIDを小文字にそろえます。`User.username @unique` によって、同じIDの登録をDBでも防ぎます。
3. `hashPassword` がランダムなソルトとscryptでハッシュを作ります。DBに入れるのは `passwordHash` です。
4. ログイン時は同じソルト・同じ設定で計算し、`timingSafeEqual` でハッシュを比較します。元のパスワードを復元する処理はありません。
5. 成功したら `startLogin` がセッションIDを作り直し、`req.session.userId` を保存します。
6. 次のリクエストでは `app.js` がそのIDからユーザーを取得し、`res.locals.currentUser` に渡します。
7. ログアウトではDBのセッションを破棄し、Cookieを消します。

ソルトはユーザーごとに違うランダム値です。同じパスワードでもハッシュが同じにならないようにします。scryptは通常の文字列ハッシュより計算を重くして、推測の大量試行を難しくします。採用設定は `N=65536, r=8, p=2` です。[OWASPのパスワード保存資料](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt)に掲載された設定の1つです。

`promisify` はNode.jsのコールバック形式の関数を `await` で待てるようにする道具です。暗号処理の詳しい計算式より、入力・ソルト・ハッシュ保存・再計算による比較を説明できることを優先してください。[Node.jsのscrypt資料](https://nodejs.org/docs/latest-v22.x/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback)

### CookieとSessionの違い

Cookieはブラウザが保存してリクエストごとに送る小さな値です。このアプリの `campus.sid` には署名されたセッションIDが入ります。
Sessionはサーバー側のログイン状態です。PostgreSQLの既存 `session` テーブルに `userId` とCSRFトークンなどを保存します。Cookieにパスワードやユーザー情報全体を保存する仕組みではありません。[express-sessionの仕様](https://expressjs.com/en/resources/middleware/session/)

`SESSION_SECRET` はセッションCookieの署名に使う秘密です。パスワードのハッシュ用ソルトとは役割が違います。ローカルの `.env` やRenderの環境変数へ設定し、Gitに登録しません。

Cookieは `httpOnly`、`sameSite: 'lax'` を使い、本番のみ `secure: true` とします。RenderでHTTPS終端の情報を受け取るために本番の `trust proxy` を設定しています。セッションの有効期間は24時間です。

### B：userIdで本人確認する

表示名が同じでも別のユーザーです。名前ではなくDBのIDを比較します。
EJSではボタンを隠し、Expressでは `requireLogin` と `requireOwner` を使います。さらにupdate/deleteの条件にもuserIdを含めます。
既存匿名投稿のuserIdはnullです。誰のアカウントにも勝手に割り当てません。ログイン後も匿名投稿の編集・削除はできません。

### C：ベストアンサー

Questionに `bestAnswerId` を1つ保存します。選択時は質問者本人かを確認し、選択したAnswerの `questionId` が対象の質問IDと一致するかも確認します。別の質問の回答は選べません。
別の回答を選ぶと同じ欄を更新するため、1つの質問に複数の選択は残りません。空文字を送ると解除します。選ばれた回答の削除時はSetNullで参照を空にします。
解決状態 `isResolved` は別の項目です。ベストアンサー選択だけで解決状態を自動変更しません。

### D：いいね

Likeに `userId` と `answerId` を保存します。`@@unique([userId, answerId])` は同じ組み合わせを2件保存させないDBの制約です。
追加時の `createMany(..., skipDuplicates: true)` により、同じ追加リクエストが重なっても1件だけになります。取消時は自分のuserIdとanswerIdの両方で絞って削除します。
「現在の状態を反転」ではなく `action=add/remove` を明示するので、追加ボタンの二重送信が取消に変わることも防ぎます。

### F：通知

回答を保存する際に質問の所有者を取得し、他の人からの回答ならNotificationを作ります。匿名質問と自分自身の回答では通知を作りません。
`$transaction` は複数のDB操作をまとめる仕組みです。途中で失敗したとき、回答だけ保存されて通知が作られない状態を避けます。
通知一覧と未読件数は `userId` で絞ります。既読への変更もIDとuserIdで絞り、他人の通知は404にします。
`isRead` をtrue/falseに保存して既読・未読を管理します。「質問を見る」はPOSTで既読にしてから詳細へ移動します。回答・質問が消えた場合は通知も消えるため、消えた質問への通知を残しません。

### E・G：検索・解決状態

`where` にキーワード・カテゴリ・解決状態をまとめます。キーワードはタイトルまたは内容のどちらかに含まれれば一致します。
`orderBy` は初期状態では投稿日時とIDの降順です。回答件数順では `_count` の降順を先に指定します。
`isResolved` はBoolean型です。trueが解決済み、falseが未解決です。質問者本人だけが双方向に変更できます。

## 6. 安全のための処理を説明する

| 対策 | このアプリでの意味 |
| --- | --- |
| サーバー側の入力検査 | ブラウザのrequiredを外して送っても空欄・不正カテゴリ・長すぎる値を保存しない |
| Prisma | 手作業でユーザー入力をSQLにつなげず、項目としてDBへ渡す |
| EJSの `<%=` | タイトルなどのHTML記号をエスケープする。ユーザー入力に `<%-` を使わない |
| CSRF | セッションとフォームのトークンを比較し、外部からの意図しない変更を拒否する |
| ログイン試行制限 | 同じIPからの失敗を15分で10回までに制限する。成功した試行は除く |
| セッション再生成 | ログインの前後で同じIDを使い続けない |
| エラー画面 | DB接続情報やスタックトレースを画面に出さない |

ヘッダーの `<%- include(...) %>` はアプリが用意したHTML部品を取り込む用途です。ユーザー入力をエスケープせず表示する用途ではありません。

## 7. 理解度確認：まず自分で答える

1. 質問投稿フォームの `action` と、どのファイルのPOST処理が対応しますか？
2. `name="title"` と `id="title"` は何が違いますか？
3. `req.body.title` は何を受け取りますか？
4. HTMLにrequiredがあっても、なぜ `validateQuestion` が必要ですか？
5. `prisma.question.create` のdataには何を入れますか？ 投稿者名はどこから決めますか？
6. 保存後、どのように新しい質問の詳細へ移動しますか？
7. `req.params.id` と `req.body.title` は、それぞれどこから来ますか？
8. 編集画面を表示するときに、なぜ既存の質問をDBから読みますか？
9. updateのwhereとdataの役割を、それぞれ自分の言葉で説明してください。
10. 編集画面のGETで本人確認しても、なぜPOSTでも本人確認しますか？
11. 削除のconfirmとサーバー側の本人確認は、何を防ぐ処理ですか？
12. 質問を消すと回答も消えるのは、どのIDと設定によるものですか？
13. CookieとSessionには、それぞれ何を保存しますか？ パスワードはどう保存しますか？
14. ベストアンサーの回答IDを受け取った後、どんな2つの確認が必要ですか？
15. いいねの重複は何で防ぎ、通知の他人への流出は何で防ぎますか？

## 8. 解答例

1. `/questions/new` にPOSTするフォームと、`routes/create.js` 11行の `router.post('/questions/new', ...)` です。
2. nameは送信する項目の名前、idはラベルなどからHTMLの要素を特定する識別子です。
3. ブラウザが送ったフォームのtitle項目の値です。
4. ブラウザの検査を通さず直接POSTできるため、サーバーでも保存してよい値かを確認します。
5. タイトル・内容・カテゴリ・投稿者名・ユーザーID・未解決状態を渡します。投稿者名はログイン中のユーザー情報から決めます。
6. createの戻り値のquestion.idを使い、303で `/questions/ID` に移動します。
7. params.idはURLの一部、body.titleはPOST本文のフォーム入力です。
8. 現在の内容をフォームに表示し、対象の存在と所有者を確認するためです。
9. whereは対象行の条件、dataはその行に保存する変更内容です。
10. GETを使わずPOSTを直接送ることもできるため、POSTそのものを保護する必要があります。
11. confirmは誤操作、本人確認は権限のない変更を防ぎます。
12. Answer.questionIdがQuestion.idを参照し、その関連にonDelete: Cascadeがあります。
13. Cookieは署名付きセッションID、Sessionはサーバー側のuserIdなどです。パスワードはソルト付きハッシュとしてUserに保存します。
14. 操作する人が質問者か、回答がその質問に属するかです。
15. LikeのuserIdとanswerIdの複合一意制約で重複を防ぎます。通知はログイン中のuserIdで読み取りも更新も絞ります。

## 9. 約5分の動画での説明例

動画は画面で操作した後、その操作に対応するコードを示す順にすると説明しやすくなります。次は自分の言葉へ言い換えるための例です。コード上の行番号に合わせて、意味と理由も示してください。

### 0:00〜0:25：全体の構成

表示：ファイル一覧とapp.jsの84〜87行。

> Campus Q&Aは学生同士で質問と回答を共有するアプリです。画面はEJS、サーバー処理はExpress、DB操作はPrisma、保存先はPostgreSQLです。質問の登録・更新・削除は、それぞれcreate.js・update.js・delete.jsに分け、app.jsから呼び出しています。今回はこの3つの処理を説明します。

### 0:25〜1:55：Create（登録）

操作：自分のアカウントで質問を1件投稿する。表示：new.ejsの35行・59行、create.jsの11〜27行。

> 投稿フォームはactionで送り先、methodでPOSTを指定しています。入力欄のnameがtitleなので、create.jsではreq.body.titleで入力を受け取れます。例えば「Node.jsの課題について」と入力すると、その文字列がtitleに入ります。getTextで前後の空白を除き、validateQuestionで空欄や文字数、カテゴリを確認します。
>
> 投稿者名とユーザーIDはログイン情報から取得します。入力された名前をそのまま信用せず、なりすましを防ぐためです。次にprisma.question.createのdataへ保存内容を渡します。タイトル・内容・カテゴリ・投稿者・ユーザーIDと、未解決を表すfalseをDBに保存します。
>
> awaitで保存が終わるのを待ち、返ってきたquestion.idを使って詳細ページへ移動します。例えばID12ならquestions/12です。303でGETの画面表示に移ります。

### 1:55〜3:25：Update（更新）

操作：自分の質問のタイトル・内容・カテゴリを変更する。表示：update.jsの8〜36行とedit.ejsの43行。

> 編集画面を開くGETでは、URLのidをreq.params.idで受け取ります。例えばquestions/12/editなら12です。getIdで数値として確認し、findUniqueで質問を取得します。requireOwnerでは質問のuserIdとログイン中のIDを比較し、本人だけに編集を許可します。取得した内容をEJSへ渡し、フォームに現在の値を表示します。
>
> 保存ボタンを押すと、同じURLへPOSTします。画面を使わず直接POSTされる可能性もあるので、POSTでも本人確認します。変更内容をreq.bodyから受け取って検査し、prisma.question.updateで保存します。whereは変更対象の条件、dataは変更する内容です。質問IDとユーザーIDが一致する質問だけを更新し、詳細ページへ戻ります。

### 3:25〜4:35：Delete（削除）

操作：練習用の自分の質問と関連回答を使い、確認ダイアログと削除後の一覧を示す。表示：detail.ejsの44行、delete.jsの7〜20行、schema.prismaの53行。

> 削除フォームにはconfirmがあり、削除前に確認メッセージを出します。送信先URLのIDをdelete.jsで受け取り、質問を取得して本人かを確認します。その後prisma.question.deleteを使い、IDとユーザーIDが一致する質問を削除します。削除した詳細は開けないため、一覧へ戻ります。
>
> 回答はquestionIdで質問と関連しています。schema.prismaのonDelete: Cascadeによって、質問を削除すると、その質問の回答もDB側で連動して削除されます。

### 4:35〜5:00：安全性と保存の説明

表示：app.jsの53行、lib/question.jsの6行、lib/security.jsの33行。

> 登録・更新・削除の前に、ログイン情報、必要な入力、本人の権限、CSRFトークンを確認しています。これらは不正な入力や他人の変更を防ぐためです。データはPostgreSQLに保存するので、アプリを再起動しても残ります。

撮影では、先に自分で練習用の質問・回答を用意します。.envや実際のDB接続情報、パスワード、SESSION_SECRETを映さないでください。コードを指しながら「どの値が、どこから来て、どこへ保存されるか」を説明する練習をしてください。

## 10. 分割後のルート一覧と読み方

以下はapp.jsに登録した全19件のルートです。分割前と同じHTTPメソッド・URL・処理を維持しています。

| メソッド | URL | ファイル・開始行 |
| --- | --- | --- |
| GET | `/register` | `routes/auth.js` 13行 |
| POST | `/register` | `routes/auth.js` 14行 |
| GET | `/login` | `routes/auth.js` 33行 |
| POST | `/login` | `routes/auth.js` 34行 |
| POST | `/logout` | `routes/auth.js` 49行 |
| GET | `/questions/new` | `routes/create.js` 7行 |
| POST | `/questions/new` | `routes/create.js` 11行 |
| GET | `/questions/:id/edit` | `routes/update.js` 8行 |
| POST | `/questions/:id/edit` | `routes/update.js` 17行 |
| POST | `/questions/:id/delete` | `routes/delete.js` 7行 |
| GET | `/` | `routes/index.js` 8行 |
| GET | `/questions/:id` | `routes/index.js` 35行 |
| POST | `/questions/:id/answers` | `routes/index.js` 57行 |
| POST | `/answers/:id/delete` | `routes/index.js` 76行 |
| POST | `/questions/:id/status` | `routes/index.js` 85行 |
| POST | `/questions/:id/best-answer` | `routes/index.js` 96行 |
| POST | `/answers/:id/like` | `routes/index.js` 111行 |
| GET | `/notifications` | `routes/index.js` 127行 |
| POST | `/notifications/:id/read` | `routes/index.js` 135行 |

Create・Update・Deleteは別ファイルですが、CSRF・セッションなどの共通処理はapp.jsで実行します。エラーは共通のエラー処理へ渡します。質問以外の回答削除、いいね取消などはindex.jsのままです。

提出版のコードはGitHubのmainブランチを参照してください。公開状況と確認結果はVERIFICATION_REPORT.md、提出物の確認はSUBMISSION.mdにまとめています。

## 11. 動画で示すGitHubリンク

| 内容 | ソースコード |
| --- | --- |
| CreateのPOST | [create.js 11行](https://github.com/T-Sorachi/campus-qa/blob/main/routes/create.js#L11) |
| CreateのDB保存 | [create.js 17行](https://github.com/T-Sorachi/campus-qa/blob/main/routes/create.js#L17) |
| UpdateのPOST | [update.js 17行](https://github.com/T-Sorachi/campus-qa/blob/main/routes/update.js#L17) |
| UpdateのDB更新 | [update.js 25行](https://github.com/T-Sorachi/campus-qa/blob/main/routes/update.js#L25) |
| DeleteのPOST | [delete.js 7行](https://github.com/T-Sorachi/campus-qa/blob/main/routes/delete.js#L7) |
| DeleteのDB削除 | [delete.js 13行](https://github.com/T-Sorachi/campus-qa/blob/main/routes/delete.js#L13) |
| 回答のCascade | [schema.prisma 53行](https://github.com/T-Sorachi/campus-qa/blob/main/prisma/schema.prisma#L53) |
