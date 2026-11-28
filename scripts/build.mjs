import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';

const assets = await Promise.all(
  ['index.html', 'app.css', 'app.js', 'karekod.png'].map(name => readFile('src/' + name))
);
const worker = await readFile('src/worker.js', 'utf8');
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
const [html, css, js, qr] = assets;
const embedded = {
  '/': ['text/html; charset=utf-8', html.toString()],
  '/admin': ['text/html; charset=utf-8', html.toString()],
  '/app.css': ['text/css; charset=utf-8', css.toString()],
  '/app.js': ['text/javascript; charset=utf-8', js.toString()],
  '/karekod.png': ['image/png', qr.toString('base64')]
};
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(embedded) + ';\n' + worker);
