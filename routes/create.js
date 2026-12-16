const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { asyncRoute, getText, requireLogin } = require('../lib/security');
const { categories, validateQuestion } = require('../lib/question');

router.get('/questions/new', requireLogin, function (req, res) {
  res.render('new', { title: '質問を投稿する', categories: categories });
});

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

module.exports = router;
