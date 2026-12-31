// 채팅 창구. 화면(office.mjs) 안에서 돌면서 대화를 읽어 싣고, 화면에서 보낸 말을 하나씩 AI에게 건네고, 살려 둔 AI를 내린다. 설정의 chats가 켜져 있을 때만 일한다.
// 오래 걸리는 것은 모두 따로 띄운 프로그램이 한다: rooms.mjs(읽기) · reply.mjs(건네고 기다리기) · sweep.mjs(내리기). AI도 따로 떠 있어 화면을 꺼도 쓰던 답은 끝까지 남는다.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clock, eyes, finish, handOver, queued, report, waiting } from '../hub.mjs';
import { HOME } from './talk.mjs';

const HOST = 'here',
  LIMIT = 25 * 60000,
  file = n => fileURLToPath(new URL(n, import.meta.url));
// 프로그램 하나를 띄워 끝까지 본다. line: 표준오류에 \x01로 시작하는 줄(지금 하는 일)
function run(name, input, { line, start, limit = 60000 } = {}) {
  return new Promise(ok => {
    const p = spawn(process.execPath, ['--no-warnings', file(name)], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, OFFICE_TELL: line ? '1' : '' },
      }),
      out = [];
    let err = '',
      last = '';
    const late = setTimeout(() => p.kill(), limit);
    start?.(p);
    p.stdin.on('error', () => {});
    p.stdout.on('data', x => out.push(x));
    p.stderr.setEncoding('utf8').on('data', x => {
      const l = (err += x).split('\n');
      err = l.pop();
      for (const s of l)
        if (s[0] === '\x01') line?.(JSON.parse(s.slice(1)));
        else if (s.trim()) last = s.trim();
    });
    p.on('error', e => (last = e.message));
    p.on('close', code => {
      clearTimeout(late);
      ok({ code, out: Buffer.concat(out).toString('utf8').trim(), err: err.trim() || last });
    });
    p.stdin.end(JSON.stringify(input));
  });
}
export function desk(db, load, { call = run, now = clock } = {}) {
  const on = new Map(); // 지금 건네고 있는 말: 번호 → 프로그램
  let reading = null,
    again = false,
    read = 0,
    swept = 0,
    held = false;
  const cfg = () => load(),
    off = () => !cfg().chats;
  // 화면이 꺼지는 바람에 답을 못 기다린 말. 대화에 닿았으면 그 뒤는 대화가 보여 준다
  db.prepare(
    "UPDATE command SET done=?,result='화면이 꺼져서 보내지 못했을 수 있어요. 대화를 보고 다시 보내 주세요' WHERE verb='ask' AND done IS NULL AND result IN ('보냄','처리 중')",
  ).run(now());
  async function refresh() {
    // 대화를 다시 읽어 싣는다. 읽는 중에 또 부르면 끝난 뒤 한 번 더
    if (reading) {
      again = true;
      return reading;
    }
    reading = (async () => {
      do {
        again = false;
        const { folders, groups, machines } = cfg(),
          r = await call('rooms.mjs', { folders, groups });
        if (r.code) console.error(`채팅: ${r.err || '읽지 못함'}`);
        else if (!off())
          report(
            db,
            HOST,
            { jobs: [{ ...JSON.parse(r.out), place: machines.find(m => m.id === HOST)?.name ?? '' }], read: ['chats'] },
            now(),
          );
        read = now();
      } while (again);
    })();
    try {
      await reading;
    } finally {
      reading = null;
    }
  }
  async function hand(id) {
    const q = handOver(db, HOST, id, now()),
      r = await call('reply.mjs', q, {
        limit: LIMIT,
        start: p => on.set(id, p),
        line: s => db.prepare('UPDATE command SET doing=? WHERE id=?').run(String(s).slice(0, 300), id),
      });
    on.delete(id);
    await refresh().catch(e => console.error(e.message)); // 답을 먼저 싣고 끝났다고 적는다. 거꾸로면 그 사이에 말이 사라져 보인다
    finish(db, HOST, { id, result: r.code === 0 ? 'ok' : r.err || '답을 받지 못했습니다', out: r.out }, now());
    serve();
  }
  function serve() {
    // 줄 선 말을 내준다. 한 대화에 하나씩(hub의 queued), 멈추라고 한 것은 멈춘다
    if (off()) return;
    for (const c of db.prepare("SELECT id FROM command WHERE verb='ask' AND done IS NULL AND halt=1").all()) on.get(c.id)?.kill('SIGTERM');
    const l = queued(db, HOST, now());
    held = l.held;
    for (const c of waiting(
      db,
      HOST,
      now(),
      l.filter(c => c.verb === 'ask'),
    ))
      hand(c.id).catch(e => console.error(`채팅: ${e.message}`));
  }
  const kept = () => existsSync(HOME) && readdirSync(HOME).some(d => ['hold.json', 'mail'].some(f => existsSync(join(HOME, d, f))));
  async function tick() {
    // 누가 채팅을 보고 있거나 끝나기를 기다리는 말이 있으면 자주, 아니면 2분에 한 번 읽는다
    if (off()) return void db.prepare("DELETE FROM job WHERE host=? AND source='chats'").run(HOST);
    if (now() - swept >= 60 && kept()) {
      swept = now();
      call('sweep.mjs', {}).then(r => r.err && console.error(`채팅: ${r.err}`));
    }
    if (eyes(HOST, now()) || held || now() - read >= 120) await refresh();
    serve();
  }
  return { serve, tick, refresh };
}
