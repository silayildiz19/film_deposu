import { copyFile, mkdir } from 'node:fs/promises';

await mkdir('vercel-static', { recursive: true });
await Promise.all(
  ['index.html', 'app.css', 'app.js', 'karekod.png'].map(filename =>
    copyFile('src/' + filename, 'vercel-static/' + filename)
  )
);
