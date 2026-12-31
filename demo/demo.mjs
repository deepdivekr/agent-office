// 시연판: 지어낸 작업과 결과로 진짜 화면(pages)을 띄운다. 설치하기 전에 모습을 볼 때 쓴다.
//   node demo/demo.mjs [포트]   →  http://127.0.0.1:4712
// 버튼도 눌린다. 워커 대신 여기서 3초쯤 뒤에 적용된 것으로 바꾼다. 채팅도 AI를 부르지 않고 정해 둔 말로 답한다. 시계는 늘 2026-12-24 08:40에서 시작한다.
import { readFileSync } from 'node:fs';
import { desk } from '../chats/desk.mjs';
import { open, pages, report } from '../hub.mjs';
import { tiles as built } from '../office.mjs';
const T0 = Date.parse('2026-12-24T08:40:12+09:00') / 1000,
  up = Date.now() / 1000,
  now = () => Math.floor(T0 + Date.now() / 1000 - up),
  DAY = 86400,
  db = open(':memory:');
const kst = (back, t) => Date.parse(`2026-12-24T${t || '00:00'}:00+09:00`) / 1000 - back * DAY,
  can = ['start', 'stop'];
// log 한 줄 = [며칠 전, 시각, 그 회차에 한 일, 표지]. 시각이 비면 하루를 한 줄로 쓴 것, '…'로 시작하면 아무 일 없던 회차를 접은 것(횟수는 끝의 숫자)
// 물탱크 계기의 모습들: node demo/demo.mjs 4712 siren처럼 고른다(없으면 평소). 값은 지어낸 것이다
const tank = (v, mean, week, alarm = [], more = {}) => ({
  at: T0,
  time: '08:35',
  rest: false,
  note: '',
  alarm,
  items: [
    { name: '지금', v, limit: 90, unit: 'cm' },
    { name: '30분 평균', v: mean, limit: 90, unit: 'cm' },
    { name: '이번 주 넘침', v: week, limit: 3, unit: '회' },
  ],
  ...more,
});
const GAUGE = {
  '': tank(71.6, 69.8, 1),
  near: tank(78.4, 76.9, 2, [['flash', '이번 주 2회 · 한 번 남음']]),
  siren: tank(93.1, 91.7, 1, [['siren', '30분 평균 2회 연속 넘음']]),
  both: tank(93.1, 91.7, 2, [
    ['siren', '30분 평균 2회 연속 넘음'],
    ['flash', '이번 주 2회 · 한 번 남음'],
  ]),
  rest: tank(12.4, 12.9, 1, [], { rest: true, note: '청소 중 · 세지 않음' }),
  old: tank(93.1, 91.7, 2, [['siren', '30분 평균 2회 연속 넘음']], { at: T0 - 3600 }),
};
const JOBS = [
  {
    id: 'stock',
    name: '재고',
    icon: 'storefront',
    h: '#ffa05c',
    cat: 'work',
    what: '남은 물건을 세어 보고',
    next: kst(-1, '08:00'),
    todo: '재고 마감 보고 · 3일째 안 냄',
    acts: [
      {
        id: 'close',
        label: '마감 보고 제출',
        done: '마감 보고를 제출함',
        fields: [{ name: 'day', label: '마감한 날', value: '2026-12-20T15:00', times: ['15:00', '16:00', '18:00'] }],
      },
    ],
    log: [
      [0, '08:00', '마감 보고가 없어서 메신저로 다시 물어봄'],
      [0, '06:00', '상품 126개 수량을 맞춤. 머그컵과 담요는 창고와 달라 남겨 둠'],
      [1, '08:00', '마감 보고를 물어봤는데 답이 없었음'],
      [1, '06:00', '상품 124개 수량을 맞춤'],
      [3, '18:20', '지난주 마감 보고를 받아 저장함'],
    ],
  },
  {
    id: 'tank',
    name: '물탱크',
    icon: 'gauge',
    h: '#58b4ff',
    cat: 'work',
    what: '옥상 물탱크 수위를 지켜봄',
    kind: 'gauge',
    next: kst(0, '09:00'),
    gauge: GAUGE[process.argv[3] ?? ''] ?? GAUGE[''],
    log: [
      [0, '', '새벽에 57cm까지 내려갔다가 78cm로 다시 참'],
      [1, '', '낮 동안 80cm 안팎. 기준 90cm는 넘지 않음'],
      [2, '', '저녁에 86cm까지 올라 밸브를 확인하라고 알림'],
      [3, '', '하루 종일 70cm 근처로 잔잔했음'],
    ],
  },
  {
    id: 'hot',
    name: '뜨는 글',
    icon: 'fire',
    h: '#ff7d66',
    cat: 'news',
    what: '갑자기 뜨는 말을 잡음',
    kind: 'bubbles',
    next: kst(0, '09:00'),
    bubbles: [['폴더블', '+312%'], ['겨울 코트'], ['딸기'], ['숏드라마'], ['전기료']],
    log: [
      [0, '08:00', '폴더블이 하루 새 312% 뛰어 글감으로 보냄'],
      [1, '21:00', '겨울 코트와 전기료가 새로 올라옴'],
      [1, '14:00', '숏드라마가 이틀째 오르는 중이라고 알림'],
      [1, '', '…새로 뜬 것 없음 11번'],
      [2, '10:00', '딸기 축제 검색이 몰려 글감으로 보냄'],
      [2, '', '…새로 뜬 것 없음 14번'],
    ],
  },
  {
    id: 'backup',
    name: '백업',
    icon: 'hard-drives',
    h: '#a8b0c0',
    cat: 'server',
    what: '고친 문서를 새벽에 올림',
    kind: 'number',
    num: { last: '([\\d,]+)개', unit: '개', sub: '새벽에 올림' },
    next: kst(-1, '03:30'),
    log: [
      [0, '03:30', '어제 고친 문서 41개를 올림. 대부분 계약서 폴더'],
      [1, '03:30', '문서 18개를 올림'],
      [2, '03:30', '사진 폴더가 커서 63개를 두 번에 나눠 올림'],
      [3, '03:30', '바뀐 문서가 없어서 그냥 끝냄'],
    ],
  },
  {
    id: 'clips',
    name: '클립 후보',
    icon: 'film-slate',
    h: '#cf92ff',
    cat: 'content',
    what: '퍼지는 영상을 골라 옴',
    kind: 'clips',
    next: kst(-1, '08:30'),
    log: [
      [0, '08:30', '공연 직캠이 가장 많이 퍼져 맨 앞에 둠', ['stage 0:42', 'sea 1:00', 'city 0:35', 'hill 0:58', 'road 0:27']],
      [1, '08:30', '풍경 영상 4개를 고름', ['hill', 'sea']],
      [2, '08:30', '브라우저가 바빠서 이날은 못 찾음'],
      [3, '08:30', '야간 운전 영상 2개만 건짐', ['road', 'city']],
    ],
  },
  {
    id: 'market',
    name: '시장',
    icon: 'trend-up',
    h: '#55d6a4',
    cat: 'invest',
    what: '장이 끝나면 시장을 요약',
    kind: 'news',
    heads: '^━━ (.+?) ━━\\n(.+)$',
    bars: [
      ['코스피', '코스피'],
      ['나스닥', '나스닥'],
      ['반도체', '반도체'],
      ['유가', '유가'],
    ],
    next: kst(0, '16:10'),
    old: '코스피 4,012.33 (+0.97%)\n\n━━ 기관이 9천억 원어치를 사들임 ━━\n외국인은 팔았지만 기관이 더 많이 샀습니다.\n━━ 반도체가 장 끝에 되돌림 ━━\n오전에 빠졌던 큰 회사들이 오후에 올랐습니다.',
    post: '코스피 4,012.33 (+0.97%)\n나스닥 24,310.02 (−1.08%)\n반도체 9,377.10 (−4.57%)\n유가 $82.42 (+2.82%)\n\n━━ 반도체 하루 새 4.6% 급락 ━━\n수출 규제 소식에 큰 회사부터 내렸습니다.\n━━ 코스피는 기관이 사서 반등 ━━\n기관이 9천억 원어치를 샀습니다.\n━━ 유가 이틀째 상승 ━━\n재고가 예상보다 많이 줄었습니다.',
    log: [
      [0, '07:00', '반도체가 4.6% 빠지면서 나스닥도 내렸다고 정리함'],
      [1, '16:10', '기관이 사들여 코스피가 1% 가까이 올랐다고 정리함'],
      [1, '07:00', '유가가 크게 오른 이유 세 가지를 뽑음'],
      [2, '16:10', '거래가 한산해서 짧게 끝냄'],
    ],
  },
  {
    id: 'blog',
    name: '블로그 초안',
    icon: 'note-pencil',
    h: '#ff9fb0',
    cat: 'content',
    what: '자료를 모아 초안을 씀',
    kind: 'paper',
    next: kst(-1, '07:10'),
    title: '자동화를 오래 굴리는 법',
    post: '반복 작업은 만드는 것보다 계속 도는지 아는 것이 어렵습니다. 오류가 나서 멈추면 오히려 쉽습니다. 어려운 것은 오류 없이 결과만 안 오는 날입니다.',
    log: [
      [0, '07:10', '「자동화를 오래 굴리는 법」 초안을 씀'],
      [1, '07:10', '「작은 팀의 회의 줄이기」 초안을 씀'],
      [2, '07:10', '메모가 두 줄뿐이라 쓰지 않고 넘어감'],
      [3, '07:10', '「겨울철 서버 관리」를 쓰다가 자료가 모자라 반만 써 둠'],
    ],
  },
  {
    id: 'news',
    name: '뉴스레터',
    icon: 'newspaper',
    h: '#8794ff',
    cat: 'content',
    what: '구독자에게 소식을 보냄',
    kind: 'number',
    num: { last: '([\\d,]+)명', unit: '명', sub: '13명 늘었어요' },
    next: kst(-1, '07:30'),
    log: [
      [0, '07:30', '새 기능 소개를 1,284명에게 보냄. 절반이 열어 봄'],
      [1, '07:30', '주간 정리를 1,271명에게 보냄'],
      [2, '07:30', '반송된 주소 3개를 목록에서 뺌'],
      [5, '07:30', '독자 질문 모음을 1,266명에게 보냄'],
    ],
  },
  {
    id: 'price',
    name: '가격 추적',
    icon: 'tag',
    h: '#ffc48a',
    cat: 'home',
    what: '사고 싶은 물건 값을 지켜봄',
    long: 48,
    next: kst(0, '09:10'),
    log: [
      [0, '08:10', '모니터가 12% 내려서 바로 알림'],
      [0, '', '…값이 그대로 15번'],
      [1, '19:40', '의자가 다시 원래 값으로 올라감'],
      [1, '11:10', '키보드가 품절돼 목록에서 뺌'],
      [1, '', '…값이 그대로 46번'],
    ],
  },
  {
    id: 'mail',
    name: '메일 분류',
    icon: 'chats-circle',
    h: '#4fd3e2',
    cat: 'work',
    what: '답할 메일만 위로 올림',
    long: 25,
    next: kst(0, '09:00'),
    log: [
      [0, '08:00', '답할 메일 2통을 맨 위로 올림. 하나는 견적 문의'],
      [0, '', '…새 메일 없음 6번'],
      [1, '', '메일 34통을 나눔. 광고 21통은 지울 것으로 보냄'],
    ],
  },
  {
    id: 'home',
    name: '집안일',
    icon: 'piggy-bank',
    h: '#f2a6e0',
    cat: 'home',
    what: '고지서와 택배를 챙김',
    next: kst(0, '10:00'),
    log: [
      [0, '08:20', '전기 요금 고지서를 찾아 48,200원으로 적음'],
      [1, '15:30', '택배가 오늘 저녁에 온다고 알림'],
      [1, '10:00', '월세가 들어온 것을 확인함'],
    ],
  },
  {
    id: 'repo',
    name: '저장소',
    icon: 'terminal-window',
    h: '#b7d65c',
    cat: 'service',
    what: '새 문의와 업데이트를 봄',
    next: kst(0, '09:00'),
    log: [
      [0, '08:00', '설치가 멈춘다는 문의를 급한 것으로 올림'],
      [0, '', '…새 문의 없음 7번'],
      [1, '13:00', '보안 업데이트 하나를 찾아 알림'],
    ],
  },
  {
    id: 'weather',
    name: '날씨 봇',
    icon: 'sun-horizon',
    h: '#ffd08a',
    cat: 'home',
    what: '아침마다 날씨를 알림',
    service: true,
    log: [
      [0, '07:00', '오후에 비가 온다고 우산을 챙기라고 알림'],
      [1, '18:12', '주말 날씨를 묻는 말에 답함'],
      [1, '07:00', '영하 4도라고 알림'],
    ],
  },
  {
    id: 'site',
    name: '사이트',
    icon: 'globe-hemisphere-east',
    h: '#79c7ff',
    cat: 'service',
    what: '사이트 방문을 셈',
    service: true,
    log: [
      [0, '', '방문 312명. 가격 추적 글을 가장 많이 봄'],
      [1, '', '방문 845명. 저녁에 한 번 몰림'],
    ],
  },
  {
    id: 'subs',
    name: '자막',
    icon: 'closed-captioning',
    h: '#ffb1a1',
    cat: 'content',
    what: '영상에 자막을 붙임',
    off: true,
    log: [[11, '20:00', '여행 영상 1편에 자막을 붙임']],
  },
  {
    id: 'meet',
    name: '회의록',
    icon: 'notebook',
    h: '#8fd0c4',
    cat: 'study',
    what: '녹음에서 할 일을 뽑음',
    off: true,
    log: [[12, '17:30', '회의 1건에서 할 일 4개를 뽑음']],
  },
];
export const tiles = JOBS.map(({ id, name, icon, h, cat, what, kind, num, bars, heads }) => ({
  id,
  name,
  icon,
  h,
  cat,
  what,
  kind,
  num,
  bars,
  heads,
  of: ['vm:' + id],
}));
const SAY = { price: '모니터가 12% 내려서 바로 알림', mail: '답할 메일 2통을 맨 위로 올림' };
const isPost = (j, l) => l[3] || (j.post && l === j.log[0]) || (j.old && l === j.log[1]); // 표지나 전문이 있는 회차는 결과물로 보낸다
report(
  db,
  'vm',
  {
    read: ['systemd'],
    jobs: JOBS.map(j => ({
      key: j.id,
      name: j.name,
      project: j.name,
      source: 'systemd',
      place: '서버',
      kind: j.service ? 'service' : 'schedule',
      cadence: '',
      enabled: !j.off,
      ok: true,
      run: kst(j.service ? 40 : 0, '08:00'),
      last_ok: kst(0, '08:00'),
      next: j.next ?? null,
      note: '',
      can,
      todo: j.todo,
      acts: j.acts,
      gauge: j.gauge,
      bubbles: j.bubbles,
      running: j.id === 'price',
      began: j.id === 'price' ? T0 - 12 : null,
      took: j.long,
      runs: j.log
        .filter(l => !isPost(j, l))
        .map(([back, t, x], i) => {
          const m = /^(….*?) (\d+)번$/.exec(x);
          return { at: kst(back, t) + (t ? 0 : 60 + i), ok: 1, n: m ? +m[2] : t ? null : 0, text: m ? m[1] : x };
        }),
    })),
    posts: JOBS.flatMap(j =>
      j.log
        .filter(l => isPost(j, l))
        .map(l => ({
          job: j.id,
          id: `${l[0]}-${l[1]}`,
          at: kst(l[0], l[1]),
          title: j.title ?? l[2],
          line: l[2],
          text: (l === j.log[0] ? j.post : j.old) ?? '',
          pics: l[3]?.map(x => ({ id: x.split(' ')[0], note: x.split(' ')[1] ?? '', url: '' })),
        })),
    ),
  },
  now(),
);
for (const k of ['stage', 'sea', 'city', 'hill', 'road'])
  db.prepare('INSERT INTO pic VALUES(?,?,?)').run(k, now(), readFileSync(new URL(`./covers/${k}.jpg`, import.meta.url)));
// 채팅: 지어낸 대화 여섯. 사진 자리에는 위의 표지를 쓴다
const ago = m => T0 - m * 60,
  pic = (k, name) => ({ id: 'm' + Buffer.from(k.padEnd(10, '_')).toString('hex'), v: 0, name }),
  turn = (who, m, q, a, more) => ({ who, at: ago(m), q, a, err: '', files: [], pics: [], took: 48, on: false, ...more }),
  room = (id, who, sub, title, m, turns, more) => ({
    id,
    who,
    title,
    kind: sub === '창고' || sub === '가격표' ? '가게' : sub ? '프로젝트' : '그 밖',
    sub,
    dir: sub,
    at: ago(m),
    state: '',
    want: [],
    turns,
    ...more,
  });
for (const k of ['sea', 'hill'])
  db.prepare('INSERT INTO shot VALUES(?,?,?,?)').run(pic(k).id, now(), '', readFileSync(new URL(`./covers/${k}.jpg`, import.meta.url)));
const ROOMS = [
  room(
    'd1',
    'codex',
    '블로그',
    '여행 글 표지 고르기',
    6,
    [
      turn(
        'codex',
        31,
        '겨울 바다 글에 쓸 표지를 두 장 그려 줘',
        '두 장을 그렸습니다. 글이 조용한 편이라 색을 줄였습니다.\n\n1. 해 질 녘 바다\n2. 안개 낀 언덕\n\n**어느 쪽으로 할까요?**',
        {
          pics: [pic('sea', '바다.jpg'), pic('hill', '언덕.jpg')],
          took: 95,
          cmds: 2,
        },
      ),
    ],
    { state: 'ask' },
  ),
  room(
    'd2',
    'claude-code',
    '날씨 봇',
    '비 예보가 안 온 까닭 찾기',
    11,
    [
      turn(
        'claude-code',
        14,
        '어제 비가 왔는데 알림이 없었어. 왜 그랬는지 찾아 줘',
        '예보를 받는 주소가 바뀌어서 이틀째 빈 답을 받고 있었습니다. 새 주소로 고쳤고, 봇을 다시 켜야 적용됩니다.',
        {
          files: ['forecast.mjs'],
          cmds: 3,
          steps: [
            ['명령', 'tail -n 40 weather.log'],
            ['', '이틀 전부터 답이 비어 있습니다.'],
            ['고침', 'forecast.mjs'],
          ],
        },
      ),
    ],
    { state: 'want', want: [{ id: '1.0', what: 'systemctl --user restart weather-bot', ok: true }], hear: true },
  ),
  room(
    'd3',
    'codex',
    '사이트',
    '글 목록 느린 것 고치기',
    2,
    [
      turn('codex', 2, '글 목록이 느려. 어디가 느린지 재 보고 고쳐 줘', '', {
        on: true,
        doing: '명령 실행 중\nnode bench/list.mjs --rows 5000',
      }),
    ],
    { state: 'run' },
  ),
  room('d4', 'claude-code', '창고', '재고표에 색 넣기', 70, [
    turn(
      'claude-code',
      82,
      '재고표에서 모자란 줄만 눈에 띄게 해 줘. 코덱스한테 한 번 봐 달라고 하고 정리해 줘',
      '모자란 줄에만 옅은 노랑을 깔았습니다. 색을 못 가리는 사람도 알게 앞에 표시를 하나 더 두었습니다.\n\n**Codex에게 맡김**\n\nstock.html의 표가 색 없이도 읽히는지 봐 줘.',
      { files: ['stock.html'] },
    ),
    turn('codex', 76, 'Codex의 답', '표시가 있어 색 없이도 읽힙니다. 숫자는 오른쪽으로 맞추면 더 빨리 읽힙니다.', { note: true }),
    turn(
      'claude-code',
      74,
      '',
      '| 물건 | 남음 | 기준 |\n|---|---|---|\n| 머그컵 | 4 | 10 |\n| 담요 | 7 | 12 |\n\nCodex 말대로 숫자를 오른쪽으로 맞췄습니다. 지금 모자란 것은 이 둘입니다.',
      { note: true, files: ['stock.html'] },
    ),
  ]),
  room('d5', 'antigravity', '가격표', '모니터 값 석 달 치 정리', 190, [
    turn(
      'antigravity',
      200,
      '모니터 값이 석 달 동안 어떻게 바뀌었는지 짧게 알려 줘',
      '10월 초 41만 원에서 시작해 11월 말에 36만 원까지 내렸고, 지금은 36만 5천 원입니다. 가장 쌌던 날은 11월 27일입니다.',
    ),
  ]),
  room('d6', 'claude-code', '', '영수증 글자 읽기', 1500, [
    turn('claude-code', 1510, '이 영수증에서 날짜랑 합계만 적어 줘', '12월 23일, 합계 48,200원입니다.'),
  ]),
  room('d7', 'claude-code', '블로그', '겨울 여행 글 다듬기', 320, [
    turn('claude-code', 330, '문장이 길어. 반으로 줄여 줘', '1,840자를 960자로 줄였습니다. 숙소 이야기는 뒤로 옮겼습니다.', {
      files: ['winter.md'],
    }),
  ]),
  room('d8', 'antigravity', '창고', '바코드 사진에서 번호 읽기', 900, [
    turn(
      'antigravity',
      905,
      '사진 12장에서 바코드 번호를 읽어 표로 만들어 줘',
      '12장 가운데 11장을 읽었습니다. 7번 사진은 흔들려서 못 읽었습니다.',
      {
        files: ['barcode.csv'],
      },
    ),
  ]),
  room('d9', 'claude-code', '사이트', '방문 수 그래프 넣기', 1200, [
    turn('claude-code', 1212, '첫 화면에 지난 30일 방문 수를 그려 줘', '선 하나로 그렸습니다. 가장 많던 날에만 숫자를 적었습니다.', {
      files: ['index.html'],
    }),
  ]),
  room('d10', 'codex', '', '회의 장소 세 곳 비교', 1700, [
    turn(
      'codex',
      1710,
      '여덟 명이 두 시간 쓸 곳 세 군데만 비교해 줘',
      '값, 거리, 화면이 있는지로 비교했습니다. 역에서 가장 가까운 곳은 두 번째입니다.',
    ),
  ]),
];
const cfg = { chats: true, folders: [], groups: [], machines: [{ id: 'here', name: '내 컴퓨터' }] },
  later = ms => new Promise(r => setTimeout(r, ms));
async function call(name, q, { line } = {}) {
  if (name === 'rooms.mjs')
    return {
      code: 0,
      err: '',
      out: JSON.stringify({
        source: 'chats',
        key: 'chats',
        name: 'AI 대화',
        project: 'AI 대화',
        kind: 'schedule',
        cadence: '부를 때',
        enabled: true,
        can: [],
        does: 'Claude, Codex, Gemini와 나누는 대화입니다. 다른 창에서 나눈 것도 함께 나옵니다.',
        run: ago(2),
        next: null,
        ok: true,
        last_ok: now(),
        note: '',
        rooms: ROOMS,
        kinds: [
          ['가게', ['창고', '가격표']],
          ['프로젝트', []],
          ['그 밖', []],
        ],
        dirs: ['가격표', '날씨 봇', '블로그', '사이트', '창고'],
        quota: {
          'claude-code': [
            ['5시간', 62, T0 + 7800],
            ['이번 주', 38, T0 + 3 * DAY],
          ],
          codex: [['이번 주', 81, T0 + 5 * DAY]],
        },
        runs: [],
      }),
    };
  if (name !== 'reply.mjs') return { code: 0, out: '', err: '' };
  let r = ROOMS.find(r => r.id === q.chat || r.key === q.chat);
  if (!r) ROOMS.unshift((r = room('d' + (ROOMS.length + 1), q.who, q.dir ?? '', q.text.slice(0, 40), 0, [], { key: q.chat })));
  line?.('생각하는 중');
  await later(2500);
  Object.assign(r, { state: '', want: [], at: now() });
  r.turns.push({
    ...turn(
      q.who || r.who,
      0,
      q.text,
      '여기는 시연판이라 진짜 AI를 부르지 않습니다. 설치하고 "채팅 켜줘"라고 하면 이 자리에서 답이 옵니다.',
      { took: 3, qp: (q.pics ?? []).map(p => ({ id: p.id, v: 0, name: '붙인 사진' })) },
    ),
    at: now(),
  });
  return { code: 0, out: '', err: '' };
}
const talks = desk(db, () => cfg, { call, now });
await talks.tick();
const port = Number(process.argv[2]) || 4712,
  page = pages(
    db,
    () => [...tiles, ...built({ cards: [], chats: true })],
    { port, chats: () => true, kick: h => h === 'chat' && talks.serve() },
    now,
  ),
  TURN = [
    ['price', 48],
    ['mail', 25],
  ];
let who = 0,
  began = T0 - 12;
setInterval(() => talks.tick().catch(e => console.error(e.message)), 5000);
setInterval(() => {
  // 워커 흉내: 보고 시각을 새로 찍고, 번갈아 돌리고, 눌린 명령을 조금 뒤에 적용한다
  const n = now(),
    set = (id, on, at) => db.prepare("UPDATE job SET running=?, more=json_set(more,'$.began',?) WHERE id=?").run(on, at, 'vm:' + id);
  db.prepare('UPDATE host SET seen=?').run(n);
  if (process.argv[3] !== 'old') db.prepare("UPDATE job SET more=json_set(more,'$.gauge.at',?) WHERE id='vm:tank'").run(n);
  if (n - began > TURN[who][1]) {
    set(TURN[who][0], 0, null);
    if (n - began > TURN[who][1] + 5) {
      who = 1 - who;
      began = n;
      set(TURN[who][0], 1, n);
    }
  }
  for (const c of db.prepare("SELECT * FROM command WHERE done IS NULL AND verb<>'ask'").all()) {
    const done = (out = '') => db.prepare("UPDATE command SET done=?, result='ok', out=? WHERE id=?").run(n, out, c.id);
    if (n - c.at < 2) continue;
    if (c.verb.startsWith('try:')) {
      done();
      db.prepare('INSERT INTO command(job,verb,at,args) VALUES(?,?,?,?)').run(c.job, 'act:' + c.verb.slice(4), n, c.args);
    } else if (c.verb.startsWith('act:')) {
      db.prepare("UPDATE job SET todo='' WHERE id=?").run(c.job);
      db.prepare('INSERT OR REPLACE INTO run VALUES(?,?,1,null,null,?)').run(c.job, n, '마감 보고를 제출함');
      done();
    } else {
      db.prepare('UPDATE job SET enabled=? WHERE id=?').run(+(c.verb === 'start'), c.job);
      done();
    }
  }
}, 1000);
page.listen(port, '127.0.0.1', () => console.log(`시연판 http://127.0.0.1:${port}`));
