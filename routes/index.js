const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { asyncRoute, createError, getText, getId, requireLogin, requireOwner } = require('../lib/security');
const categories = ['授業', '課外活動', 'その他'];

function validateQuestion(title, content, category) {
  if (!title || !content || !category) throw createError(400, 'すべての項目を入力してください。');
  if (title.length > 150 || content.length > 10000) throw createError(400, 'タイトルは150文字以内、内容は10000文字以内で入力してください。');
  if (!categories.includes(category)) throw createError(400, '正しいカテゴリを選択してください。');
}

// 質問一覧：検索条件をwhere、並び順をorderByにまとめる
router.get('/', asyncRoute(async function (req, res) {
  const keyword = getText(req.query.keyword);
  let category = getText(req.query.category);
  if (!categories.includes(category)) category = '';
  let status = getText(req.query.status);
  if (status !== 'open' && status !== 'resolved') status = '';
  let sort = 'newest';
  if (req.query.sort === 'answers') sort = 'answers';
  const where = {};
  if (keyword) {
    where.OR = [
      { title: { contains: keyword, mode: 'insensitive' } },
      { content: { contains: keyword, mode: 'insensitive' } }
    ];
  }
  if (category) where.category = category;
  if (status === 'open') where.isResolved = false;
  if (status === 'resolved') where.isResolved = true;
  let orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
  if (sort === 'answers') orderBy = [{ answers: { _count: 'desc' } }, { createdAt: 'desc' }, { id: 'desc' }];
  const questions = await prisma.question.findMany({
    where: where, orderBy: orderBy, include: { _count: { select: { answers: true } } }
  });
  res.render('index', { title: '質問一覧', questions: questions, keyword: keyword, category: category, categories: categories, status: status, sort: sort });
}));

router.get('/questions/new', requireLogin, function (req, res) {
  res.render('new', { title: '質問を投稿する', categories: categories });
});

// Create：フォーム入力を確認し、ログイン中のユーザー名とIDで保存する
router.post('/questions/new', requireLogin, asyncRoute(async function (req, res) {
  const title = getText(req.body.title);
  const content = getText(req.body.content);
  const category = getText(req.body.category);
  validateQuestion(title, content, category);
  const user = res.locals.currentUser;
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
}));

// Read：この質問に属する回答と、いいね件数を取得する
router.get('/questions/:id', asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({
    where: { id: id },
    include: {
      answers: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { _count: { select: { likes: true } } }
      }
    }
  });
  if (!question) throw createError(404, '質問が見つかりません。');
  let likedAnswerIds = [];
  if (res.locals.currentUser) {
    const likes = await prisma.like.findMany({
      where: { userId: res.locals.currentUser.id, answer: { questionId: id } }, select: { answerId: true }
    });
    for (const like of likes) likedAnswerIds.push(like.answerId);
  }
  res.render('detail', { title: question.title, question: question, likedAnswerIds: likedAnswerIds });
}));

router.get('/questions/:id/edit', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  res.render('edit', { title: '質問を編集する', question: question, categories: categories });
}));

// Update：IDで質問を取得→本人確認→入力確認→更新
router.post('/questions/:id/edit', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  const title = getText(req.body.title);
  const content = getText(req.body.content);
  const category = getText(req.body.category);
  validateQuestion(title, content, category);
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
  res.redirect(303, '/questions/' + id);
}));

// Delete：本人確認後に質問を削除。関連データはDBのCascadeで削除する
router.post('/questions/:id/delete', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  await prisma.question.delete({
    where: {
      id: id,
      userId: res.locals.currentUser.id
    }
  });
  res.redirect(303, '/');
}));

router.post('/questions/:id/answers', requireLogin, asyncRoute(async function (req, res) {
  const questionId = getId(req.params.id);
  const content = getText(req.body.content);
  if (!content || content.length > 10000) throw createError(400, '回答内容は1〜10000文字で入力してください。');
  const user = res.locals.currentUser;
  // 回答と通知を一緒に保存し、片方だけが残ることを防ぐ
  await prisma.$transaction(async function (tx) {
    const question = await tx.question.findUnique({ where: { id: questionId } });
    if (!question) throw createError(404, '質問が見つかりません。');
    const answer = await tx.answer.create({
      data: { questionId: questionId, content: content, author: user.name, userId: user.id }
    });
    if (question.userId && question.userId !== user.id) {
      await tx.notification.create({ data: { userId: question.userId, questionId: questionId, answerId: answer.id } });
    }
  });
  res.redirect(303, '/questions/' + questionId);
}));

router.post('/answers/:id/delete', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const answer = await prisma.answer.findUnique({ where: { id: id } });
  requireOwner(answer, res.locals.currentUser);
  await prisma.answer.delete({ where: { id: id, userId: res.locals.currentUser.id } });
  // ベストアンサーへの参照はSetNull、いいね・通知はCascadeで処理される
  res.redirect(303, '/questions/' + answer.questionId);
}));

router.post('/questions/:id/status', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  const status = getText(req.body.status);
  if (status !== 'open' && status !== 'resolved') throw createError(400, '正しい解決状態を指定してください。');
  await prisma.question.update({ where: { id: id, userId: res.locals.currentUser.id }, data: { isResolved: status === 'resolved' } });
  res.redirect(303, '/questions/' + id);
}));

// ベストアンサーは質問の1つの欄に保存するため、複数にはならない
router.post('/questions/:id/best-answer', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  let answerId = null;
  if (req.body.answerId !== '') {
    answerId = getId(req.body.answerId);
    const answer = await prisma.answer.findUnique({ where: { id: answerId } });
    if (!answer || answer.questionId !== id) throw createError(400, 'この質問の回答を選択してください。');
  }
  await prisma.question.update({ where: { id: id, userId: res.locals.currentUser.id }, data: { bestAnswerId: answerId } });
  res.redirect(303, '/questions/' + id);
}));

// 明示的に「追加」「取消」を送る。同じ追加を繰り返しても1件のまま
router.post('/answers/:id/like', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const answer = await prisma.answer.findUnique({ where: { id: id } });
  if (!answer) throw createError(404, '回答が見つかりません。');
  const userId = res.locals.currentUser.id;
  const action = getText(req.body.action);
  if (action === 'add') {
    await prisma.like.createMany({ data: [{ userId: userId, answerId: id }], skipDuplicates: true });
  } else if (action === 'remove') {
    await prisma.like.deleteMany({ where: { userId: userId, answerId: id } });
  } else {
    throw createError(400, '正しいいいね操作を指定してください。');
  }
  res.redirect(303, '/questions/' + answer.questionId + '#answer-' + id);
}));

router.get('/notifications', requireLogin, asyncRoute(async function (req, res) {
  const notifications = await prisma.notification.findMany({
    where: { userId: res.locals.currentUser.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { question: { select: { title: true } }, answer: { select: { author: true } } }
  });
  res.render('notifications', { title: '通知', notifications: notifications });
}));

router.post('/notifications/:id/read', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const userId = res.locals.currentUser.id;
  const notification = await prisma.notification.findFirst({ where: { id: id, userId: userId } });
  if (!notification) throw createError(404, '通知が見つかりません。');
  const state = getText(req.body.state);
  if (state !== 'read' && state !== 'unread') throw createError(400, '正しい既読状態を指定してください。');
  await prisma.notification.update({ where: { id: id, userId: userId }, data: { isRead: state === 'read' } });
  if (req.body.open === 'yes') return res.redirect(303, '/questions/' + notification.questionId);
  res.redirect(303, '/notifications');
}));
module.exports = router;
