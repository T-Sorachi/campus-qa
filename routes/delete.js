const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { asyncRoute, getId, requireLogin, requireOwner } = require('../lib/security');

// Delete：本人確認後に質問を削除。関連データはDBのCascadeで削除する
router.post('/questions/:id/delete', requireLogin, asyncRoute(async function (req, res) {
  // URLのIDで質問を取得し、投稿者本人かを確認する
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  // IDとユーザーIDが一致する質問だけを削除する
  await prisma.question.delete({
    where: {
      id: id,
      userId: res.locals.currentUser.id
    }
  });
  // 削除した質問の詳細は開けないため、一覧へ戻る
  res.redirect(303, '/');
}));

module.exports = router;
