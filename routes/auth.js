const express = require('express');
const { rateLimit } = require('express-rate-limit');
const prisma = require('../lib/prisma');
const { asyncRoute, createError, getText, hashPassword, verifyPassword, startLogin } = require('../lib/security');
const router = express.Router();

// IPごとに15分で10回まで。成功したリクエストは回数から除く
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
  standardHeaders: 'draft-8', legacyHeaders: false,
  handler: function (req, res, next) { next(createError(429, '試行回数が多すぎます。15分後にお試しください。')); }
});
router.get('/register', function (req, res) { res.render('register', { title: '新規登録' }); });
router.post('/register', authLimiter, asyncRoute(async function (req, res) {
  const name = getText(req.body.name);
  const username = getText(req.body.username).toLowerCase();
  const password = req.body.password;
  if (!name || name.length > 50 || !/^[a-z0-9_]{3,30}$/.test(username) ||
      typeof password !== 'string' || password.trim().length < 8 || password.length > 128) {
    throw createError(400, '表示名は1〜50文字、ログインIDは半角英数字・_で3〜30文字、パスワードは8〜128文字で入力してください。');
  }
  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await prisma.user.create({ data: { name: name, username: username, passwordHash: passwordHash } });
  } catch (error) {
    if (error.code === 'P2002') throw createError(409, 'このログインIDは使用されています。');
    throw error;
  }
  await startLogin(req, user.id);
  res.redirect(303, '/');
}));
router.get('/login', function (req, res) { res.render('login', { title: 'ログイン' }); });
router.post('/login', authLimiter, asyncRoute(async function (req, res) {
  const username = getText(req.body.username).toLowerCase();
  const password = req.body.password;
  if (!/^[a-z0-9_]{3,30}$/.test(username) || typeof password !== 'string' || !password || password.length > 128) {
    throw createError(401, 'ログインIDまたはパスワードが違います。');
  }
  const user = await prisma.user.findUnique({ where: { username: username } });
  // IDが存在しなくてもハッシュ計算を行い、応答時間の差を小さくする
  let storedHash = 'scrypt$' + '0'.repeat(32) + '$' + '0'.repeat(128);
  if (user) storedHash = user.passwordHash;
  const correct = await verifyPassword(password, storedHash);
  if (!user || !correct) throw createError(401, 'ログインIDまたはパスワードが違います。');
  await startLogin(req, user.id);
  res.redirect(303, '/');
}));
router.post('/logout', function (req, res, next) {
  req.session.destroy(function (error) {
    if (error) return next(error);
    res.clearCookie('campus.sid', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    res.redirect(303, '/');
  });
});
module.exports = router;
