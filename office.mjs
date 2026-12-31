#!/usr/bin/env node
// 화면을 연다. 2분마다 이 컴퓨터와 등록한 서버를 읽어 ~/.agent-office/office.db에 적고 http://127.0.0.1:4711 에 보여 준다.
//   node office.mjs        켜기       node office.mjs stop   끄기
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, watchFile, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { desk } from './chats/desk.mjs';
import { clock, finish, open, pages, report, waiting } from './hub.mjs';

export const HOME = process.env.AGENT_OFFICE_HOME || join(homedir(), '.agent-office'),
  FILE = join(HOME, 'config.json'),
  DB = join(HOME, 'office.db'),
  PID = join(HOME, 'office.pid'),
  STATUS = join(HOME, 'status.json'),
  KEY = join(HOME, 'key');
export const id = (m, key) => `${m}:${key}`;
export const serving = port =>
  fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(
    r => +r.headers.get('x-agent-office') || 0,
    () => 0,
  ); // 그 포트에서 화면을 내고 있는 Agent Office의 프로세스 번호
// 이름만 봐도 사용자가 만든 것이 아닌 작업. 더 넣거나 빼려면 config.json의 hide를 고친다(이름의 앞부분, 윈도우는 일부)
const NOISE = [
  'snap',
  'cloud-',
  'com.apple.',
  'com.google.',
  'com.adobe.',
  'com.microsoft.',
  'GoogleUpdate',
  'GoogleSystem',
  'MicrosoftEdge',
  'OneDrive',
  'Adobe',
  'NVIDIA',
  'NvTm',
  'User_Feed',
  'npcap',
];
export function load() {
  const c = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  return {
    port: 4711,
    owner: '',
    buttons: false,
    hide: NOISE,
    machines: [{ id: 'here', name: '내 컴퓨터' }],
    cards: [],
    hidden: [],
    chats: false,
    folders: [],
    groups: [],
    ...c,
  };
}
export function save(cfg) {
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
  if (existsSync(FILE)) writeFileSync(FILE + '.bak', readFileSync(FILE), { mode: 0o600 });
  writeFileSync(FILE + '.tmp', JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  renameSync(FILE + '.tmp', FILE);
}
// 채팅의 열쇠. 화면이 도는 컴퓨터의 이 사용자만 읽을 수 있는 파일에 둔다
export function secret() {
  if (!existsSync(KEY)) {
    mkdirSync(HOME, { recursive: true, mode: 0o700 });
    writeFileSync(KEY, randomBytes(24).toString('base64url'), { mode: 0o600, flag: 'wx' });
  }
  return readFileSync(KEY, 'utf8').trim();
}
export const address = cfg => `http://127.0.0.1:${cfg.port}${cfg.chats ? `/?key=${secret()}` : ''}`;
const CHATS = {
  id: 'ai-chats',
  name: 'AI 대화',
  what: 'AI와 나누는 대화',
  cat: 'etc',
  icon: 'chats-circle',
  h: '#cf92ff',
  kind: 'rooms',
  of: [id('here', 'chats')],
};
export const tiles = cfg => [
  ...cfg.cards.map(({ jobs, ...c }) => ({ ...c, of: jobs.map(j => id(j.machine, j.key)) })),
  ...(cfg.chats ? [CHATS] : []),
];
const mine = (l, m) => l.filter(j => j.machine === m.id);
const forMachine = (cfg, m) => {
  const l = cfg.cards.flatMap(c => mine(c.jobs, m).map(({ machine, feed, ...j }) => ({ project: c.name, ...j, feed })));
  return {
    place: m.name,
    state: m.ssh ? '~/.agent-office/state' : join(HOME, 'state'),
    hide: cfg.hide,
    hidden: mine(cfg.hidden, m),
    rules: l.map(({ feed, ...j }) => j),
    feeds: l.flatMap(j => (j.feed ? [{ job: j.key, line: j.line, ...j.feed }] : [])),
    buttons: cfg.buttons,
    offset: -new Date().getTimezoneOffset(),
  };
};
export function work(cfg, m, more = {}) {
  // 워커를 한 번 부른다. 서버는 ssh로 부르므로 서버에 새 포트를 열지 않는다
  const [cmd, ...args] = m.ssh
    ? [
        'ssh',
        '-o',
        'BatchMode=yes',
        '-o',
        'ConnectTimeout=10',
        '--',
        m.ssh,
        `${m.node ?? 'node'} --no-warnings ${m.dir ?? 'agent-office'}/worker.mjs`,
      ]
    : [process.execPath, '--no-warnings', fileURLToPath(new URL('./worker.mjs', import.meta.url))];
  return new Promise((ok, no) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], timeout: 150000, windowsHide: true }),
      out = [],
      err = [];
    p.stdout.on('data', x => out.push(x));
    p.stderr.on('data', x => err.push(x));
    p.on('error', no);
    p.stdin.on('error', () => {});
    p.on('close', code => {
      const e = Buffer.concat(err).toString('utf8').trim();
      if (code)
        return no(
          new Error(
            e
              .split('\n')
              .filter(l => l.trim())
              .at(-1)
              ?.slice(0, 300) || `${m.name}: 끝까지 읽지 못함 (${code})`,
          ),
        );
      try {
        ok(JSON.parse(Buffer.concat(out).toString('utf8')));
      } catch {
        no(new Error(`${m.name}: 알 수 없는 답`));
      }
    });
    p.stdin.end(JSON.stringify({ op: 'report', ...more, cfg: { ...forMachine(cfg, m), ...more.cfg } }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'stop') {
    const pid = await serving(load().port);
    if (pid) {
      process.kill(pid);
      console.log('화면을 껐습니다');
    } else console.log('켜져 있지 않습니다');
    rmSync(PID, { force: true });
    process.exit();
  }
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
  const db = open(DB),
    busy = new Map(),
    rules = new Map(),
    status = {},
    { port, owner } = load();
  chmodSync(DB, 0o600);
  const sync = async (m, again) => {
    // 한 컴퓨터는 한 번에 하나씩. 도는 중에 또 부르면 끝난 뒤 한 번 더 돈다
    if (busy.has(m.id)) return void busy.set(m.id, true);
    busy.set(m.id, false);
    try {
      for (let i = 0, n = 1; i < 4 && n; i++) {
        // 미리 보기가 됐으면 허브가 이어서 제출을 내주므로 다시 받는다
        const cfg = load(),
          key = JSON.stringify(forMachine(cfg, m).rules),
          commands = waiting(db, m.id, clock()),
          r = await work(cfg, m, { commands, cfg: { fresh: rules.get(m.id) !== key } });
        rules.set(m.id, key);
        report(db, m.id, r, clock());
        for (const d of r.done) finish(db, m.id, d, clock());
        status[m.id] = { at: clock(), failed: r.failed };
        n = commands.length;
      }
    } catch (e) {
      status[m.id] = { ...status[m.id], error: String(e.message).slice(0, 300), when: clock() };
      console.error(`${m.name}: ${e.message}`);
    }
    writeFileSync(STATUS, JSON.stringify(status));
    const more = busy.get(m.id);
    busy.delete(m.id);
    if (more && !again) await sync(m, true);
  };
  const all = () => {
    const cfg = load(),
      on = cfg.machines.map(m => m.id);
    for (const h of db.prepare('SELECT id FROM host').all())
      if (!on.includes(h.id)) {
        db.prepare('DELETE FROM job WHERE host=?').run(h.id);
        db.prepare('DELETE FROM host WHERE id=?').run(h.id);
        delete status[h.id];
      }
    for (const m of cfg.machines) sync(m);
  };
  const talks = desk(db, load);
  const server = pages(db, () => tiles(load()), {
    port,
    owner,
    key: () => (load().chats ? secret() : ''),
    kick: h => {
      if (h === 'chat') return talks.serve();
      const m = load().machines.find(m => m.id === h);
      if (m) sync(m);
    },
  });
  server.prependListener('request', (req, res) => res.setHeader('x-agent-office', process.pid));
  server.on('error', e => {
    console.error(
      e.code === 'EADDRINUSE' ? `${port}번이 이미 쓰이고 있습니다. 화면이 벌써 켜져 있거나 다른 프로그램이 쓰는 중입니다` : e.message,
    );
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    writeFileSync(PID, String(process.pid));
    console.log(`Agent Office http://127.0.0.1:${port}`);
    all();
    setInterval(all, 120000);
    const chat = () => talks.tick().catch(e => console.error(`채팅: ${e.message}`));
    chat();
    setInterval(chat, 20000);
    watchFile(FILE, { interval: 1500 }, () => {
      all();
      chat();
    });
  });
}
