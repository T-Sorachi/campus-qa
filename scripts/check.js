const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ejs = require('ejs');

function checkDirectory(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) checkDirectory(file);
    else if (file.endsWith('.js')) execFileSync(process.execPath, ['--check', file]);
    else if (file.endsWith('.ejs')) ejs.compile(fs.readFileSync(file, 'utf8'), { filename: file });
  }
}
execFileSync(process.execPath, ['--check', 'app.js']);
execFileSync(process.execPath, ['--check', 'bin/www']);
for (const directory of ['routes', 'lib', 'scripts', 'views']) checkDirectory(directory);
console.log('JavaScript・EJSの文法チェック成功');
