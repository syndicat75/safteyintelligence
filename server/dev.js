// 로컬 실행용: API + 빌드된 화면(dist)을 함께 제공한다. (Vercel에서는 사용하지 않음)
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const main = express();
main.use(app);
main.use(express.static(path.join(root, 'dist'), { index: false }));
main.get('/{*any}', (req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));
const port = Number(process.env.PORT) || 3000;
main.listen(port, () => console.log(`Safety Intelligence: http://localhost:${port}`));
