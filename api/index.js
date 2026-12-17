// Vercel 서버리스 함수 진입점: /api/* 요청은 vercel.json rewrite로 이 함수에 전달된다.
import app from '../server/app.js';

export const config = { maxDuration: 60 };
export default app;
