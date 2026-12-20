import test from 'node:test';
import assert from 'node:assert/strict';
import { memberEmail, memberId } from '../shared/member.js';
import { publicArticles } from '../server/member.js';

test('가입과 재로그인이 동일한 아이디를 사용한다', () => {
  const email = memberEmail(' Safe_T-01 ');
  assert.equal(email, memberEmail('safe_t-01'));
  assert.equal(memberId({ unregistered: true, provider: 'password', email }), 'safe_t-01');
  for (const id of ['a', 'ab', '_abc', 'a@b.kr', 'a b', 'a'.repeat(31)]) assert.throws(() => memberEmail(id));
});

test('기존 사내 계정, 정지 계정, 일반 이메일 및 Google 가입 절차 유지', () => {
  const account = { unregistered: true, provider: 'password', email: memberEmail('worker') };
  for (const change of [{unregistered:false}, {provider:'google.com'}, {email:'worker@example.org'}, {email:''}])
    assert.equal(memberId({...account, ...change}), null);
  assert.equal(memberId(), null);
});

test('공개용 필드만 반환하고 중복·삭제·예시·내부 자료는 제외한다', () => {
  const url = 'https://www.moel.go.kr/news';
  const row = { data: { title: '자료', sourceId: 1, firstSeenAt: '2026-12-21', collectedAt: '2026-12-21', url, notes: '내부', ai: {} } };
  const changed = data => ({data:{...row.data, ...data}});
  assert.deepEqual(publicArticles([row, row, {...row, demo:true}, {...row, deletedAt:'y'},
    changed({url:'https://private.example.org'}), changed({url:url+'?apiKey=private'}),
    changed({url:'https://moel.go.kr.example.org'}), changed({url:url+'2',status:'제외'}),
    changed({url:url+'3',firstSeenAt:null})]),
    [{title:'자료', date:'2026-12-21', agency:'고용노동부', url}]);
});
