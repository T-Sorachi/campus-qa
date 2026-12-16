const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { asyncRoute, getText, getId, requireLogin, requireOwner } = require('../lib/security');
const { categories, validateQuestion } = require('../lib/question');

router.get('/questions/:id/edit', requireLogin, asyncRoute(async function (req, res) {
  const id = getId(req.params.id);
  const question = await prisma.question.findUnique({ where: { id: id } });
  requireOwner(question, res.locals.currentUser);
  res.render('edit', { title: '質問を編集する', question: question, categories: categories });
}));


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

module.exports = router;
