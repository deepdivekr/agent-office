import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

function client(t, home, slow = false) {
  const env = { HOME: home, AGENT_OFFICE_HOME: home, PATH: home, SLOW: slow ? '1' : '' };
  const p = spawn(process.execPath, ['--no-warnings', fileURLToPath(new URL('../mcp.mjs', import.meta.url))],
    { env, stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(async () => {
    if (p.exitCode !== null || p.signalCode !== null) return;
    const done = once(p, 'close');
    p.stdin.end();
    await done;
  });
  const lines = createInterface({ input: p.stdout });
  let id = 0;
  return async (name, args = {}) => {
    const reply = once(lines, 'line', { signal: AbortSignal.timeout(10000) });
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }) + '\n');
    const { result } = JSON.parse((await reply)[0]), text = result.content[0].text;
    return { error: !!result.isError, body: text.startsWith('{') ? JSON.parse(text) : text };
  };
}

test('설정 잠금 대기 시간이 지나면 덮어쓰지 않고, 잠금이 풀리면 다시 저장한다', async t => {
  const home = mkdtempSync(join(tmpdir(), 'ao-busy-')), file = join(home, 'config.json');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const call = client(t, home), lock = new DatabaseSync(join(home, 'config.lock.db'));
  try {
    lock.exec('BEGIN IMMEDIATE');
    const r = await call('settings', { owner: 'first' });
    assert.equal(r.error, true);
    assert.equal(r.body.code, 'CONFIG_CONFLICT');
    assert.equal(existsSync(file), false);
    assert.equal(existsSync(file + '.bak'), false);
  } finally { lock.close(); }
  assert.equal((await call('settings', { owner: 'second' })).body.owner, 'second');
  assert.equal(JSON.parse(readFileSync(file)).owner, 'second');
});

test('첫 저장 충돌, 백업 실패, 같은 길이의 외부 수정과 삭제를 안전하게 처리한다', async t => {
  const home = mkdtempSync(join(tmpdir(), 'ao-config-')), old = process.env.AGENT_OFFICE_HOME;
  t.after(() => rmSync(home, { recursive: true, force: true }));
  process.env.AGENT_OFFICE_HOME = home;
  const { load, save, FILE, ConfigConflict } = await import('../office.mjs').finally(() => {
    if (old === undefined) delete process.env.AGENT_OFFICE_HOME;
    else process.env.AGENT_OFFICE_HOME = old;
  });
  assert.equal(FILE, join(home, 'config.json'));
  const first = load(), stale = load();
  assert.deepEqual(readdirSync(home), []);
  first.owner = 'one';
  save(first);
  assert.throws(() => save(stale), ConfigConflict);
  assert.throws(() => save({ ...first }), ConfigConflict);
  const original = readFileSync(FILE, 'utf8'), bak = FILE + '.bak';
  assert.equal(existsSync(bak), false);
  mkdirSync(bak);
  first.buttons = true;
  assert.throws(() => save(first));
  assert.equal(readFileSync(FILE, 'utf8'), original);
  assert.ok(!readdirSync(home).some(f => f.endsWith('.tmp')));
  rmSync(bak, { recursive: true });
  save(first);
  assert.equal(readFileSync(bak, 'utf8'), original);
  if (process.platform !== 'win32') {
    for (const f of [FILE, bak]) assert.equal(statSync(f).mode & 0o777, 0o600);
  }
  const edited = readFileSync(FILE, 'utf8').replace('one', 'two');
  writeFileSync(FILE, edited);
  assert.throws(() => save(first), ConfigConflict);
  assert.equal(readFileSync(FILE, 'utf8'), edited);
  const fresh = load();
  rmSync(FILE);
  assert.throws(() => save(fresh), ConfigConflict);
  assert.equal(existsSync(FILE), false);
  assert.equal(readFileSync(bak, 'utf8'), original);
});

test('MCP 두 개: 탐색 중 저장된 칸·서버·설정을 예전 설정으로 덮어쓰지 않는다', { skip: process.platform === 'win32' }, async t => {
  const home = mkdtempSync(join(tmpdir(), 'ao-race-')), file = join(home, 'config.json');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const initial = { machines: [{ id: 'lab', name: '연구실', ssh: 'lab' }], custom: { keep: true } };
  writeFileSync(file, JSON.stringify(initial));
  // 실제 워커나 스케줄러 없이, 느린 쪽이 설정을 읽고 ssh를 부른 뒤에만 다른 쪽을 진행시킨다.
  writeFileSync(join(home, 'ssh'), `#!${process.execPath}
const fs = require('node:fs'), { HOME, SLOW } = process.env;
const { op, items } = JSON.parse(fs.readFileSync(0, 'utf8'));
if (SLOW && fs.existsSync(HOME + '/pause')) {
  fs.writeFileSync(HOME + '/ready', '');
  const until = Date.now() + 8000;
  while (fs.existsSync(HOME + '/pause') && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
}
const jobs = ['a','b','c'].map(key => ({ key, source: 'cron', name: key, enabled: true, kind: 'schedule' }));
console.log(JSON.stringify(op === 'look' ? items.map(() => ({ job: jobs[0] })) : { jobs, failed: [] }));
`, { mode: 0o700 });
  const slow = client(t, home, true), fast = client(t, home);
  const ids = (await fast('scan')).body.machines[0].jobs.map(j => j.id);
  const card = (id, name, i) => ({ id, name, what: '소식을 모음', cat: 'news', icon: 'newspaper', jobs: [{ id: ids[i], name }] });
  const change = { cards: [card('market', '시장', 0)] };
  const pause = join(home, 'pause'), ready = join(home, 'ready');
  async function overlap(name, args, edit) {
    writeFileSync(pause, '');
    const pending = slow(name, args);
    try {
      for (let i = 0; i < 400 && !existsSync(ready); i++) await delay(10);
      assert.ok(existsSync(ready), '느린 쪽이 ssh를 부르지 않음');
      await edit();
    } finally { rmSync(pause, { force: true }); }
    const result = await pending;
    rmSync(ready);
    assert.equal(result.error, true, JSON.stringify({ result, config: JSON.parse(readFileSync(file)) }));
    assert.equal(result.body.saved, false);
    assert.equal(result.body.code, 'CONFIG_CONFLICT');
    assert.match(result.body.fix.join(), /scan/);
  }
  let current, backup;
  await overlap('save', change, async () => {
    assert.equal((await fast('save', { cards: [card('news', '뉴스', 1)], hide: [ids[2]] })).body.saved, true);
    assert.equal((await fast('machine', { id: 'vm', ssh: 'vm' })).body.added, 'vm');
    assert.equal((await fast('settings', { owner: 'me', buttons: true })).body.owner, 'me');
    current = readFileSync(file);
    backup = readFileSync(file + '.bak');
  });
  assert.deepEqual(readFileSync(file), current);
  assert.deepEqual(readFileSync(file + '.bak'), backup);
  assert.equal((await slow('save', change)).body.saved, true);
  assert.deepEqual(readFileSync(file + '.bak'), current);
  const cfg = JSON.parse(readFileSync(file));
  assert.deepEqual(cfg.cards.map(c => c.id), ['news', 'market']);
  assert.deepEqual(cfg.machines.map(m => m.id), ['lab', 'vm']);
  assert.deepEqual(cfg.hidden, [{ machine: 'lab', source: 'cron', key: 'c' }]);
  assert.deepEqual([cfg.owner, cfg.buttons, cfg.custom], ['me', true, initial.custom]);

  await overlap('machine', { id: 'new', ssh: 'new' }, async () => {
    assert.equal((await fast('machine', { id: 'vm', remove: true })).body.removed, 'vm');
  });
  assert.deepEqual(JSON.parse(readFileSync(file)).machines, initial.machines);
});
