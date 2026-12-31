import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.TZ = 'Asia/Seoul';
const { calendarText, cronEntries, cronNext, cronText, elapsed, launchdJobs, logProof, proved, windowsJobs, woven } =
  await import('../collect.mjs');
const { editCrontab } = await import('../act.mjs');
const { command, direct, finish, open, pages, report, rows, waiting } = await import('../hub.mjs');
const { CATS, page } = await import('../page.mjs');
const { ICONS, checkCard, checkJob, mask } = await import('../design.mjs');
const root = new URL('..', import.meta.url).pathname,
  at = s => Date.parse(s) / 1000;
const job = (key, more = {}) => ({
  key,
  source: 'cron',
  name: key,
  place: '내 컴퓨터',
  kind: 'schedule',
  cadence: '매일 07:00',
  enabled: true,
  run: 100,
  ok: true,
  last_ok: 100,
  next: null,
  note: '',
  can: ['start', 'stop'],
  ...more,
});

test('cron 식: 사람 말, 다음 시각, 요일 이름, @daily, 멀리 있는 서버의 시각', () => {
  assert.equal(cronText('*/5 * * * *'), '5분마다');
  assert.equal(cronText('0 7 * * *'), '매일 07:00');
  assert.equal(cronText('30 9 * * 1-5'), '평일 09:30');
  assert.equal(cronText('0 9 * * mon'), '매주 월 09:00');
  assert.equal(cronText('0 22 * * *', 9), '매일 07:00');
  assert.equal(cronText('0 22 * * 1', 9), '매주 월 22:00 (그 컴퓨터 시각)');
  assert.equal(calendarText('*-*-* 22:10:00', 9), '매일 07:10');
  assert.equal(calendarText('*-*-* 22:10:00', 5.5), null);
  assert.equal(cronNext('0 7 * * mon-fri', at('2026-12-26T08:00:00+09:00')), at('2026-12-28T07:00:00+09:00'));
  assert.deepEqual(['07', '03:07', '02:03:07', '1-02:03:07'].map(elapsed), [7, 187, 7387, 93787]);
  assert.equal(cronEntries('@daily /a/b.sh\n@reboot /c\nMAILTO=x\n# 0 1 * * * /d')[0].expr, '0 0 * * *');
  assert.equal(cronEntries('@reboot /c').length, 0);
});
test('crontab: 끄고 켜면 바이트까지 원래대로. 같은 명령 두 줄은 일정으로 가른다', () => {
  const t = 'MAILTO=a\n0 7 * * *  /a/b.sh >> /l 2>&1\n0 9 * * * /a/b.sh\n5 * * * * /c\n',
    [a, b, c] = cronEntries(t).map(e => e.key);
  assert.notEqual(a, b);
  assert.equal(c, '/c');
  assert.equal(cronEntries(t.replace('0 9 * * * /a/b.sh\n', ''))[0].key, '/a/b.sh');
  const off = editCrontab(t, c, 'stop');
  assert.match(off, /^#agent-office-off# 5 \* \* \* \* \/c$/m);
  assert.equal(editCrontab(off, c, 'start'), t);
  assert.throws(() => editCrontab(t, '없음', 'stop'));
});
test('끝났다고 된 것이 아니다: 돌았는데 결과 줄이 없으면 확인 필요, 아직 기다리는 중이면 아니다', () => {
  const now = at('2026-12-26T12:00:00+09:00'),
    lines = [
      { at: now - 90000, text: 'saved 3 items' },
      { at: now - 7200, text: 'start' },
    ],
    j = { enabled: true, ok: true, run: now - 7200 };
  assert.equal(proved(j, { ok: 'saved' }, now, lines).ok, false);
  assert.equal(proved({ ...j, run: now - 600 }, { ok: 'saved' }, now, lines).ok, true);
  assert.equal(proved(j, { ok: 'start' }, now, lines).ok, true);
  assert.equal(proved(j, undefined, now, lines), j);
  assert.equal(logProof('2026-12-26 07:00:01 done\n2026-12-26 08:00:00 fail', 'done', now).at, at('2026-12-26T07:00:01+09:00'));
});
test('맥 launchd: 일정과 상시를 가르고, 남의 것은 빼고, 켜짐은 launchctl에서 읽는다', () => {
  const now = at('2026-12-26T12:00:00+09:00'),
    P = [
      {
        Label: 'com.me.report',
        ProgramArguments: ['/bin/sh', '/r.sh'],
        StartCalendarInterval: { Hour: 7, Minute: 5 },
        StandardOutPath: '/r.log',
      },
      { Label: 'me.bot', KeepAlive: true, Program: '/b' },
      { Label: 'com.google.keystone', StartInterval: 3600 },
      { Label: 'me.off', StartInterval: 1800 },
    ];
  const [a, b, c, ...rest] = launchdJobs(
    P,
    'PID\tStatus\tLabel\n-\t0\tcom.me.report\n-\t1\tme.bot\n',
    { hide: ['com.google.'] },
    now,
    () => now - 3600,
  );
  assert.equal(rest.length, 0);
  assert.deepEqual([a.cadence, a.enabled, a.ok, a.log], ['매일 07:05', true, null, '/r.log']);
  assert.deepEqual([b.kind, b.ok, b.note], ['service', false, '멈춤']);
  assert.deepEqual([c.enabled, c.cadence], [false, '30분마다']);
});
test('윈도우: 로그인할 때 뜨는 도우미는 빼고, 실패 코드를 읽는다', () => {
  const l = windowsJobs(
    [
      {
        name: 'A',
        state: 'Ready',
        result: 1,
        last: 10,
        next: 20,
        trig: [{ t: 'MSFT_TaskDailyTrigger', at: '2026-01-01T07:30:00', every: '', days: 0 }],
      },
      { name: 'B', state: 'Ready', result: 0, last: 1, next: 0, trig: [{ t: 'MSFT_TaskLogonTrigger', at: '', every: '', days: 0 }] },
    ],
    {},
  );
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].cadence, l[0].ok, l[0].note], ['매일 07:30', false, '실행 실패 (0x1)']);
});
test('지난 회차: 회차마다 한 일 한 줄', () => {
  const now = at('2026-12-26T12:00:00+09:00'),
    a = now - 7200,
    r = woven(
      [{ at: a }, { at: a + 3600 }],
      [
        { at: a + 60, text: 'saved 12 articles' },
        { at: a + 3700, text: 'no new items' },
      ],
      {
        say: [
          ['saved (\\d+)', '기사 $1건을 모음'],
          ['no new', '…새 글 없음'],
        ],
        ok: 'saved|no new',
      },
      now - 86400,
      now,
    );
  assert.deepEqual(
    r.map(x => [x.ok, x.text]),
    [
      [1, '기사 12건을 모음'],
      [1, '…새 글 없음'],
    ],
  );
});
test('디자인 규칙: 도구·파일 이름, 일정, 남의 계정, 없는 그림은 저장하지 않는다', () => {
  const c = { id: 'market', name: '시장', what: '장이 끝나면 시장을 요약', cat: 'invest', icon: 'trend-up', jobs: [{}] },
    no = x => checkCard({ ...c, ...x })[0].length;
  assert.equal(no({}), 0);
  for (const x of [
    { name: 'daily_mkt.sh' },
    { name: 'Codex 작업' },
    { what: '매일 7시에 요약' },
    { what: '@someone 글을 모음' },
    { cat: '투자' },
    { icon: 'caret-right' },
    { jobs: [] },
    { kind: 'news' },
    { name: '아주 아주 길어서 칸에 안 들어가는 이름' },
  ])
    assert.ok(no(x), JSON.stringify(x));
  assert.equal(checkCard(c, [{ name: '다른 칸', icon: 'trend-up' }])[1].length, 1);
  assert.ok(CATS.length && ICONS.length > 30);
  assert.equal(checkJob({ name: '요약', ok: 'saved', say: [['saved (\\d+)', '$1건을 모음']] })[0].length, 0);
  for (const x of [
    { ok: '.*' },
    { ok: '(' },
    { say: [['a']] },
    { log: '/home/me/.ssh/id_rsa' },
    { file: 'a.md' },
    { log: '~/app/.env' },
    { ok: 5 },
    { say: 'saved' },
    { grace: '10' },
    { feed: { files: '/r' } },
    { feed: { files: '/r', unit: 'a', match: 'x' } },
    { feed: { unit: 'a.service', match: 'report' } },
    { feed: 'x' },
  ])
    assert.ok(checkJob({ name: '요약', ...x })[0].length, JSON.stringify(x));
});
test('비밀 가리기: 명령과 로그에 섞인 열쇠는 AI에게 가지 않는다', () => {
  const B = '1234567890:' + 'AAabcdefghijklmnopqrstuvwxyz0123456789'.slice(0, 35),
    out = mask(
      `curl https://api.telegram.org/bot${B}/send -H "Authorization: Bearer abcdef123456" API_KEY=zxcv1234 --token qwerty99 https://me:pw123@host/ /home/me/report.sh`,
    );
  for (const x of ['AAabc', 'abcdef123456', 'zxcv1234', 'qwerty99', 'pw123']) assert.ok(!out.includes(x), x + ' ' + out);
  assert.match(out, /\/home\/me\/report\.sh/);
});
test('버튼: 허락된 것만, 한 번만, 그 컴퓨터로만 나간다. 켜짐이 바뀌면 화면도 바뀐다', () => {
  const db = open(':memory:'),
    now = 1000;
  report(db, 'here', { jobs: [job('a'), job('b', { can: [] })], read: ['cron'] }, now);
  report(db, 'vm', { jobs: [job('a')], read: ['cron'] }, now);
  assert.throws(() => command(db, 'here:b', 'stop', now));
  assert.throws(() => command(db, 'here:a', 'start', now));
  command(db, 'here:a', 'stop', now);
  assert.deepEqual(waiting(db, 'vm', now), []);
  const [c] = waiting(db, 'here', now);
  assert.deepEqual([c.verb, c.key], ['stop', 'a']);
  finish(db, 'vm', { id: c.id, result: 'ok' }, now);
  assert.equal(waiting(db, 'here', now).length, 1);
  finish(db, 'here', { id: c.id, result: 'ok' }, now);
  assert.equal(waiting(db, 'here', now).length, 0);
  report(db, 'here', { jobs: [job('a', { enabled: false })], read: ['cron'] }, now + 1);
  assert.deepEqual(
    rows(db, now + 1)
      .filter(j => j.host === 'here')
      .map(j => j.state),
    ['off'],
  );
});
test('직접 보내기: 안 오면 확인 필요', () => {
  const db = open(':memory:');
  direct(db, 'here', { job: '아침 정리', text: '메일 3통을 정리함', every: 24 }, 1000);
  assert.equal(rows(db, 2000)[0].state, 'ok');
  assert.equal(rows(db, 1000 + 40 * 3600)[0].state, 'check');
  assert.match(page(db, rows(db, 2000), [], 2000, '/', new URLSearchParams({ o: '아침' }), []), /메일 3통을 정리함/);
});
test('화면의 문: 이 컴퓨터에서만, 다른 사이트는 못 누른다. 밖에서는 적어 둔 Tailscale 로그인만', async () => {
  const db = open(':memory:'),
    s = pages(db, () => [], { port: 45871, owner: 'me@x' });
  await new Promise(r => s.listen(45871, '127.0.0.1', r));
  report(db, 'here', { jobs: [job('a')], read: ['cron'] }, Math.floor(Date.now() / 1000));
  const { request } = await import('node:http'),
    go = (headers, method = 'GET', path = '/', body = '') =>
      new Promise(ok => {
        const q = request({ port: 45871, host: '127.0.0.1', path, method, headers }, r => {
          r.resume();
          ok(r.statusCode);
        });
        q.end(body);
      }),
    H = '127.0.0.1:45871';
  try {
    assert.equal(await go({ host: H }), 200);
    assert.equal(await go({ host: 'evil.example' }), 403);
    assert.equal(await go({ host: H, 'x-forwarded-for': '1.1.1.1' }), 403);
    assert.equal(await go({ host: H, 'tailscale-user-login': 'you@x' }), 403);
    assert.equal(await go({ host: 'pc.ts.net', 'tailscale-user-login': 'me@x', 'x-forwarded-host': 'pc.ts.net' }), 200);
    assert.equal(await go({ host: H, 'tailscale-user-login': 'me@x', 'tailscale-funnel-request': '?1' }), 403);
    assert.equal(await go({ host: H, origin: 'https://evil.example' }, 'POST', '/do', 'job=here:a&verb=stop'), 403);
    assert.equal(await go({ host: H }, 'POST', '/do', 'job=here:a&verb=stop'), 403);
    assert.equal(await go({ host: H, origin: `http://${H}` }, 'POST', '/do', 'job=here:a&verb=stop'), 303);
  } finally {
    s.close();
  }
});
test(
  'MCP: 지어낸 crontab에서 찾아 저장하고, 화면에 나온다. 채팅을 켜면 고른 폴더에서 AI에게 말하고 답을 받는다',
  { skip: process.platform !== 'linux' },
  async () => {
    const d = mkdtempSync(join(tmpdir(), 'ao-')),
      bin = join(d, 'bin');
    mkdirSync(bin);
    const stamp = new Date(Date.now() - 60000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
    writeFileSync(join(d, 'n.log'), `${stamp} start\n${stamp} saved 7 articles\n`);
    writeFileSync(
      join(bin, 'crontab'),
      `#!/bin/sh\necho '0 7 * * * TOKEN=abcd1234 /opt/news.sh >> ${d}/n.log 2>&1'\necho '0 3 * * * /opt/sys.sh'\necho '* * * * * ${d}/quiet.sh'\n`,
    );
    chmodSync(join(bin, 'crontab'), 0o755);
    writeFileSync(join(d, 'quiet.sh'), '# 버튼을 듣는다\nPASSWORD=hunter22\n');
    writeFileSync(
      join(bin, 'journalctl'),
      `#!/bin/sh\necho '{"__REALTIME_TIMESTAMP":"${(Date.now() - 9e6) * 1000}","MESSAGE":"(me) CMD (${d}/quiet.sh)"}'\n`,
    );
    chmodSync(join(bin, 'journalctl'), 0o755);
    mkdirSync(join(d, 'home'));
    writeFileSync(join(d, 'home/config.json'), JSON.stringify({ port: 45872 }));
    const env = {
      ...process.env,
      PATH: `${bin}:/usr/bin:/bin`,
      HOME: d,
      XDG_RUNTIME_DIR: d,
      CODEX_HOME: join(d, '.codex'),
      AGENT_OFFICE_HOME: join(d, 'home'),
    };
    const p = spawn(process.execPath, ['--no-warnings', join(root, 'mcp.mjs')], { env, stdio: ['pipe', 'pipe', 'inherit'] }),
      wait = new Map();
    let buf = '',
      n = 0;
    p.stdout.on('data', x => {
      buf += x;
      const l = buf.split('\n');
      buf = l.pop();
      for (const m of l.map(JSON.parse)) wait.get(m.id)?.(m.result ?? m);
    });
    const ask = (method, params) =>
        new Promise(ok => {
          wait.set(++n, ok);
          p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
        }),
      call = async (name, a = {}) => {
        const r = await ask('tools/call', { name, arguments: a }),
          t = r.content[0].text;
        return t[0] === '{' ? JSON.parse(t) : t;
      };
    try {
      assert.equal((await ask('initialize', { protocolVersion: '2025-06-18' })).serverInfo.name, 'agent-office');
      assert.ok((await ask('tools/list')).tools.every(t => t.inputSchema.type === 'object'));
      assert.match(await call('guide'), /종료 코드 0은 증거가 아니다/);
      const l = (await call('scan')).machines[0].jobs.filter(j => j.found === 'cron');
      assert.deepEqual(
        l.map(j => j.name),
        ['news', 'sys', 'quiet'],
      );
      assert.ok(!JSON.stringify(l).includes('abcd1234'));
      const [a, b, q] = l.map(j => j.id);
      const ql = await call('look', { id: q });
      assert.match(ql.script.text, /버튼을 듣는다/);
      assert.ok(!ql.script.text.includes('hunter22'));
      const look = await call('look', { id: a, ok: 'saved \\d+', say: [['saved (\\d+)', '기사 $1건을 모음']] });
      assert.equal(look.ok.lines, 1);
      assert.deepEqual(look.say, ['기사 7건을 모음']);
      const card = {
        id: 'news',
        name: '뉴스',
        what: '아침 기사를 모음',
        cat: 'news',
        icon: 'newspaper',
        jobs: [{ id: a, name: '기사 모음', ok: 'saved \\d+', say: [['saved (\\d+)', '기사 $1건을 모음']] }],
      };
      assert.equal((await call('save', { cards: [{ ...card, name: 'news.sh' }] })).saved, false);
      assert.ok(!JSON.parse(readFileSync(join(d, 'home/config.json'))).cards);
      const mark = join(d, 'ran'),
        cmd = ['touch', mark]; // 명령을 돌리는 규칙은 MCP로 들어오지 못한다
      for (const bad of [
        { state: cmd },
        { gauge: { run: cmd, items: [] } },
        { daily: cmd },
        { actions: [{ id: 'a', label: 'a', fields: [], steps: [cmd] }] },
        { sqlite: '/x.db', query: 'select 1' },
        { feed: { sqlite: '/x.db', query: 'select 1' } },
        { feed: { files: d, match: 'x', pics: { dir: d, each: '(?<id>x)' } } },
      ]) {
        const r = await call('save', { cards: [{ ...card, jobs: [{ ...card.jobs[0], ...bad }] }] });
        assert.equal(r.saved, false, JSON.stringify(bad));
        assert.match(r.fix.join(), /넣을 수 없는 항목/);
      }
      assert.equal((await call('save', { cards: [{ ...card, aux: ['x'] }] })).saved, false);
      assert.ok(!JSON.parse(readFileSync(join(d, 'home/config.json'))).cards);
      assert.match(JSON.stringify(await call('look', { id: a, state: cmd, ok: 'saved' })), /기사|saved/);
      assert.ok(!existsSync(mark));
      const s = await call('save', { cards: [card], hide: [b] });
      assert.equal(s.saved, true);
      assert.ok(s.left_on.some(x => x.id === q) && !s.left_on.some(x => x.id === b));
      await call('save', {
        cards: [
          {
            ...card,
            id: 'quiet',
            name: '버튼',
            icon: 'robot',
            jobs: [{ id: q, name: '버튼 듣기', does: '눌린 버튼을 들음', say: [['x(\\d)', '$1']] }],
          },
        ],
      });
      assert.match((await call('scan')).machines[0].jobs.find(j => j.id === q).state, /모름/); // 확인할 규칙이 없으면 경고가 아니라 모름
      const { url } = await call('open');
      let html = '';
      for (let i = 0; i < 40 && !html.includes('기사 7건을 모음'); i++) {
        await new Promise(r => setTimeout(r, 300));
        html = await (await fetch(`${url}/?o=news`)).text();
      }
      assert.match(html, /뉴스/);
      assert.match(html, /기사 7건을 모음/);
      assert.ok(!html.includes('/opt/sys.sh'));
      assert.ok(!existsSync(mark));
      assert.ok(!/state|actions|sqlite/.test(readFileSync(join(d, 'home/config.json'), 'utf8')));
      // 채팅: 처음에는 없고, 켜면 열쇠가 든 주소로만 열린다. AI 자리에는 받은 말과 일한 폴더를 되돌려 말하는 가짜를 둔다
      assert.ok(!html.includes('href="/chat"'));
      const work = mkdtempSync('/var/tmp/ao-roof-');
      try {
        mkdirSync(join(d, '.local/bin'), { recursive: true });
        writeFileSync(
          join(d, '.local/bin/claude'),
          `#!/bin/sh\nw=$(cat); echo '{"type":"assistant","session_id":"S1","message":{"content":[{"type":"text","text":"'"$w @ $(pwd)"'"}]}}'; echo '{"type":"result","is_error":false}'\n`,
          { mode: 0o755 },
        );
        writeFileSync(join(d, 'home/hold.off'), ''); // 가짜는 살려 두고 이어 말하는 법을 모른다
        writeFileSync(join(d, 'home/quota.json'), '{"at":9e9}');
        assert.match(await call('settings', { chats: true, folders: ['roof'] }), /전체 경로/);
        assert.match(await call('settings', { groups: [{ name: '가'.repeat(25), folders: [] }] }), /24자까지/);
        assert.deepEqual((await call('settings', { chats: true, folders: [work] })).ais, ['claude-code']);
        const { url: door } = await call('open'),
          base = door.split('/?')[0],
          key = new URL(door).searchParams.get('key'),
          head = { cookie: `office-45872=${key}` },
          chat = async q => (await fetch(`${base}/chat?o=ai-chats${q}`, { headers: head })).text(),
          name = work.split('/').at(-1);
        assert.ok(key.length > 30);
        assert.equal((await fetch(base)).status, 403);
        let s = '';
        for (let i = 0; i < 40 && !s.includes(name); i++) {
          await new Promise(r => setTimeout(r, 300));
          s = await chat('&c=n1798420000');
        }
        assert.match(s, new RegExp(`<option[^>]*>${name}`));
        const sent = await fetch(`${base}/ask`, {
          method: 'POST',
          redirect: 'manual',
          headers: { ...head, origin: base, referer: `${base}/chat` },
          body: new URLSearchParams({ tile: 'ai-chats', chat: 'n1798420000', who: 'claude-code', dir: name, text: '지붕 색은?' }),
        });
        assert.equal(sent.status, 303);
        for (let i = 0; i < 60 && !s.includes(`지붕 색은? @ `); i++) {
          await new Promise(r => setTimeout(r, 300));
          s = await chat('&c=n1798420000');
        }
        assert.match(s, new RegExp(`지붕 색은\\? @ ${work}`));
      } finally {
        rmSync(work, { recursive: true });
      }
    } finally {
      p.stdin.end();
      try {
        execFileSync(process.execPath, ['--no-warnings', join(root, 'office.mjs'), 'stop'], { env });
      } catch {
        /* 안 켜졌으면 */
      }
      await new Promise(r => setTimeout(r, 300));
      rmSync(d, { recursive: true, force: true });
    }
  },
);
test('비밀 검사: 저장소에 개인 정보가 없다', () => {
  if (!existsSync(join(root, '.git'))) return;
  const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter(f => /\.(mjs|js|css|md|json)$/.test(f));
  for (const f of files)
    assert.doesNotMatch(
      readFileSync(join(root, f), 'utf8'),
      /-----BEGIN [A-Z ]*PRIVATE KEY|\b(?:\d{1,3}\.){3}\d{1,3}:\d{2,5}@|gh[pousr]_\w{30}/,
      f,
    );
});
