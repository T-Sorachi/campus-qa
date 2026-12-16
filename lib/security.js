const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

function asyncRoute(handler) {
  return function (req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
function getText(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}
function getId(value) {
  const id = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isInteger(id) || id > 2147483647) {
    throw createError(404, '指定されたデータが見つかりません。');
  }
  return id;
}
function requireLogin(req, res, next) {
  if (!res.locals.currentUser) {
    if (req.method === 'GET') return res.redirect(303, '/login');
    return next(createError(401, 'ログインしてください。'));
  }
  next();
}
function requireOwner(record, user) {
  if (!record) throw createError(404, '対象の投稿が見つかりません。');
  // 匿名投稿のuserIdはnullのまま。名前が同じでも所有者にはしない
  if (record.userId !== user.id) throw createError(403, '自分の投稿だけ変更できます。');
}

// ソルトを毎回変え、同じパスワードでも別のハッシュにする
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64, { N: 65536, r: 8, p: 2, maxmem: 128 * 1024 * 1024 });
  return 'scrypt$' + salt + '$' + hash.toString('hex');
}
async function verifyPassword(password, passwordHash) {
  const parts = passwordHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) return false;
  const hash = await scrypt(password, parts[1], 64, { N: 65536, r: 8, p: 2, maxmem: 128 * 1024 * 1024 });
  return crypto.timingSafeEqual(hash, Buffer.from(parts[2], 'hex'));
}

// ログイン成功時にセッションIDを作り直し、DB保存後に画面を移動する
async function startLogin(req, userId) {
  await new Promise(function (resolve, reject) {
    req.session.regenerate(function (error) {
      if (error) return reject(error);
      resolve();
    });
  });
  req.session.userId = userId;
  req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  await new Promise(function (resolve, reject) {
    req.session.save(function (error) {
      if (error) return reject(error);
      resolve();
    });
  });
}
module.exports = { asyncRoute, createError, getText, getId, requireLogin, requireOwner, hashPassword, verifyPassword, startLogin };
