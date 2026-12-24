// 모습 사진 찍기 (눈으로 보는 도구): SHOT_DIR=폴더 npx electron tests/app/entry.js --tool shots
// 물어보기 창의 예시 대답과, 캐릭터마다 꾸미기를 단 모습 (SHOT_CHARS=frog,cat 로 고르기)
const dir = process.env.SHOT_DIR;
if (!dir) throw new Error('SHOT_DIR 에 사진을 넣을 폴더를 적어 줘');
openAsk();
await wait(1500);
const samples = [
  { me: '광합성이 뭐야' },
  {
    text: '광합성은 식물이 햇빛 에너지를 이용해서 이산화탄소와 물로 포도당 같은 양분을 만드는 과정이야. 이 과정에서 산소도 같이 나와서 우리가 숨 쉬는 공기를 만들어 줘. 잎 속 엽록체에 있는 엽록소가 빛을 잡아서 이 일을 해.\n\n과정은 크게 두 단계야:\n• 명반응: 빛을 받아 물을 쪼개고 에너지(ATP, NADPH)를 만들어\n• 암반응(캘빈 회로): 그 에너지로 이산화탄소를 포도당으로 바꿔\n\n시험에 자주 나오는 건 "산소는 물에서 나온다"는 거야!',
    sub: 'Claude가 도와줬어',
    ai: true,
    buttons: [{ label: '광합성 - 위키백과', action: 'link', url: 'https://ko.wikipedia.org/wiki/광합성' }, { label: 'EBS 광합성 정리', action: 'link', url: 'https://www.ebs.co.kr' }],
  },
  { me: '오늘 할 일 알려줘' },
  { text: '남은 할 일이 3개 있어. 18:30에 "수학 학원" 일정이 있어.', sub: '자세한 건 캐릭터 말풍선에 띄웠어' },
  { me: '블랙홀이 뭐야' },
  { text: '블랙홀은 중력이 너무 강해서 빛조차 빠져나올 수 없는 천체야.', sub: '위키백과 「블랙홀」에서 찾았어', buttons: [{ label: '위키백과에서 더 보기', action: 'link', url: 'https://ko.wikipedia.org' }, { label: '네이버', action: 'search', engine: 'naver', query: '블랙홀' }] },
];
await askWin.webContents.executeJavaScript(`(() => { document.getElementById('chips')?.remove(); for (const s of ${JSON.stringify(samples)}) s.me ? addMe(s.me) : addBot(s); return true; })()`);
await wait(800);
const h = await askWin.webContents.executeJavaScript('document.getElementById("log").scrollHeight');
askWin.setSize(ASK_W, Math.min(1400, h + 140));
await wait(800);
fs.writeFileSync(path.join(dir, 'ask-look.png'), (await askWin.webContents.capturePage()).toPNG());
closeAsk();
for (const type of (process.env.SHOT_CHARS || 'cat').split(',')) {
  for (const acc of ['none', ...growth.ITEMS.map((i) => i.id)]) {
    win.webContents.send('character', { kind: '3d', type, accessory: acc === 'none' ? null : acc });
    await wait(1600);
    for (let i = 0; i < 5; i++) await win.webContents.capturePage(); // 화면 밖 창은 캡처가 두 장씩 늦게 나온다
    fs.writeFileSync(path.join(dir, `acc-${type}-${acc}.png`), (await win.webContents.capturePage()).toPNG());
  }
}
