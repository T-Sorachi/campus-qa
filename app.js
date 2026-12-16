require('dotenv').config({ quiet: true });
const express = require('express');
const path = require('path');
const crypto = require('node:crypto');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const prisma = require('./lib/prisma');
const { asyncRoute, createError } = require('./lib/security');
const app = express();
const isProduction = process.env.NODE_ENV === 'production';

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRETに32文字以上のランダムな値を設定してください。');
}
if (isProduction) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');
app.use(express.static(path.join(__dirname, 'public')));

// エラー画面でも使える初期値と、基本的なレスポンス設定
app.use(function (req, res, next) {
  res.locals.currentUser = null;
  res.locals.unreadCount = 0;
  res.locals.csrfToken = '';
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// 既存のPostgreSQLのsessionテーブルを使う
const sessionStore = new PgSession({
  conString: process.env.DATABASE_URL,
  tableName: 'session',
  createTableIfMissing: false,
  errorLog: function () { console.error('セッションDBでエラーが発生しました。'); }
});
app.locals.sessionStore = sessionStore;
app.use(session({
  store: sessionStore,
  name: 'campus.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: isProduction, sameSite: 'lax', maxAge: 24 * 60 * 60 * 1000 }
}));

// CSRF対策：セッションの値とフォームの隠し項目が一致した場合だけ変更を許可
app.use(function (req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    const token = req.body && req.body._csrf;
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
        !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(req.session.csrfToken))) {
      return next(createError(403, '送信を確認できませんでした。ページを開き直してください。'));
    }
  }
  next();
});

// 全画面にログイン中のユーザーと未読件数を渡す。パスワードは取得しない
app.use(asyncRoute(async function (req, res, next) {
  if (req.session.userId) {
    const user = await prisma.user.findUnique({
      where: { id: req.session.userId }, select: { id: true, name: true, username: true }
    });
    if (user) {
      res.locals.currentUser = user;
      res.locals.unreadCount = await prisma.notification.count({ where: { userId: user.id, isRead: false } });
    } else {
      delete req.session.userId;
    }
  }
  next();
}));
// 本文の読み取り・セッション・CSRF・ユーザー取得の後に各ルーターへ渡す
app.use('/', require('./routes/auth'));
// /questions/newを/questions/:idより先に登録し、newをIDとして扱わせない
app.use('/', require('./routes/create'));
app.use('/', require('./routes/update'));
app.use('/', require('./routes/delete'));
app.use('/', require('./routes/index'));
app.use(function (req, res, next) { next(createError(404, 'ページが見つかりません。')); });
app.use(function (err, req, res, next) {
  let status = err.status || 500;
  let message = err.message;
  if (err.code === 'P2025' || err.code === 'P2003') {
    status = 404;
    message = '対象の質問または回答が見つかりません。';
  }
  if (status >= 500) {
    // DB接続文字列や入力値をログ・画面に出さない
    console.error('サーバー内部でエラーが発生しました。');
    message = 'サーバーでエラーが発生しました。';
  }
  if (status === 413) message = '送信する内容が大きすぎます。';
  if (status === 400 && err.type === 'entity.parse.failed') message = '送信内容を確認してください。';
  res.status(status).render('error', { title: 'エラー', message: message, error: { status: status, stack: '' } });
});
module.exports = app;
