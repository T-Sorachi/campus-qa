# Campus Q&A 学習ガイド

実装したコードを、自分の言葉で説明するための資料です。最初に質問の投稿・編集・削除を動かし、次にコードをたどってください。暗記するより、「この処理がないと何が困るか」を考えると説明しやすくなります。

## 1. アプリの構成

| ファイル・技術 | 役割 |
| --- | --- |
| `bin/www` | HTTPサーバーを起動し、ブラウザからの接続を待つ |
| `app.js` | Express全体の設定。フォームの読み取り、セッション、CSRF、ログイン情報、ルート、エラー画面を順番に準備する |
| `routes/index.js` | 質問・回答のCRUD、検索、解決状態、ベストアンサー、いいね、通知の処理 |
| `routes/auth.js` | アカウント登録、ログイン、ログアウト、ログイン試行回数の制限 |
| `lib/security.js` | 繰り返し使う入力変換、本人確認、パスワードのハッシュ化など |
| `views/*.ejs` | データを埋め込んだHTMLを作るテンプレート |
| `views/partials/header.ejs` | 全ページで使うヘッダー。ログイン状態と通知件数を表示する |
| `public/stylesheets/style.css` | 配色、余白、画面サイズに合わせた表示 |
| `lib/prisma.js` | Prisma Clientを1つ作り、DB操作で共有する |
| `prisma/schema.prisma` | テーブルの項目、関連、一意制約、削除時の動作を定義する |
| `prisma/migrations/` | DB構造を変更するSQLの履歴。適用済みの履歴は書き換えない |
| Prisma | JavaScriptのオブジェクトを使ってDBを安全に操作する道具 |
| PostgreSQL | 質問・回答・ユーザー・通知などを実際に保存するDB |

### GETとPOST

GETはページの表示や検索のためのリクエストです。例：`GET /questions/3` は質問3の詳細を表示します。
POSTは保存・更新・削除などのためのリクエストです。例：`POST /questions/3/edit` は質問3を更新します。POSTにしただけで安全になるわけではなく、ログイン・CSRF・所有者の確認も必要です。

検索フォームの入力はURLのクエリになり `req.query.keyword` などで受け取ります。投稿フォームの入力は本文になり `req.body.title` などで受け取ります。URLの `:id` に対応する値は `req.params.id` です。

### ブラウザからDBまで

```text
ブラウザのフォーム
  → POST（title・content・category・_csrf）
  → app.js（本文の解析、セッション、CSRF確認、ユーザー取得）
  → routes/index.js（ログイン・所有者・入力の確認）
  → Prisma Client（create / findMany / update / delete）
  → PostgreSQL（データを保存・取得）
  → リダイレクト、またはEJSでHTMLを作成
  → ブラウザに表示
```

`async` は待ち時間がある処理を扱う関数、`await` はDB操作などが終わるまで、その関数の次の行へ進まないための書き方です。`asyncRoute` はDB処理中のエラーをExpressのエラー画面へ渡します。

## 2. Create：質問を登録する（動画7点）

### フォームを読む

`views/new.ejs` の35行目付近が質問フォームです。

```html
<form action="/questions/new" method="POST" class="form">
```

- `form` は入力内容をまとめて送る範囲です。
- `action` は送り先です。Expressの同じURLのPOST処理につながります。
- `method="POST"` はPOSTで送る指定です。
- `name="title"` は送るデータの名前で、サーバー側の `req.body.title` に対応します。
- `id` はラベルとの対応やCSSなどで使います。送信する名前は `name` です。
- `required` や `maxlength` はブラウザ側の確認です。直接HTTPリクエストを送る人には効かないため、サーバーでも確認します。
- `_csrf` は、このセッションで開いたフォームからの送信かを確認する隠し項目です。

投稿者名は `currentUser.name` を読み取り専用で表示します。入力された `author` や `userId` を信用せず、サーバーがログイン情報から設定します。

### POST処理を読む

`routes/index.js` の `router.post('/questions/new', ...)` を開きます。

```js
const title = getText(req.body.title);
const content = getText(req.body.content);
const category = getText(req.body.category);
validateQuestion(title, content, category);
const user = res.locals.currentUser;
```

`express.urlencoded` がフォームの本文を読み取るため、`req.body` から取り出せます。`getText` は文字列かを確認して前後の空白を除きます。`validateQuestion` は空欄・文字数・カテゴリの3種類を確認します。失敗したら400のエラーになり、保存へ進みません。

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
res.redirect(303, '/questions/' + question.id);
```

`create` は新しい行の追加です。`data` の左側はDBの項目名、右側は入れる値です。DBが発行したIDを含む結果が `question` に返ります。投稿直後は未解決にします。

`redirect(303, ...)` は「保存が終わったので、この詳細ページをGETで開いてください」という応答です。POSTの結果をそのまま表示するより、再読み込みによる再投稿を避けやすくなります。

自分の言葉で説明する練習：「フォームのnameとreq.bodyの名前が対応しています。空欄を確認し、ログイン中の名前とIDを付けてcreateで保存し、新しいIDの詳細ページへ移動します。」

## 3. Update：質問を更新する（動画7点）

### 最初に編集画面を表示する

`routes/index.js` の `router.get('/questions/:id/edit', ...)` は編集画面の表示です。`req.params.id` を `getId` で数値として確認し、`findUnique` で現在の質問を取得します。

`requireOwner(question, res.locals.currentUser)` は、質問が存在するか、質問の `userId` がログインユーザーの `id` と一致するかを確認します。他人の編集URLを直接開いても403になります。

`views/edit.ejs` の44行目付近には編集フォームがあり、現在の `question.title`、`question.category`、`question.content` を表示します。既存値が入っていることで、修正したいところだけを変えられます。

### 送信後にも本人確認する

`router.post('/questions/:id/edit', ...)` では、GETで確認済みでも再び本人確認します。ブラウザの画面を使わずPOSTだけ送られる可能性があるからです。

```js
const id = getId(req.params.id);
const question = await prisma.question.findUnique({ where: { id: id } });
requireOwner(question, res.locals.currentUser);
```

その後 `req.body` から変更後のタイトル・内容・カテゴリを受け取り、投稿時と同じ `validateQuestion` を使います。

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

`where` は「どの行を更新するか」という条件です。IDだけでなく本人のユーザーIDも指定しています。`data` は「その行の何をどの値へ変えるか」です。投稿者名・投稿日時・所有者は更新対象に含めません。

`await` の終了時点で更新結果がDBへ反映されています。その後、質問詳細をGETで開き直すと、DBから更新後のデータを読み出して表示します。

練習：「編集画面の表示と保存は別のリクエストなので、両方で本人確認します。whereで対象を決め、dataで変更内容を指定します。」

## 4. Delete：質問を削除する（動画6点）

`views/detail.ejs` の44行目付近に削除フォームがあります。質問の所有者だけに表示します。

```html
<form action="/questions/<%= question.id %>/delete" method="POST"
      onsubmit="return confirm('この質問を削除しますか？関連する回答もすべて削除されます。');">
```

`confirm` はブラウザの確認ダイアログです。キャンセルでfalseになると送信をやめます。確認ダイアログは誤操作対策であり、権限確認の代わりではありません。

`router.post('/questions/:id/delete', ...)` で対象のIDを受け取り、DBから質問を取得して `requireOwner` で本人かを確認します。

```js
await prisma.question.delete({
  where: {
    id: id,
    userId: res.locals.currentUser.id
  }
});
res.redirect(303, '/');
```

`delete` は指定した行を削除します。削除した質問の詳細は表示できないため、一覧へ戻ります。

### なぜ回答も消えるのか

`schema.prisma` のAnswerには、質問を示す `questionId` と次の関連があります。

```prisma
question Question @relation(fields: [questionId], references: [id], onDelete: Cascade)
```

質問1件に対して回答は複数あります。各回答の `questionId` が「どの質問の回答か」を表します。
`onDelete: Cascade` は、参照先の質問が消えたら、その質問の回答もDBが連動して消す設定です。JavaScriptで回答を1件ずつ探して消さなくても、取り残された回答を防げます。

回答が消えると、その回答のいいねと通知もCascadeで消えます。一方、ベストアンサーの参照には `onDelete: SetNull` を使います。回答だけが削除されたときに、質問を残して `bestAnswerId` を空にするためです。

練習：「質問と回答はquestionIdで関連しています。質問をdeleteすると、DBに設定したCascadeによって関連する回答も消えます。」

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

1. 質問投稿フォームの `action` とExpressのどの処理が対応しますか？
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

1. `/questions/new` にPOSTするフォームと `router.post('/questions/new', ...)` です。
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

## 9. 約5分の解説動画案

| 時間 | 画面・コード | 説明すること |
| --- | --- | --- |
| 0:00〜0:25 | 質問一覧、ファイル一覧 | Express→Prisma→PostgreSQL、表示はEJSという構成 |
| 0:25〜1:55 | `views/new.ejs` → `routes/index.js` のCreate | nameとreq.bodyの対応、必須チェック、ログイン情報、createのdata、303遷移。実際に1件投稿 |
| 1:55〜3:25 | `views/edit.ejs` → GET/POSTのedit | params.id、findUnique、本人確認、where/data、更新後の表示。実際にタイトルとカテゴリを変更 |
| 3:25〜4:35 | `views/detail.ejs` → delete → `schema.prisma` | 確認ダイアログ、本人確認、delete、questionId、Cascade。関連回答が消えることを示す |
| 4:35〜5:00 | 質問一覧、セキュリティ部分 | 入力・権限・CSRF確認が必要な理由、保存先がDBなので再起動後も残ること |

撮影前に、自分のアカウントで使い捨ての質問と回答を用意します。本番DBの接続文字列、.env、パスワード、SESSION_SECRETを画面に出さないでください。テストに使った他人の投稿は消さず、自分で作った練習データだけを使います。

## 10. GitHubで説明する場所

現在の変更はまだローカルです。下記のGitHubリンクは、後で `feature/auth` をプッシュしてから実装内容と一致します。行番号はコード編集で変わるので、横のURL文字列や関数名も手がかりにしてください。

| 機能 | ファイル・開始行の目安 |
| --- | --- |
| 質問投稿フォーム | [views/new.ejs:35](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/views/new.ejs#L35) |
| 質問Create | [routes/index.js:45](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/index.js#L45) |
| 編集フォーム | [views/edit.ejs:44](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/views/edit.ejs#L44) |
| 編集画面GET | [routes/index.js:87](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/index.js#L87) |
| 質問Update | [routes/index.js:95](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/index.js#L95) |
| 削除フォーム | [views/detail.ejs:44](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/views/detail.ejs#L44) |
| 質問Delete | [routes/index.js:118](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/index.js#L118) |
| 本人確認 requireOwner | [lib/security.js:33](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/lib/security.js#L33) |
| 回答→質問のCascade | [prisma/schema.prisma:53](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/prisma/schema.prisma#L53) |
| 新規登録 | [routes/auth.js:14](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/auth.js#L14) |
| ハッシュ化 hashPassword | [lib/security.js:40](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/lib/security.js#L40) |
| セッション再生成 startLogin | [lib/security.js:53](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/lib/security.js#L53) |
| ベストアンサー | [routes/index.js:170](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/index.js#L170) |
| いいね | [routes/index.js:185](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/index.js#L185) |
| 通知一覧 | [routes/index.js:201](https://github.com/T-Sorachi/campus-qa/blob/feature/auth/routes/index.js#L201) |

まずCreate・Update・Deleteのルートだけを読み、共通関数が出てきたら `lib/security.js` を開くと流れを追いやすくなります。
