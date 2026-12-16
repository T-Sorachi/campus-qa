const { createError } = require('./security');

// 一覧・投稿・編集で同じカテゴリと入力チェックを使う
const categories = ['授業', '課外活動', 'その他'];

function validateQuestion(title, content, category) {
  if (!title || !content || !category) throw createError(400, 'すべての項目を入力してください。');
  if (title.length > 150 || content.length > 10000) throw createError(400, 'タイトルは150文字以内、内容は10000文字以内で入力してください。');
  if (!categories.includes(category)) throw createError(400, '正しいカテゴリを選択してください。');
}

module.exports = { categories, validateQuestion };
