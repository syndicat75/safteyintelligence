// server/rules.js 의 보안 규칙을 firestore.rules / storage.rules 파일로 출력 (Firebase CLI·에뮬레이터용)
import fs from 'node:fs';
import { FIRESTORE_RULES, STORAGE_RULES } from '../server/rules.js';
fs.writeFileSync('firestore.rules', FIRESTORE_RULES);
fs.writeFileSync('storage.rules', STORAGE_RULES);
console.log('firestore.rules, storage.rules 작성 완료');
