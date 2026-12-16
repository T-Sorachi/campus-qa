
const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');

// ==============================
// 共通設定
// ==============================

const categories = [
  '授業',
  '課外活動',
  'その他'
];

function asyncRoute(fn) {
  return function (req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getText(value) {
  return typeof value === 'string'
    ? value.trim()
    : '';
}

function getId(value) {
  const id = Number(value);

  if (
    !/^[1-9]\d*$/.test(value) ||
    !Number.isInteger(id) ||
    id > 2147483647
  ) {
    throw createError(
      404,
      '指定されたデータが見つかりません。'
    );
  }

  return id;
}

// ==============================
// ① 質問一覧・検索・並べ替え
// ==============================

router.get('/', asyncRoute(async function (req, res) {

  const keyword = getText(req.query.keyword);

  const requestedCategory = getText(req.query.category);

  const category = categories.includes(requestedCategory)
    ? requestedCategory
    : '';

  const requestedStatus = getText(req.query.status);

  const status = ['open', 'resolved'].includes(requestedStatus)
    ? requestedStatus
    : '';

  const sort = req.query.sort === 'answers'
    ? 'answers'
    : 'newest';

  const where = {};

  // キーワード検索
  if (keyword !== '') {
    where.OR = [
      {
        title: {
          contains: keyword,
          mode: 'insensitive'
        }
      },
      {
        content: {
          contains: keyword,
          mode: 'insensitive'
        }
      }
    ];
  }

  // カテゴリによる絞り込み
  if (category !== '') {
    where.category = category;
  }

  // 解決状態による絞り込み
  if (status === 'open') {
    where.isResolved = false;
  }

  if (status === 'resolved') {
    where.isResolved = true;
  }

  // 新着順
  let orderBy = [
    { createdAt: 'desc' },
    { id: 'desc' }
  ];

  // 回答件数が多い順
  if (sort === 'answers') {
    orderBy = [
      {
        answers: {
          _count: 'desc'
        }
      },
      { createdAt: 'desc' },
      { id: 'desc' }
    ];
  }

  // 質問を取得
  const questions = await prisma.question.findMany({
    where: where,
    orderBy: orderBy,
    include: {
      _count: {
        select: {
          answers: true
        }
      }
    }
  });

  // EJSに必要なデータをすべて渡す
  res.render('index', {
    title: '質問一覧',
    questions: questions,
    keyword: keyword,
    category: category,
    categories: categories,
    status: status,
    sort: sort
  });

}));

// ==============================
// ② 質問投稿画面の表示
// ==============================

router.get('/questions/new', function (req, res) {

  res.render('new', {
    title: '質問を投稿する',
    categories: categories
  });

});

// ==============================
// ③ 質問の登録（Create）
// ==============================

router.post('/questions/new', asyncRoute(async function (req, res) {

  const body = req.body || {};

  const title = getText(body.title);
  const content = getText(body.content);
  const author = getText(body.author);
  const category = getText(body.category);

  if (!title || !content || !author || !category) {
    throw createError(
      400,
      'すべての項目を入力してください。'
    );
  }

  if (!categories.includes(category)) {
    throw createError(
      400,
      '正しいカテゴリを選択してください。'
    );
  }

  const question = await prisma.question.create({
    data: {
      title: title,
      content: content,
      author: author,
      category: category,
      isResolved: false
    }
  });

  res.redirect(303, '/questions/' + question.id);

}));

// ==============================
// ④ 質問詳細・回答一覧（Read）
// ==============================

router.get('/questions/:id', asyncRoute(async function (req, res) {

  const id = getId(req.params.id);

  const question = await prisma.question.findUnique({
    where: {
      id: id
    },
    include: {
      answers: {
        orderBy: [
          { createdAt: 'asc' },
          { id: 'asc' }
        ]
      }
    }
  });

  if (!question) {
    throw createError(
      404,
      '質問が見つかりません。'
    );
  }

  res.render('detail', {
    title: question.title,
    question: question
  });

}));

// ==============================
// ⑤ 質問編集画面の表示
// ==============================

router.get('/questions/:id/edit', asyncRoute(async function (req, res) {

  const id = getId(req.params.id);

  const question = await prisma.question.findUnique({
    where: {
      id: id
    }
  });

  if (!question) {
    throw createError(
      404,
      '質問が見つかりません。'
    );
  }

  res.render('edit', {
    title: '質問を編集する',
    question: question,
    categories: categories
  });

}));

// ==============================
// ⑥ 質問の更新（Update）
// ==============================

router.post('/questions/:id/edit', asyncRoute(async function (req, res) {

  const id = getId(req.params.id);
  const body = req.body || {};

  const title = getText(body.title);
  const content = getText(body.content);
  const category = getText(body.category);

  if (!title || !content || !category) {
    throw createError(
      400,
      'すべての項目を入力してください。'
    );
  }

  if (!categories.includes(category)) {
    throw createError(
      400,
      '正しいカテゴリを選択してください。'
    );
  }

  await prisma.question.update({
    where: {
      id: id
    },
    data: {
      title: title,
      content: content,
      category: category
    }
  });

  res.redirect(303, '/questions/' + id);

}));

// ==============================
// ⑦ 質問の削除（Delete）
// ==============================

router.post('/questions/:id/delete', asyncRoute(async function (req, res) {

  const id = getId(req.params.id);

  await prisma.question.delete({
    where: {
      id: id
    }
  });

  // Cascadeにより関連する回答も削除される

  res.redirect(303, '/');

}));

// ==============================
// ⑧ 回答の登録（Create）
// ==============================

router.post('/questions/:id/answers', asyncRoute(async function (req, res) {

  const questionId = getId(req.params.id);
  const body = req.body || {};

  const author = getText(body.author);
  const content = getText(body.content);

  if (!author || !content) {
    throw createError(
      400,
      '回答者名と回答内容を入力してください。'
    );
  }

  await prisma.answer.create({
    data: {
      questionId: questionId,
      author: author,
      content: content
    }
  });

  res.redirect(303, '/questions/' + questionId);

}));

// ==============================
// ⑨ 回答の削除（Delete）
// ==============================

router.post('/answers/:id/delete', asyncRoute(async function (req, res) {

  const id = getId(req.params.id);

  const answer = await prisma.answer.delete({
    where: {
      id: id
    }
  });

  res.redirect(303, '/questions/' + answer.questionId);

}));

// ==============================
// ⑩ 解決状態の変更
// ==============================

router.post('/questions/:id/status', asyncRoute(async function (req, res) {

  const id = getId(req.params.id);
  const body = req.body || {};
  const status = getText(body.status);

  if (status !== 'resolved' && status !== 'open') {
    throw createError(
      400,
      '正しい解決状態を指定してください。'
    );
  }

  await prisma.question.update({
    where: {
      id: id
    },
    data: {
      isResolved: status === 'resolved'
    }
  });

  res.redirect(303, '/questions/' + id);

}));

module.exports = router;
