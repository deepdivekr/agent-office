import assert from 'node:assert/strict';
import test from 'node:test';
import { ELSE, FRESH, NO, RAN, YES, denied, row } from '../chats/rooms.mjs';
import { WHERE } from '../chats/apps.mjs';
const now = 1798420000,
  iso = s => new Date((now - s) * 1000).toISOString(),
  say = text => [{ kind: 'text', text }],
  hide = s => s.replace(/sk-\w+/g, '[가림]');
const turn = (ago, more) => ({
  n: 1,
  agent: 'claude-code',
  text: '고쳐 줘',
  began: iso(ago),
  sign: (now - ago + 10) * 1000,
  items: say('됐습니다.'),
  running: false,
  done: true,
  ...more,
});
const of = (turns, wants = null, title = '지붕 고치기', more = {}) =>
  row([{ id: 'a', title, folder: '/x/지붕', turns }], () => wants, hide, now, more);

test('끝난 대화: 정상, 회차와 오간 말', () => {
  const r = of([turn(100, { items: [...say('됐습니다.'), { kind: 'diff', file: '/x/a.js' }, { kind: 'diff', file: '/x/a.js' }] })]),
    c = r.rooms[0];
  assert.equal(r.ok, true);
  assert.equal(r.note, '');
  assert.equal(r.runs[0].text, 'Claude · 지붕 고치기');
  assert.deepEqual([c.id, c.title, c.dir, c.who, c.state, c.want], ['a', '지붕 고치기', '', 'claude-code', '', []]);
  assert.deepEqual(c.turns, [
    {
      who: 'claude-code',
      at: now - 100,
      q: '고쳐 줘',
      a: '됐습니다.',
      err: '',
      files: ['a.js'],
      on: false,
      doing: '',
      took: 10,
      cmds: 0,
      steps: [
        ['고침', 'a.js'],
        ['고침', 'a.js'],
      ],
      qp: [],
      pics: [],
    },
  ]);
});
test('묻고 있으면 못 한 것으로, 하루가 지나면 놓아준다', () => {
  const r = of([turn(4000)], 'It asks: ?');
  assert.equal(r.ok, false);
  assert.equal(r.note, '답을 기다림 · Claude · 지붕 고치기');
  assert.equal(r.last_ok, now - 3990);
  assert.equal(of([turn(90000)], 'It asks: ?').ok, true);
});
test('허락을 기다리면 그 일을 함께 싣는다. 명령을 스스로 실행하는 대화는 기다리지 않는다', () => {
  const t = turn(50, { n: 3, wants: [{}] }),
    blocked = () => [
      { what: 'ls', cmd: 'ls', ok: true },
      { what: 'Edit x', ok: false },
    ],
    r = of([t], null, undefined, { blocked });
  assert.equal(r.note, '허락을 기다림 · Claude · 지붕 고치기');
  assert.deepEqual(r.rooms[0].want, [
    { id: '3.0', what: 'ls', ok: true, web: false },
    { id: '3.1', what: 'Edit x', ok: false, web: false },
  ]);
  assert.deepEqual(of([{ ...t, alone: true }], null, undefined, { blocked }).rooms[0].want, []);
});
test('도는 중: 30분 넘게 조용할 때만 알린다', () => {
  assert.equal(of([turn(600, { running: true })]).ok, true);
  assert.equal(of([turn(600, { running: true })]).running, true);
  assert.match(of([turn(4000, { running: true })]).note, /^조용함 · 6[67]분째 · Claude/);
});
test('열쇠처럼 보이는 글자는 제목과 글과 파일 이름에서 가린다', () => {
  const r = of(
    [turn(100, { text: 'sk-abc 넣어', error: 'bad sk-abc', items: [...say('키 sk-abc\n끝'), { kind: 'diff', file: '/x/sk-abc' }] })],
    null,
    'sk-abc 넣기',
  );
  assert.ok(!JSON.stringify(r).includes('sk-abc'));
  assert.equal(r.rooms[0].turns[0].a, '키 [가림]\n끝');
});
test('실패한 까닭은 사람 말로, 다음에 고를 AI는 마지막으로 답한 AI', () => {
  const c = of([turn(100), turn(50, { n: 2, agent: 'grok-build', error: 'Not signed in. Run: grok login', items: [] })]).rooms[0];
  assert.equal(c.who, 'claude-code');
  assert.equal(c.state, 'cut');
  assert.equal(c.turns[1].err, 'Grok에 로그인되어 있지 않습니다. 이 컴퓨터의 터미널에서 로그인한 뒤 다시 보내 주세요');
});
test('허락하고 돌린 결과는 AI에게만 가고, 화면에는 무엇을 허락하고 거절했는지만 남는다', () => {
  const q = text => of([turn(9, { text })]).rooms[0].turns[0].q;
  assert.equal(q(`${RAN}\n\n$ ls -la\n\n종료 0\n비밀 결과\n\n이 결과를 보고 이어서 해 주세요.`), '허락: ls -la');
  assert.equal(q(`${NO} rm x${ELSE}`), '거절: rm x');
  assert.equal(q(`${YES} 웹에서 찾기: 날씨`), '허락: 웹에서 찾기: 날씨');
  assert.equal(
    q(`여기 고쳐 줘\n\n표시한 곳\n① a.png${WHERE}① /home/x/a.png (붙인 그림 1의 빨간 네모)`),
    '여기 고쳐 줘\n\n표시한 곳\n① a.png',
  ); // 표시한 결과물이 PC의 어디에 있는지도 AI에게만
});
test('빈 폴더 대화, 새 대화의 표, 고를 폴더', () => {
  const r = row(
    [
      { id: 'a', title: 'x', folder: FRESH, turns: [turn(9)] },
      { id: 'b', title: 'y', folder: '/p/roof', turns: [turn(5)] },
    ],
    () => null,
    hide,
    now,
    {
      dirs: [{ dir: '/p/roof', name: '반복 작업' }],
      sort: d => ({ kind: '', sub: '', dir: d === '/p/roof' ? '반복 작업' : '' }),
      made: { n123456: 'a' },
    },
  );
  assert.deepEqual(
    r.rooms.map(c => [c.id, c.key, c.dir]),
    [
      ['b', undefined, '반복 작업'],
      ['a', 'n123456', ''],
    ],
  );
  assert.deepEqual(r.dirs, ['반복 작업']);
});
test('대화가 없어도 줄은 남는다', () => {
  const r = row(
    [],
    () => null,
    s => s,
    now,
  );
  assert.equal(r.ok, true);
  assert.deepEqual([r.runs, r.rooms], [[], []]);
});

const no = (...l) =>
    denied(
      `{"type":"x"}\n${JSON.stringify({ type: 'result', permission_denials: l.map(([tool_name, tool_input]) => ({ tool_name, tool_input })) })}\n`,
      hide,
    ),
  sh = command => no(['Bash', { command }])[0];
test('허락할 수 있는 명령: 화면에 보이는 그대로가 전부일 때만', () => {
  assert.deepEqual(sh(' ls -la\nrm x '), { what: 'ls -la\nrm x', cmd: 'ls -la\nrm x', ok: true });
  for (const c of [
    'echo a‮',
    'echo​ a',
    'echo a',
    'echoㅤa',
    'a\rb',
    'echo \u001b[2K',
    'x'.repeat(1501),
    'curl -H sk-abc',
    '',
    undefined,
  ]) {
    assert.equal(sh(c).ok, false, JSON.stringify(c));
    assert.equal(sh(c).cmd, undefined);
  }
  assert.ok(!sh('curl -H sk-abc').what.includes('sk-abc'));
});
test('웹은 찾기와 그 주소 하나만, 다른 도구는 여기서 허락하지 않는다. 같은 일은 한 번만', () => {
  assert.deepEqual(
    no(
      ['WebSearch', { query: '날씨' }],
      ['WebFetch', { url: 'https://a.example/x?y' }],
      ['Edit', { file_path: '/etc/x' }],
      ['WebSearch', { query: '날씨' }],
    ),
    [
      { what: '웹에서 찾기: 날씨', rule: 'WebSearch', ok: true },
      { what: '웹페이지 읽기: a.example', rule: 'WebFetch(domain:a.example)', ok: true },
      { what: 'Edit /etc/x', ok: false },
    ],
  );
  assert.equal(no(['WebFetch', { url: 'https://가.example/' }])[0].what, `웹페이지 읽기: ${new URL('https://가.example/').hostname}`);
  assert.equal(no(['WebFetch', { url: 'x' }])[0].ok, false);
  assert.deepEqual(denied('', hide), []);
});

test('앱의 대화에 여기서 한 말을 겹친다: 오간 말은 앱의 기록, 여기서는 하는 일·허락·오류만', () => {
  const app = (turns, more) => ({
      id: 'c-A1',
      app: 'Claude',
      who: 'claude-code',
      title: '지붕',
      at: now - 500,
      state: '',
      ask: '',
      want: [],
      held: false,
      turns,
      ...more,
    }),
    rec = (ago, q, a = '앱의 답') => ({ who: 'claude-code', at: now - ago, q, a, err: '', files: [], pics: [], on: false, took: 3 }),
    see = (t, rooms) =>
      row([{ id: 's', app: 'c-A1', title: '지붕', folder: '/x/지붕', turns: [t] }], () => false, hide, now, {
        others: rooms,
        blocked: () => [{ what: 'ls', ok: true }],
      });
  // 도는 중: 기록에 아직 없어도 보인다. 목록은 한 줄이다
  let r = see(turn(20, { running: true, done: false, items: [{ kind: 'did', what: 'x', tool: 'Bash' }], sign: now * 1000 }), [
    app([rec(500, '앞말')]),
  ]);
  assert.equal(r.rooms.length, 1);
  assert.deepEqual(
    [r.rooms[0].state, r.rooms[0].at, r.rooms[0].turns.length, r.rooms[0].turns[1].on, r.rooms[0].turns[1].doing],
    ['run', now - 20, 2, true, '명령 실행 중'],
  );
  // 끝났고 기록에도 올라왔다: 두 번 보이지 않는다
  r = see(turn(100), [app([rec(500, '앞말'), rec(99, '고쳐 줘')])]);
  assert.deepEqual(
    r.rooms[0].turns.map(t => [t.q, t.a]),
    [
      ['앞말', '앱의 답'],
      ['고쳐 줘', '됐습니다.'],
    ],
  );
  assert.ok(r.rooms[0].mine);
  // 허락을 기다림
  const want = turn(100, { n: 4, wants: [{}] });
  r = see(want, [app([rec(99, '고쳐 줘')])]);
  assert.deepEqual([r.rooms[0].state, r.rooms[0].want[0].id, r.ok, r.note], ['want', '4.0', false, '허락을 기다림 · Claude · 지붕']);
  // 그 뒤에 앱에서 또 말했으면 지난 일이다
  r = see(want, [app([rec(99, '고쳐 줘'), rec(30, '앱에서 한 말')])]);
  assert.deepEqual([r.rooms[0].state, r.rooms[0].want, r.ok, r.rooms[0].turns.length], ['', [], true, 2]);
  // 앱의 기록에 없는 오류는 여기서 보탠다
  r = see(turn(100, { done: false, items: [], error: 'thread x already has an active writer' }), [app([rec(500, '앞말')])]);
  assert.match(r.rooms[0].turns[1].err, /지금 다른 Codex 창에 열려 있는 대화/);
  // 사진을 붙인 말, 시각이 43초 어긋난 기록도 같은 말이다. 앞서 붙인 사진도 그대로 보인다
  r = see(turn(100, { pics: ['m1'] }), [app([rec(143, '고쳐 줘\n(그림 1장을 붙임)', '')])]);
  assert.deepEqual(
    r.rooms[0].turns.map(t => [t.q, t.a, t.qp.length]),
    [['고쳐 줘', '됐습니다.', 1]],
  );
  r = row(
    [{ id: 's', app: 'c-A1', title: '지붕', folder: '/x/지붕', turns: [turn(200, { pics: ['m1'] }), turn(100, { text: '하나 더' })] }],
    () => false,
    hide,
    now,
    {
      others: [app([rec(199, '고쳐 줘\n(그림 1장을 붙임)'), rec(99, '하나 더')])],
    },
  );
  assert.deepEqual(
    r.rooms[0].turns.map(t => [t.q, t.qp?.length ?? 0]),
    [
      ['고쳐 줘', 1],
      ['하나 더', 0],
    ],
  );
  // 허락하고 돌린 결과 전체는 앱의 기록에서 읽어도 한 줄로
  r = row([], () => false, hide, now, { others: [app([rec(50, `${RAN}\n\n$ ls -l\n\n종료 0\n비밀`)])] });
  assert.equal(r.rooms[0].turns[0].q, '허락: ls -l');
});
