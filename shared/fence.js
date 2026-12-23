// 4.5-P 외부 자료 경계 봉인: 프롬프트에서 <원문>·<자료> 한 블록으로 감싼 데이터 안에
// 같은 태그(또는 system·instruction 태그)가 들어 있으면 경계를 빠져나가 지시문처럼 보일 수 있다.
// 첫 여는 태그와 마지막 닫는 태그 사이의 태그 모양 문자열만 무력화한다(바깥 지시문은 그대로).
// 여러 블록을 쓰는 업무비서(assistant.js)는 자체 neutral()로 블록마다 처리한다.
const INNER = /<\s*\/?\s*(원문|자료|system|instruction|지시)[^>]*>/gi;
export function sealTags(text, tags = ['원문', '자료']) {
  let s = String(text ?? '');
  for (const tag of tags) {
    const m = new RegExp(`<${tag}(?:\\s[^>]*)?>`).exec(s);
    const close = s.lastIndexOf(`</${tag}>`);
    if (!m || close < m.index) continue;
    const a = m.index + m[0].length;
    s = s.slice(0, a) + s.slice(a, close).replace(INNER, '〈태그 제거〉') + s.slice(close);
  }
  return s;
}
