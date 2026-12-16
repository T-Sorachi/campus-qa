const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { asyncRoute, getId, requireLogin, requireOwner } = require('../lib/security');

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

module.exports = router;
