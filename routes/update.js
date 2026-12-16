const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { asyncRoute, getText, getId, requireLogin, requireOwner } = require('../lib/security');
const { categories, validateQuestion } = require('../lib/question');

// 編集画面を表示する前に、質問の存在と投稿者本人かを確認する
router.get('/questions/:id/edit', requireLogin, asyncRoute(async function (req, res) {
  // URLのIDで対象の質問を取得する
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  res.render('edit', { title: '質問を編集する', question: question, categories: categories });
}));

// Update：IDで質問を取得→本人確認→入力確認→更新
router.post('/questions/:id/edit', requireLogin, asyncRoute(async function (req, res) {
  // POSTを直接送られた場合に備えて、保存時にも本人確認する
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  // 変更後の入力を受け取り、登録時と同じ基準で確認する
  const title = getText(req.body.title);
  const content = getText(req.body.content);
  const category = getText(req.body.category);
  validateQuestion(title, content, category);
  // whereは更新対象、dataは変更する内容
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
  // 更新した質問の詳細ページへ移動する
  res.redirect(303, '/questions/' + id);
}));

module.exports = router;
