// 実際のHTTP・PostgreSQLを使う検証。専用の検証DBだけで実行する
require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const database = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) || !/_(test|verify)/.test(database.pathname)) {
  throw new Error('npm testは名前に_testまたは_verifyを含むローカル検証DBだけで実行できます。');
}
if (process.argv[2] === 'serve') {
  const app = require('../app');
  const server = app.listen(0, '127.0.0.1', function () { process.send(server.address().port); });
  process.on('SIGTERM', function () {
    server.close(async function () {
      await app.locals.sessionStore.close();
      await require('../lib/prisma').$disconnect();
      process.exit(0);
    });
    server.closeAllConnections();
  });
} else {
  const prisma = require('../lib/prisma');
  let child;
  let base;
  let count = 0;
  function check(condition, label) {
    assert.ok(condition, label);
    count += 1;
    console.log('OK ' + count + ' ' + label);
  }
  async function start() {
    child = fork(__filename, ['serve'], { env: { ...process.env, NODE_ENV: 'test' }, silent: true });
    child.stderr.on('data', function (data) { process.stderr.write(data); });
    const [port] = await once(child, 'message');
    base = 'http://127.0.0.1:' + port;
  }
  async function stop() {
    const current = child;
    if (!current) return;
    child = null;
    current.kill('SIGTERM');
    await once(current, 'exit');
  }
  class Browser {
    cookie = '';
    token = '';
    async request(url, data, includeCsrf = true) {
      const options = { redirect: 'manual', headers: { Cookie: this.cookie } };
      if (data !== undefined) {
        options.method = 'POST';
        options.body = new URLSearchParams(data);
        if (includeCsrf) options.body.set('_csrf', this.token);
      }
      const response = await fetch(base + url, options);
      const cookie = response.headers.get('set-cookie');
      if (cookie) this.cookie = cookie.split(';')[0];
      const html = await response.text();
      const token = html.match(/name="_csrf" value="([a-f0-9]+)"/);
      if (token) this.token = token[1];
      return { status: response.status, location: response.headers.get('location'), html: html, cookie: cookie };
    }
    async post(url, data, status = 303) {
      const r = await this.request(url, data);
      check(r.status === status, 'POST ' + url + ' → ' + status);
      return r;
    }
  }
  async function main() {
    const prefix = 'verify_' + Date.now();
    const password = 'LocalVerify!2026';
    const a = new Browser(); const b = new Browser(); const guest = new Browser();
    await start();
    const anonymous = await prisma.question.create({ data: { title: prefix + ' 匿名', content: '既存投稿', author: 'アカウントA', category: 'その他' } });
    const anonAnswer = await prisma.answer.create({ data: { questionId: anonymous.id, content: '匿名回答', author: 'アカウントB' } });
    const reg = await a.request('/register');
    check(reg.status === 200 && reg.cookie.includes('HttpOnly') && reg.cookie.includes('SameSite=Lax'), '登録画面・Cookie保護');
    const preLoginCookie = a.cookie;
    await a.post('/register', { name: 'アカウントA', username: prefix + '_a', password: password });
    check(preLoginCookie !== a.cookie, '登録成功時にセッションIDを更新');
    await a.request('/');
    await b.request('/register');
    await b.post('/register', { name: 'アカウントB', username: prefix + '_b', password: password });
    await b.request('/');
    const userA = await prisma.user.findUnique({ where: { username: prefix + '_a' } });
    const userB = await prisma.user.findUnique({ where: { username: prefix + '_b' } });
    check(userA.passwordHash.startsWith('scrypt$') && userA.passwordHash !== password && userA.passwordHash !== userB.passwordHash, 'パスワードはソルト付きハッシュでDBに保存');
    check(await prisma.session.count() > 0, 'セッションをPostgreSQLに保存');
    await guest.request('/register');
    await guest.post('/register', { name: '重複', username: (prefix + '_a').toUpperCase(), password: password }, 409);
    await guest.post('/register', { name: '', username: 'bad', password: 'short' }, 400);
    await guest.post('/login', { username: prefix + '_a', password: 'wrong-password' }, 401);
    check((await guest.request('/questions/new')).location === '/login', '未ログインの投稿画面を拒否');
    await guest.post('/questions/new', { title: '拒否', content: '内容', category: '授業' }, 401);
    await guest.post('/questions/1/answers', { content: '拒否' }, 401);
    check((await a.request('/questions/new')).html.includes('value="アカウントA" readonly'), '質問フォームの投稿者名');
    await a.post('/questions/new', { title: ' ', content: '内容', category: '授業' }, 400);
    await a.post('/questions/new', { title: 'タイトル', content: '内容', category: '不正' }, 400);
    await a.post('/questions/new', { title: 'x'.repeat(151), content: '内容', category: '授業' }, 400);
    const created = await a.post('/questions/new', { title: prefix + ' <script>alert(1)</script>', content: '検索用UniqueContent', category: '授業', author: 'なりすまし', userId: userB.id });
    const qid = Number(created.location.split('/').pop());
    let question = await prisma.question.findUnique({ where: { id: qid } });
    check(question.author === userA.name && question.userId === userA.id && !question.isResolved, '投稿者なりすましを防ぎ、未解決で保存');
    const detail = await a.request(created.location);
    check(detail.html.includes('&lt;script&gt;') && !detail.html.includes('<script>alert(1)</script>'), 'EJSのXSSエスケープ');
    const otherDetail = await b.request(created.location);
    check(!otherDetail.html.includes('/' + qid + '/edit') && !otherDetail.html.includes('/' + qid + '/delete') && !otherDetail.html.includes('/' + qid + '/status'), '他人の編集・削除・状態変更ボタンを非表示');
    check((await b.request('/questions/' + qid + '/edit')).status === 403, '他人の編集画面への直接アクセスを拒否');
    await b.post('/questions/' + qid + '/edit', { title: '不正', content: '不正', category: '授業' }, 403);
    await b.post('/questions/' + qid + '/delete', {}, 403);
    await b.post('/questions/' + qid + '/status', { status: 'resolved' }, 403);
    await a.post('/questions/' + anonymous.id + '/edit', { title: '不正', content: '不正', category: '授業' }, 403);
    await b.post('/answers/' + anonAnswer.id + '/delete', {}, 403);
    await a.post('/questions/' + qid + '/edit', { title: prefix + ' 更新', content: '検索用UniqueContent', category: '課外活動' });
    const editPage = await a.request('/questions/' + qid + '/edit');
    const editForm = editPage.html.match(new RegExp('<form[^>]*action="/questions/' + qid + '/edit"[^>]*>([\\s\\S]*?)</form>'));
    check(editForm && editForm[1].includes('name="_csrf"'), '編集フォーム自身にCSRFトークンを配置');
    check((await prisma.question.findUnique({ where: { id: qid } })).category === '課外活動', '質問の更新をDBで確認');
    await a.post('/questions/' + qid + '/status', { status: 'resolved' });
    check((await prisma.question.findUnique({ where: { id: qid } })).isResolved, '解決済みをDBに保存');
    check((await guest.request('/?status=resolved&keyword=' + prefix)).html.includes(prefix + ' 更新'), '解決状態で絞り込み');
    await a.post('/questions/' + qid + '/status', { status: 'open' });
    check(!(await prisma.question.findUnique({ where: { id: qid } })).isResolved, '未解決に戻す');
    await b.post('/questions/' + qid + '/answers', { content: '  ' }, 400);
    await b.post('/questions/' + qid + '/answers', { content: 'Bの回答', author: 'なりすまし' });
    let answer = await prisma.answer.findFirst({ where: { questionId: qid }, orderBy: { id: 'desc' } });
    const aid = answer.id;
    check(answer.author === userB.name && answer.userId === userB.id, '回答者はログイン情報から保存');
    const notification = await prisma.notification.findUnique({ where: { answerId: aid } });
    check(notification.userId === userA.id && !notification.isRead, '質問者へ未読通知を作成');
    const notificationPage = await a.request('/notifications');
    check(notificationPage.status === 200 && notificationPage.html.includes(prefix + ' 更新') && notificationPage.html.includes('アカウントB さんが回答しました。'), '通知一覧を表示');
    const aPage = await a.request('/');
    check(aPage.html.includes('notification-count">1<'), 'ヘッダーに未読件数');
    check(!(await b.request('/notifications')).html.includes(prefix + ' 更新'), '他人の通知は表示しない');
    await b.post('/notifications/' + notification.id + '/read', { state: 'read' }, 404);
    check((await b.request('/notifications/' + notification.id)).status === 404, '他人の通知への直接GETを拒否');
    await a.post('/notifications/' + notification.id + '/read', { state: 'read', open: 'yes' });
    check((await prisma.notification.findUnique({ where: { id: notification.id } })).isRead, '通知の既読をDBで確認');
    await a.post('/notifications/' + notification.id + '/read', { state: 'unread' });
    check(!(await prisma.notification.findUnique({ where: { id: notification.id } })).isRead, '通知を未読に戻せる');
    await a.post('/questions/' + qid + '/answers', { content: 'Aの補足' });
    const ownAnswer = await prisma.answer.findFirst({ where: { questionId: qid, userId: userA.id } });
    check(await prisma.notification.count({ where: { questionId: qid } }) === 1, '自分の回答では通知を増やさない');
    await a.post('/answers/' + aid + '/delete', {}, 403);
    await b.post('/answers/' + ownAnswer.id + '/delete', {}, 403);
    check(!(await a.request('/questions/' + qid)).html.includes('action="/answers/' + aid + '/delete"'), '他人の回答削除ボタンを非表示');
    await b.post('/questions/' + qid + '/best-answer', { answerId: aid }, 403);
    await a.post('/questions/' + qid + '/best-answer', { answerId: anonAnswer.id }, 400);
    await a.post('/questions/' + qid + '/best-answer', { answerId: aid });
    check((await prisma.question.findUnique({ where: { id: qid } })).bestAnswerId === aid, 'ベストアンサーを保存');
    check((await a.request('/questions/' + qid)).html.includes('class="best-answer-badge">ベストアンサー'), 'ベストアンサーの表示');
    await a.post('/questions/' + qid + '/best-answer', { answerId: ownAnswer.id });
    check((await prisma.question.findUnique({ where: { id: qid } })).bestAnswerId === ownAnswer.id, 'ベストアンサーを1つだけに変更');
    await a.post('/questions/' + qid + '/best-answer', { answerId: '' });
    check((await prisma.question.findUnique({ where: { id: qid } })).bestAnswerId === null, 'ベストアンサーを解除');
    await a.post('/questions/' + qid + '/best-answer', { answerId: aid });
    await a.post('/answers/' + aid + '/like', { action: 'add' });
    const repeated = await Promise.all([a.request('/answers/' + aid + '/like', { action: 'add' }), a.request('/answers/' + aid + '/like', { action: 'add' })]);
    check(repeated.every(r => r.status === 303) && await prisma.like.count({ where: { answerId: aid } }) === 1, '同時送信でもいいね重複なし');
    let uniqueRejected = false;
    try { await prisma.like.create({ data: { userId: userA.id, answerId: aid } }); } catch (e) { uniqueRejected = e.code === 'P2002'; }
    check(uniqueRejected, 'DBの複合一意制約で重複を拒否');
    await b.post('/answers/' + aid + '/like', { action: 'add' });
    check((await a.request('/questions/' + qid)).html.includes('いいねを取り消す（2）'), 'いいね件数を表示');
    await a.post('/answers/' + aid + '/like', { action: 'remove' });
    await a.post('/answers/' + aid + '/like', { action: 'remove' });
    check(await prisma.like.count({ where: { answerId: aid } }) === 1, '自分のいいねだけ取消');
    check((await guest.request('/?keyword=UniqueContent&category=' + encodeURIComponent('課外活動') + '&status=open')).html.includes(prefix + ' 更新'), '内容検索・カテゴリ・未解決の複合絞り込み');
    check((await guest.request('/?keyword=' + encodeURIComponent(prefix + ' 更新'))).html.includes(prefix + ' 更新'), 'タイトルのキーワード検索');
    check(!(await guest.request('/questions/' + qid)).html.includes('匿名回答'), '別の質問の回答を表示しない');
    check((await a.request('/questions/' + qid)).html.includes('関連する回答もすべて削除されます。'), '質問削除前の確認メッセージを配置');
    check((await guest.request('/?keyword=' + prefix + '_absent')).html.includes('質問が見つかりませんでした'), '検索0件の表示');
    const sorted = await guest.request('/?keyword=' + prefix + '&sort=answers');
    check(sorted.html.indexOf('href="/questions/' + qid + '"') < sorted.html.indexOf('href="/questions/' + anonymous.id + '"'), '回答件数が多い順');
    const newest = await guest.request('/?keyword=' + prefix);
    check(newest.html.indexOf('href="/questions/' + qid + '"') < newest.html.indexOf('href="/questions/' + anonymous.id + '"'), '初期表示の新着順');
    check((await guest.request('/questions/not-a-number')).status === 404 && (await guest.request('/questions/2147483647')).status === 404, '不正・存在しない質問IDの404');
    const missingCsrf = await a.request('/questions/' + qid + '/delete', {}, false);
    check(missingCsrf.status === 403, 'CSRFトークンなしの変更を拒否');
    const oldToken = a.token; a.token = b.token;
    check((await a.request('/questions/' + qid + '/delete', {})).status === 403, '他セッションのCSRFトークンを拒否'); a.token = oldToken;
    const validCookie = a.cookie;
    const modified = new Browser(); modified.cookie = validCookie.slice(0, -1) + 'X';
    check((await modified.request('/questions/new')).location === '/login', '改ざんCookieのログインを拒否');
    await stop(); await start();
    check((await a.request('/questions/new')).status === 200 && a.cookie === validCookie, 'プロセス再起動後もログインを維持');
    question = await prisma.question.findUnique({ where: { id: qid } });
    check(question.bestAnswerId === aid && await prisma.like.count({ where: { answerId: aid } }) === 1, '再起動後もDBデータを維持');
    await b.request('/questions/' + qid);
    await b.post('/answers/' + aid + '/delete', {});
    check((await prisma.question.findUnique({ where: { id: qid } })).bestAnswerId === null, 'ベストアンサー削除時に参照を解除');
    check(await prisma.like.count({ where: { answerId: aid } }) === 0 && await prisma.notification.count({ where: { answerId: aid } }) === 0, '回答削除でいいね・通知も削除');
    await b.post('/questions/' + qid + '/answers', { content: '削除連動テスト' });
    const cascadeAnswer = await prisma.answer.findFirst({ where: { questionId: qid, userId: userB.id } });
    await a.post('/answers/' + cascadeAnswer.id + '/like', { action: 'add' });
    await a.post('/questions/' + qid + '/best-answer', { answerId: cascadeAnswer.id });
    await a.post('/questions/' + qid + '/delete', {});
    check(await prisma.answer.count({ where: { questionId: qid } }) === 0 && await prisma.like.count({ where: { answerId: cascadeAnswer.id } }) === 0 && await prisma.notification.count({ where: { questionId: qid } }) === 0, '質問削除で回答・いいね・通知をCascade削除');
    check((await prisma.question.findUnique({ where: { id: anonymous.id } })).userId === null, '匿名投稿を変更せず保持');
    const stolen = new Browser(); stolen.cookie = a.cookie;
    await a.request('/'); await a.post('/logout', {});
    check((await a.request('/questions/new')).location === '/login', 'ログアウト後は投稿不可');
    check((await stolen.request('/questions/new')).location === '/login', 'ログアウト前のCookieも無効');
    await a.request('/login'); const before = a.cookie;
    await a.post('/login', { username: prefix + '_a', password: password });
    check(a.cookie !== before, 'ログイン成功時にもセッションID更新');
    await a.request('/');
    check((await a.request('/questions/new')).status === 200, 'ログイン成功');
    // 制限検証は最後に行い、ほかの検証への影響を避ける
    const limited = new Browser(); await limited.request('/login');
    let limitedResponse;
    for (let i = 0; i < 11; i++) limitedResponse = await limited.request('/login', { username: '', password: '' });
    check(limitedResponse.status === 429, 'ログイン試行回数制限');
    console.log('PASS: ' + count + ' checks; isolated local PostgreSQL + HTTP');
  }
  main().catch(function (error) { console.error(error); process.exitCode = 1; }).finally(async function () { await stop(); await prisma.$disconnect(); });
}
