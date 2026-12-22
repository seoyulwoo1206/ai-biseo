// 받침에 맞는 조사 붙이기 (PC·폰 같이 씀): josa('미술', '이야', '야') → '미술이야', josa('제주', '은', '는') → '제주는'
// 괄호와 뒤쪽 기호는 빼고 마지막 글자로 본다. 숫자·로마 숫자는 읽는 소리로 (한국사2 → 이 → '야', 수학Ⅰ → 일 → '이야')
const DIGIT_BATCHIM = new Set(['0', '1', '3', '6', '7', '8', 'Ⅰ', 'Ⅲ', 'Ⅵ', 'Ⅶ', 'Ⅷ']);

function hasBatchim(word) {
  const s = String(word || '').replace(/\s*\([^)]*\)\s*$/, '').replace(/[^0-9A-Za-z가-힣Ⅰ-Ⅻ]+$/, '');
  const c = s.slice(-1);
  if (c >= '가' && c <= '힣') return (c.charCodeAt(0) - 0xac00) % 28 !== 0;
  return DIGIT_BATCHIM.has(c);
}

const josa = (word, withBatchim, without) => `${word}${hasBatchim(word) ? withBatchim : without}`;

module.exports = { josa, hasBatchim };
