// 환경변수 이름 해석: Vercel에 이미 등록된 이름을 그대로 쓰기 위해 흔히 쓰는 이름들을 모두 확인한다.
// 값은 서버에서만 읽으며 /api/health 에는 "어떤 이름이 설정되었는지"만 공개한다(값은 절대 공개하지 않음).

const CANDIDATES = {
  serviceAccountJson: ['FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_SERVICE_ACCOUNT_KEY', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_ADMIN_SDK', 'FIREBASE_ADMIN_CREDENTIALS', 'GOOGLE_APPLICATION_CREDENTIALS_JSON', 'GOOGLE_SERVICE_ACCOUNT_KEY'],
  adminProjectId: ['FIREBASE_ADMIN_PROJECT_ID', 'FIREBASE_PROJECT_ID', 'GOOGLE_CLOUD_PROJECT', 'GCLOUD_PROJECT'],
  adminClientEmail: ['FIREBASE_ADMIN_CLIENT_EMAIL', 'FIREBASE_CLIENT_EMAIL', 'GOOGLE_CLIENT_EMAIL'],
  adminPrivateKey: ['FIREBASE_ADMIN_PRIVATE_KEY', 'FIREBASE_PRIVATE_KEY', 'GOOGLE_PRIVATE_KEY'],
  webConfigJson: ['VITE_FIREBASE_CONFIG', 'NEXT_PUBLIC_FIREBASE_CONFIG', 'FIREBASE_CONFIG', 'FIREBASE_WEB_CONFIG'],
  apiKey: ['VITE_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_API_KEY', 'FIREBASE_API_KEY', 'REACT_APP_FIREBASE_API_KEY'],
  authDomain: ['VITE_FIREBASE_AUTH_DOMAIN', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', 'FIREBASE_AUTH_DOMAIN', 'REACT_APP_FIREBASE_AUTH_DOMAIN'],
  projectId: ['VITE_FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'FIREBASE_PROJECT_ID', 'REACT_APP_FIREBASE_PROJECT_ID', 'FIREBASE_ADMIN_PROJECT_ID'],
  storageBucket: ['VITE_FIREBASE_STORAGE_BUCKET', 'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET', 'FIREBASE_STORAGE_BUCKET', 'REACT_APP_FIREBASE_STORAGE_BUCKET'],
  messagingSenderId: ['VITE_FIREBASE_MESSAGING_SENDER_ID', 'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', 'FIREBASE_MESSAGING_SENDER_ID', 'REACT_APP_FIREBASE_MESSAGING_SENDER_ID'],
  appId: ['VITE_FIREBASE_APP_ID', 'NEXT_PUBLIC_FIREBASE_APP_ID', 'FIREBASE_APP_ID', 'REACT_APP_FIREBASE_APP_ID'],
  measurementId: ['VITE_FIREBASE_MEASUREMENT_ID', 'NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID', 'FIREBASE_MEASUREMENT_ID'],
  geminiKey: ['GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GOOGLE_AI_API_KEY', 'GEMINI_KEY', 'GOOGLE_API_KEY'],
  geminiModel: ['GEMINI_MODEL', 'GOOGLE_GEMINI_MODEL'],
  geminiBaseUrl: ['GEMINI_BASE_URL'],
  geminiThinking: ['GEMINI_THINKING'],
  openaiKey: ['OPENAI_API_KEY', 'OPENAI_KEY', 'OPENAI_SECRET_KEY'],
  openaiModel: ['OPENAI_MODEL', 'OPENAI_API_MODEL', 'AI_MODEL'],
  openaiBaseUrl: ['OPENAI_BASE_URL', 'OPENAI_API_BASE'],
  cronSecret: ['CRON_SECRET'],
  // 자동 정보 수집용 공식 API 인증값 (서버에서만 사용, 값은 화면·로그에 노출하지 않음)
  lawOc: ['LAW_API_OC', 'LAW_OC', 'LAW_GO_KR_OC'],
  dataGoKrKey: ['DATA_GO_KR_SERVICE_KEY', 'DATA_GO_KR_API_KEY', 'PUBLIC_DATA_SERVICE_KEY'],
  naverClientId: ['NAVER_CLIENT_ID', 'NAVER_SEARCH_CLIENT_ID'],
  naverClientSecret: ['NAVER_CLIENT_SECRET', 'NAVER_SEARCH_CLIENT_SECRET'],
};

export function pick(kind) {
  for (const name of CANDIDATES[kind]) {
    const v = process.env[name];
    if (v !== undefined && String(v).trim() !== '') return { name, value: String(v).trim() };
  }
  return { name: null, value: '' };
}
export const env = (kind) => pick(kind).value;

function parseJson(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch { /* base64일 수 있음 */ }
  try { return JSON.parse(Buffer.from(s, 'base64').toString('utf8')); } catch { return null; }
}

// 서버(Admin SDK) 자격 증명
export function adminCredentials() {
  const sa = parseJson(env('serviceAccountJson'));
  const projectId = sa?.project_id || env('adminProjectId') || env('projectId') || parseJson(env('webConfigJson'))?.projectId || '';
  const clientEmail = sa?.client_email || env('adminClientEmail');
  let privateKey = sa?.private_key || env('adminPrivateKey');
  if (privateKey) {
    privateKey = privateKey.replace(/^"|"$/g, '').replace(/\\n/g, '\n');
  }
  return { projectId, clientEmail, privateKey };
}

// 브라우저용 Firebase 웹 설정 (공개되어도 되는 값만)
export function webConfig() {
  const j = parseJson(env('webConfigJson')) || {};
  const cfg = {
    apiKey: j.apiKey || env('apiKey'),
    authDomain: j.authDomain || env('authDomain'),
    projectId: j.projectId || env('projectId') || adminCredentials().projectId,
    storageBucket: j.storageBucket || env('storageBucket'),
    messagingSenderId: j.messagingSenderId || env('messagingSenderId'),
    appId: j.appId || env('appId'),
    measurementId: j.measurementId || env('measurementId') || undefined,
  };
  if (!cfg.authDomain && cfg.projectId) cfg.authDomain = `${cfg.projectId}.firebaseapp.com`;
  return cfg;
}

export function storageBucketName() {
  const b = webConfig().storageBucket;
  if (b) return b.replace(/^gs:\/\//, '');
  const p = adminCredentials().projectId;
  return p ? `${p}.firebasestorage.app` : '';
}

// 설정된 환경변수 "이름" 목록 (값 제외)
export function envReport() {
  const out = {};
  for (const kind of Object.keys(CANDIDATES)) out[kind] = CANDIDATES[kind].filter((n) => process.env[n] !== undefined && String(process.env[n]).trim() !== '');
  return out;
}
