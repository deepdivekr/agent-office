// 채팅 화면과 창구. AI 자리에는 가짜(call)를 놓는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
process.env.TZ = 'Asia/Seoul';
const STATE = mkdtempSync(join(tmpdir(), 'chat-'));
process.env.AGENT_OFFICE_HOME = STATE;
const { command, open, pages, report } = await import('../hub.mjs'),
  { ASSETS, markdown } = await import('../page.mjs'),
  { desk } = await import('../chats/desk.mjs'),
  { pack } = await import('../chats/media.mjs'),
  { shot } = await import('../chats/apps.mjs');
const TILE = {
    id: 'ai-chats',
    name: 'AI 대화',
    what: 'AI와 나누는 대화',
    cat: 'etc',
    icon: 'chats-circle',
    kind: 'rooms',
    of: ['here:chats'],
  },
  KEY = 'k'.repeat(32),
  Q = o => new URLSearchParams(o),
  JPG = Buffer.from([255, 216, 255, 1]);
test.after(() => rmSync(STATE, { recursive: true, force: true }));

// 화면 하나를 띄운다. lock이 비면 채팅을 끈 것
async function office({ lock = KEY, tiles = [TILE], now = 1798420000 } = {}) {
  const o = { now, db: open(':memory:'), kicked: [] },
    s = pages(
      o.db,
      () => tiles,
      { port: 0, key: () => lock, owner: 'me@x', kick: h => o.kicked.push(h) },
      () => o.now,
    ),
    far = { 'tailscale-user-login': 'me@x', 'x-forwarded-host': 'pc.example' }; // 포트를 고르지 않으려고 Tailscale로 온 것처럼 부른다
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${s.address().port}`;
  o.close = () => s.close();
  o.get = (p, more) => fetch(u + p, { headers: { ...far, ...more }, redirect: 'manual' });
  o.see = async q => (await (await o.get(`/chat?${Q({ o: 'ai-chats', ...q })}`)).text()).split('id="sheet"')[1];
  o.list = async () => (await (await o.get('/chat')).text()).split('id="chats"')[1].split('</main>')[0];
  o.post = (f, path = '/ask') =>
    fetch(u + path, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...far, origin: 'https://pc.example', referer: `${u}/chat?${Q({ o: 'ai-chats', c: f.chat ?? '' })}` },
      body: Buffer.isBuffer(f)
        ? f
        : new URLSearchParams([['tile', 'ai-chats'], ...Object.entries(f).flatMap(([k, v]) => [v].flat().map(x => [k, x]))]),
    });
  o.asks = () =>
    o.db
      .prepare("SELECT * FROM command WHERE verb='ask' ORDER BY id")
      .all()
      .map(c => ({ ...c, args: JSON.parse(c.args) }));
  o.load = (rooms, more) => report(o.db, 'here', { jobs: [chats(rooms, more)], read: ['chats'] }, o.now);
  return o;
}
const chats = (rooms, more) => ({
    source: 'chats',
    key: 'chats',
    name: 'AI 대화',
    project: 'AI 대화',
    place: '내 컴퓨터',
    kind: 'schedule',
    cadence: '부를 때',
    enabled: true,
    can: [],
    run: 1798419000,
    next: null,
    ok: true,
    last_ok: 1798419000,
    note: '',
    rooms,
    kinds: [
      ['집', ['지붕']],
      ['프로젝트', []],
      ['그 밖', []],
    ],
    dirs: ['지붕', '블로그'],
    runs: [],
    ...more,
  }),
  turn = o => ({ who: 'claude-code', at: 1798419900, q: '지붕 봐 줘', a: '봤습니다', err: '', files: [], pics: [], on: false, ...o }),
  room = (id, o) => ({
    id,
    title: '제목 ' + id,
    kind: '집',
    sub: '지붕',
    dir: '지붕',
    who: 'claude-code',
    at: 1798419940,
    state: '',
    want: [],
    turns: [turn({ who: o?.who ?? 'claude-code' })],
    ...o,
  });

test('열쇠: 채팅을 켜면 열쇠가 든 주소로 한 번 들어온 브라우저에만 열린다', async () => {
  const { request } = await import('node:http'),
    db = open(':memory:');
  let lock = KEY;
  const s = pages(db, () => [], { port: 45873, key: () => lock });
  await new Promise(r => s.listen(45873, '127.0.0.1', r));
  const go = (path, headers = {}, method = 'GET') =>
    new Promise(ok =>
      request({ port: 45873, host: '127.0.0.1', path, method, headers: { host: '127.0.0.1:45873', ...headers } }, r => {
        let b = '';
        r.on('data', x => (b += x)).on('end', () => ok({ code: r.statusCode, h: r.headers, b }));
      }).end(),
    );
  try {
    const shut = await go('/');
    assert.equal(shut.code, 403);
    assert.match(shut.b, /Agent Office 화면 열어 줘/);
    assert.ok(!shut.b.includes(KEY));
    for (const p of ['/chat', '/sheets', '/?key=x', '/clip/m' + 'a'.repeat(20), '/pic/1']) assert.equal((await go(p)).code, 403, p);
    assert.equal((await go('/ask', { origin: 'http://127.0.0.1:45873' }, 'POST')).code, 403);
    assert.equal((await go('/app.css')).code, 200); // 알리는 한 장의 모양
    const r = await go('/chat?key=' + KEY);
    assert.deepEqual([r.code, r.h.location], [303, '/chat']);
    assert.match(r.h['set-cookie'][0], new RegExp(`^office-45873=${KEY}; .*HttpOnly; SameSite=Lax$`));
    assert.equal((await go('/', { cookie: `a=1; office-45873=${KEY}` })).code, 200);
    assert.equal((await go('/', { cookie: 'office-45873=other' })).code, 403);
    lock = '';
    const off = await go('/');
    assert.equal(off.code, 200);
    assert.ok(!off.b.includes('href="/chat"'));
    for (const p of ['/ask', '/photo']) assert.equal((await go(p, { origin: 'http://127.0.0.1:45873' }, 'POST')).code, 404, p);
  } finally {
    s.close();
  }
});
test('목록과 대화: 묶음대로, 나를 기다리는 것이 위. 막힌 명령은 전부 보인 채 허락과 거절로', async () => {
  const o = await office();
  try {
    assert.match(await (await o.get('/chat')).text(), /<title>채팅 · Agent Office/); // 보고가 오기 전에도 열린다
    o.load(
      [
        room('c1', { turns: [turn({ a: '봤습니다\n```\nls <a>\n```', files: ['a.txt'] })] }),
        room('c2', {
          who: 'codex',
          title: '<b>기다림</b>',
          at: 1798417000,
          state: 'want',
          want: [
            { id: '2.0', what: 'rm -rf "<x>"', ok: true },
            { id: '2.1', what: 'Edit /etc/x', ok: false },
          ],
        }),
        room('c3', { kind: '그 밖', sub: '', dir: '', at: 1798420000 - 9 * 86400 }),
      ],
      { quota: { 'claude-code': [['5시간', 12, 1798423600]] } },
    );
    const l = await o.list();
    assert.match(l, /새 대화.*&#60;b&#62;기다림.*허락을 기다림.*제목 c1/s);
    assert.deepEqual(
      [...l.matchAll(/data-k="k:([^"]+)"><h2>[^<]+<span>(\d+)/g)].map(m => [m[1], +m[2]]),
      [
        ['집', 2],
        ['그 밖', 1],
      ],
    );
    assert.match(l.split('data-k="quota"')[1], /<b>Claude<\/b><span class="low">5시간 <var>12%/);
    const c2 = await o.see({ c: 'c2' });
    assert.match(
      c2,
      /이것을 해도 될까요.*<pre>rm -rf &#34;&#60;x&#62;&#34;<\/pre>.*value="no:2\.0".*value="ok:2\.0".*여기서 허락할 수 없는.*value="no:2\.1"/s,
    );
    assert.ok(!c2.includes('ok:2.1'));
    assert.match(await o.see({ c: 'c1' }), /<pre>ls &#60;a&#62;<\/pre>.*고친 파일 a\.txt/s);
    const fresh = await o.see({ c: 'n1798420000', g: '블로그' });
    assert.match(fresh, /value="claude-code" checked.*value="codex">.*value="antigravity">.*일할 폴더/s);
    assert.match(fresh, /<option[^>]* selected[^>]*>블로그/);
    const feed = await (await o.get('/')).text();
    assert.ok(feed.includes('id="t2"'));
    const r = await o.get('/jobs?o=ai-chats&c=c1');
    assert.deepEqual([r.status, r.headers.get('location')], [303, '/chat?o=ai-chats&c=c1']); // 대화는 채팅 화면에서만 연다
  } finally {
    o.close();
  }
});
test('보내기: 모양이 틀린 것은 받지 않고, 두 번 눌러도 한 번만. 멈추면 뒤에 줄 선 말은 붙잡아 둔다', async () => {
  const o = await office();
  try {
    o.load([room('c1', { hear: true }), room('c2', { who: 'codex', state: 'want', want: [{ id: '2.0', what: 'ls', ok: true }] })]);
    for (const bad of [
      { chat: '../x', who: 'codex', text: 'a' },
      { chat: 'c1', who: 'sh', text: 'a' },
      { chat: 'c1', press: 'ok:rm' },
      { chat: 'c1', who: 'codex', text: ' ' },
      { chat: 'c1', who: 'codex', text: '가'.repeat(20001) },
      { chat: 'n1', who: 'codex', text: 'a', from: 'c1' },
    ])
      assert.equal((await o.post(bad)).status, 400, JSON.stringify(bad).slice(0, 60));
    const r = await o.post({ chat: 'c2', press: 'ok:2.0' });
    assert.deepEqual([r.status, r.headers.get('location'), o.kicked], [303, '/chat?o=ai-chats&c=c2', ['chat']]);
    await o.post({ chat: 'c2', press: 'no:2.0' });
    assert.equal(o.asks().length, 1);
    assert.equal((await fetch((await o.get('/')).url, { method: 'POST' })).status, 403); // 다른 사이트가 대신 누르지 못한다
    await o.post({ chat: 'c1', who: 'claude-code', text: '하나' });
    const [, one] = o.asks();
    o.db.prepare("UPDATE command SET result='처리 중',began=? WHERE id=?").run(o.now, one.id);
    await o.post({ chat: 'c1', who: 'claude-code', text: '둘' });
    await o.post({ chat: 'c1', press: 'stop' });
    assert.deepEqual(
      o.asks().map(c => [c.args.text, c.result, c.halt ?? 0]),
      [
        ['허락', null, 0],
        ['하나', '처리 중', 1],
        ['둘', '붙잡음', 0],
      ],
    );
    await o.post({ chat: 'c1', press: `go:${o.asks()[2].id}` });
    assert.equal(o.asks()[2].result, null);
    await o.post({ chat: 'c1', press: `drop:${o.asks()[2].id}` });
    assert.equal(o.asks()[2].result, '취소');
  } finally {
    o.close();
  }
});
test('창구: 말을 하나씩 건네고 답이 오면 다시 읽어 싣는다. 붙든 Claude만 답하는 중에도 듣고, 끄면 대화도 내려간다', async () => {
  const o = await office(),
    cfg = { chats: true, folders: [], groups: [], machines: [{ id: 'here', name: '내 컴퓨터' }] },
    calls = [],
    call = (name, input, more = {}) =>
      name === 'rooms.mjs'
        ? Promise.resolve({ code: 0, out: JSON.stringify(chats([room('c1', { hear: true }), room('c2', { who: 'codex' })])), err: '' })
        : new Promise(ok => {
            more.start?.({ kill: s => calls.push(s) });
            calls.push({ name, input, more, ok });
          }),
    d = desk(o.db, () => cfg, { call, now: () => o.now }),
    calm = () => new Promise(r => setTimeout(r, 20));
  try {
    await d.tick();
    assert.match(await o.list(), /제목 c1/);
    await o.post({ chat: 'c1', who: 'claude-code', text: '하나' });
    await o.post({ chat: 'c2', who: 'codex', text: '하나' });
    d.serve();
    await calm();
    assert.deepEqual(
      calls.map(c => [c.name, c.input.chat, c.input.text, c.input.over]),
      [
        ['reply.mjs', 'c1', '하나', false],
        ['reply.mjs', 'c2', '하나', false],
      ],
    );
    calls[0].more.line('명령 실행 중\nls');
    assert.equal(o.asks()[0].doing, '명령 실행 중\nls');
    await o.post({ chat: 'c1', who: 'claude-code', text: '둘' });
    await o.post({ chat: 'c2', who: 'codex', text: '둘' });
    d.serve();
    await calm();
    assert.deepEqual([calls.length, calls[2].input.chat, calls[2].input.over], [3, 'c1', true]);
    calls[1].ok({ code: 0, out: 'Codex · 답', err: '' });
    await calm();
    assert.deepEqual([calls.length, calls[3].input.chat, calls[3].input.text], [4, 'c2', '둘']); // 앞의 답이 끝나야 간다
    await o.post({ chat: 'c2', press: 'stop' });
    d.serve();
    assert.equal(calls.at(-1), 'SIGTERM');
    calls[3].ok({ code: 1, out: '', err: '멈췄습니다' });
    await calm();
    assert.equal(o.asks()[3].result, '멈췄습니다');
    cfg.chats = false;
    await d.tick();
    assert.equal(o.db.prepare("SELECT count(*) n FROM job WHERE source='chats'").get().n, 0);
    // 화면이 꺼졌다 켜지면, 답을 못 기다린 말은 사실대로 적는다
    desk(o.db, () => cfg, { call, now: () => o.now });
    assert.match(o.asks()[0].result, /화면이 꺼져서/);
  } finally {
    o.close();
  }
});
test('고르기와 끊긴 대화: 고른 것과 적은 것을 함께 보내고, 한도에 막혔으면 풀리는 때에 간다', async () => {
  const o = await office();
  try {
    o.load([
      room('c1', {
        state: 'quiz',
        hear: true,
        quiz: {
          id: '1.0',
          list: [
            { head: '색', q: '무슨 <색>?', multi: false, opts: [{ name: '빨강', say: '따뜻함' }] },
            { head: '', q: '크기', multi: true, opts: [{ name: '큼' }, { name: '작음' }] },
          ],
        },
        turns: [turn({ a: '골라 주세요', on: true })],
      }),
      room('c2', { state: 'cut', reset: o.now + 3600, turns: [turn({ err: '한도' })] }),
    ]);
    assert.match(
      await o.see({ c: 'c1' }),
      /무슨 &#60;색&#62;\?.*type="radio" name="pick0" value="빨강".*type="checkbox" name="pick1" value="작음".*value="pick:1\.0"/s,
    );
    await o.post({ chat: 'c1', press: 'pick:1.0', pick0: '빨강', pick1: ['큼', '작음'], own1: '아주 큼' });
    assert.deepEqual(o.asks()[0].args.picks.slice(0, 2), ['빨강', '큼, 작음, 아주 큼']);
    assert.match(await o.see({ c: 'c2' }), /value="after"[^>]*>한도가 풀리면 이어서 하기 · (오늘|내일) \d\d:\d\d</);
    await o.post({ chat: 'c2', press: 'after', who: 'claude-code' });
    const { queued } = await import('../hub.mjs');
    assert.deepEqual(
      queued(o.db, 'here', o.now).map(c => c.id),
      [1],
    );
    assert.deepEqual(
      queued(o.db, 'here', o.now + 3700).map(c => c.id),
      [1, 2],
    );
  } finally {
    o.close();
  }
});
test('사진과 결과물: 붙인 사진은 보내고, AI가 만든 것은 그 파일을 그대로 보인다. 페이지는 바깥과 끊은 틀로만', async () => {
  const o = await office(),
    dir = join(STATE, 'out');
  mkdirSync(dir);
  writeFileSync(join(dir, 'a.png'), 'png!');
  writeFileSync(join(dir, 'b.mp4'), '0123456789');
  writeFileSync(join(dir, '표.html'), '<h1>표</h1><script>fetch("/chat")</script>');
  const [A, B, W] = ['a.png', 'b.mp4', '표.html'].map(f => shot(join(dir, f))),
    C = 'm' + 'c'.repeat(20);
  writeFileSync(
    join(STATE, 'media.json'),
    JSON.stringify(Object.fromEntries([A, B, W].map(x => [x.id, { path: x.path, v: x.v, w: x.w }]))),
  );
  try {
    o.load([room('c1', { turns: [turn({ pics: [A, B, W].map(({ id, v, w, name }) => ({ id, v, w, name })) })] }), room('c2')]);
    // 사진
    assert.equal((await o.post(Buffer.from('<h1>'), '/photo')).status, 400);
    const { id } = await (await o.post(JPG, '/photo')).json();
    assert.equal(Buffer.compare(Buffer.from(await (await o.get(`/pic/${id}`)).arrayBuffer()), JPG), 0);
    await o.post({ chat: 'c1', who: 'codex', text: '', pics: [id, C] });
    assert.deepEqual([o.asks()[0].args.text, o.asks()[0].args.pics], ['사진을 봐 주세요', [id]]);
    // 파일
    const pic = await o.get(`/pic/${A.id}`);
    assert.deepEqual([pic.status, pic.headers.get('content-type'), await pic.text()], [200, 'image/png', 'png!']);
    const part = await o.get(`/clip/${B.id}`, { range: 'bytes=2-4' });
    assert.deepEqual([part.status, part.headers.get('content-range'), await part.text()], [206, 'bytes 2-4/10', '234']);
    const web = await o.get(`/page/${W.id}`, { 'sec-fetch-dest': 'iframe' }),
      cage = web.headers.get('content-security-policy');
    assert.match(cage, /^sandbox allow-scripts; default-src 'none'; /);
    assert.ok(!/allow-same-origin|allow-forms|allow-popups|connect-src|https?:/.test(cage), cage);
    assert.ok((await web.text()).startsWith('<h1>표</h1>'));
    assert.equal((await o.get(`/page/${W.id}`)).status, 404); // 탭에서 바로 열면 내주지 않는다
    for (const p of [`/pic/${C}`, `/clip/${A.id}`, `/page/${A.id}`, `/pic/${W.id}`, '/clip/..%2f..', '/pic/x'])
      assert.equal((await o.get(p, { 'sec-fetch-dest': 'iframe' })).status, 404, p);
    writeFileSync(join(dir, 'a.png'), '바뀜!');
    assert.equal((await o.get(`/pic/${A.id}`)).status, 404); // 바뀐 파일은 다른 결과물이다
    // 표시: 그 대화의 결과물만, 자리를 찍은 것이 먼저
    await o.post({ chat: 'c1', who: 'codex', text: '고쳐 줘', marks: [W.id, `${A.id}|0.3|0.6||`, `${B.id}|||72.34|`, `${C}|0.1|0.1||`] });
    assert.equal(o.asks()[1].args.text, '고쳐 줘\n\n표시한 곳\n① a.png 왼쪽에서 30%, 위에서 60%\n② b.mp4 1:12\n③ 표.html');
    assert.equal((await o.post({ chat: 'c2', who: 'codex', text: '', marks: [`${A.id}|0.1|0.1||`] })).status, 400);
  } finally {
    o.close();
  }
});
test('맡긴 일: 목록에는 맡긴 대화만 나오고, 방에서 서로 오간다', async () => {
  const o = await office();
  try {
    o.load([
      room('b1', {
        turns: [turn({ who: 'codex', note: true, q: 'Codex의 답', a: '했어요' }), turn({ note: true, q: '', a: '정리했어요' })],
      }),
      room('b2', { who: 'codex', under: 'b1' }),
    ]);
    const l = await o.list();
    assert.ok(l.includes('c=b1') && !l.includes('c=b2'));
    const b1 = await o.see({ c: 'b1' });
    assert.match(b1, /<small>Codex의 답<\/small>[\s\S]*했어요[\s\S]*정리했어요[\s\S]*Codex에게 맡긴 일[\s\S]*c=b2/);
    assert.ok(!b1.includes('<p>Codex의 답')); // AI가 한 말은 사용자의 말풍선에 넣지 않는다
    assert.match(await o.see({ c: 'b2' }), /Claude가 맡긴 대화예요[\s\S]*c=b1/);
  } finally {
    o.close();
  }
});
test('작업 칸에는 시킬 말 칸이 없고, 화면에서 온 명령 글은 실행할 길이 없다', async () => {
  const o = await office({ tiles: [{ id: 'news', name: '뉴스', of: ['here:n'] }, TILE] });
  try {
    report(
      o.db,
      'here',
      {
        jobs: [{ ...chats([]), source: 'cron', key: 'n', name: '뉴스', project: '뉴스', rooms: undefined, can: ['stop'] }],
        read: ['cron'],
      },
      o.now,
    );
    o.load([]);
    const s = await (await o.get('/jobs?o=news')).text();
    assert.ok(!/action="\/ask"/.test(s.split('id="sheet"')[1]));
    assert.throws(() => command(o.db, 'here:n', 'rm -rf /', o.now));
  } finally {
    o.close();
  }
});
test('페이지 묶기: 같은 폴더 아래의 모양·스크립트·그림만 안에 넣는다', () => {
  const d = mkdtempSync(join(tmpdir(), 'pack-')),
    put = (f, x) => writeFileSync(join(d, f), x);
  mkdirSync(join(d, 'site'), { recursive: true });
  put('secret.css', 'SECRET');
  put('site/a.css', 'b{color:red}');
  put('site/a.js', 'x="</script>"');
  put('site/p 1.png', Buffer.from([1, 2, 3]));
  put(
    'site/i.html',
    '<link rel="stylesheet" href="a.css"><link rel=stylesheet href="../secret.css"><script src="a.js" defer></script><script src="//x.com/a.js"></script><img alt="" src="p%201.png"><img src="/etc/passwd.png">',
  );
  assert.equal(
    pack(join(d, 'site/i.html')),
    '<style>b{color:red}</style><link rel=stylesheet href="../secret.css"><script defer>x="<\\/script>"</script><script src="//x.com/a.js"></script><img alt="" src="data:image/png;base64,AQID"><img src="/etc/passwd.png">',
  );
  rmSync(d, { recursive: true });
});
test('글 모양: 코드 칸, 목록의 번호와 들여쓰기, 맨 주소. 스크립트는 문법이 맞다', () => {
  assert.equal(markdown('앞\n```sh\n# a\n- b\n```\n뒤'), '<p>앞</p><pre># a\n- b</pre><p>뒤</p>');
  assert.equal(markdown('```\n<x>'), '<pre>&#60;x&#62;</pre>');
  assert.equal(markdown('3. 셋\n4. 넷\n   - 안'), '<ol start="3"><li>셋</li><li>넷<ul><li>안</li></ul></li></ol>');
  assert.equal(
    markdown('[a.txt](file:///x/a.txt)와 [`b.ts:4`](src/b.ts#L4) ![c](</x y/c.png>) [글](안내문) [d](https://e.com/d.md)'),
    '<p>a.txt와 <code>b.ts:4</code> c [글](안내문) <a href="https://e.com/d.md" rel="noreferrer" target="_blank">d</a></p>',
  ); // 이 컴퓨터의 파일은 이름만
  assert.match(markdown('https://a.com/b를 보세요.'), /href="https:\/\/a\.com\/b" [^>]*>https:\/\/a\.com\/b<\/a>를/);
  new Script(String(ASSETS['/app.js'][0]));
});
