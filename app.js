
require('dotenv').config();

const express = require('express');
const path = require('path');
const logger = require('morgan');

const indexRouter = require('./routes/index');

const app = express();

// ==============================
// EJSの設定
// ==============================

app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

// ==============================
// 基本設定
// ==============================

app.use(logger('dev'));

app.use(express.json());

app.use(express.urlencoded({
  extended: false,
  limit: '100kb'
}));

app.use(express.static(
  path.join(__dirname, 'public')
));

// ==============================
// ルーティング
// ==============================

app.use('/', indexRouter);

// ==============================
// 存在しないページへのアクセス
// ==============================

app.use(function (req, res, next) {
  const error = new Error('ページが見つかりません。');
  error.status = 404;
  next(error);
});

// ==============================
// エラー処理
// ==============================

app.use(function (err, req, res, next) {

  let status = err.status || 500;
  let message = err.message;

  // 存在しないデータを操作した場合
  if (err.code === 'P2025' || err.code === 'P2003') {
    status = 404;
    message = '対象の質問または回答が見つかりません。';
  }

  // サーバー内部でエラーが発生した場合
  if (status >= 500) {
    console.error(err);
    message = 'サーバーでエラーが発生しました。';
  }

  res.status(status);

  res.render('error', {
    title: 'エラー',
    message: message,
    error: {
      status: status,
      stack: ''
    }
  });

});

module.exports = app;
