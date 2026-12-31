#!/usr/bin/env node
// 컴퓨터마다 한 번 돌고 끝난다. 표준입력으로 설정을 받고 표준출력으로 JSON 한 줄을 낸다. 멀리 있는 서버에서는 ssh가 이 파일을 부른다.
//   { op: 'report', cfg, commands }  목록·지난 회차·결과물을 읽는다. commands는 화면에서 누른 버튼(없으면 읽기만 한다)
//   { op: 'look', cfg, items: [{ source, key, rule }] }  작업 하나를 자세히: 명령, 로그 끝부분, 규칙을 대 보면 무엇이 걸리는지
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { act } from './act.mjs';
import { collect, journal, lined, posts, readTail } from './collect.mjs';

const { op, cfg, commands = [], items = [] } = JSON.parse(readFileSync(0, 'utf8')),
  now = Math.floor(Date.now() / 1000),
  full = p => p?.replace(/^(~|\$HOME|\$\{HOME\})(?=\/)/, homedir());
cfg.state = full(cfg.state);
for (const r of cfg.rules ?? []) for (const k of ['log', 'file']) if (r[k]) r[k] = full(r[k]);
if (cfg.buttons) {
  const on = ['start', 'stop'];
  cfg.can = { cron: on, 'systemd-user': on, docker: on, windows: on, codex: on, systemd: process.getuid?.() === 0 ? on : [] };
} // 맥의 launchd는 읽기만 한다
const logOf = j => j.log ?? full(/>>?\s*"?((?:\/|~\/|\$HOME\/)[^\s"';&|]+)/.exec(j.source === 'cron' ? (j.raw ?? j.cmd ?? '') : '')?.[1]),
  show = found => found.jobs.map(j => ({ ...j, log: [logOf(j)].filter(p => p && p !== '/dev/null')[0] }));

const script = cmd => {
  // 명령이 부르는 스크립트의 앞부분. 이름은 코드를 읽고 짓는다
  const dir = full(/(?:^|&&|;)\s*cd\s+["']?([^\s"'&;]+)/.exec(cmd ?? '')?.[1]) ?? homedir();
  for (const [, p] of (cmd ?? '').replace(/\d?>.*$/, '').matchAll(/(?:^|[\s"'=])([^\s"'=]+\.(?:sh|py|[cm]?js|ts|rb|pl|php))\b/g)) {
    const f = resolve(dir, full(p));
    if (existsSync(f) && statSync(f).isFile()) return { path: f, text: readFileSync(f, 'utf8').slice(0, 5000) };
  }
};
if (op === 'look') {
  const jobs = show(collect(cfg, now));
  console.log(
    JSON.stringify(
      items.map(({ source, key, rule = {} }) => {
        const j = jobs.find(x => x.source === source && x.key === key);
        if (!j) return { error: '지금 이 컴퓨터에 없는 작업' };
        const log = full(rule.log) ?? j.log,
          unit = source.startsWith('systemd') && !log;
        let lines = [],
          why = '';
        try {
          lines = unit
            ? journal(source === 'systemd-user' ? ['--user'] : [], key.replace('.timer', '.service'), ['-n', '400'])
            : log
              ? (statSync(log), lined(readTail(log, 3e5), now))
              : [];
        } catch (e) {
          why = String(e.stderr || e.message)
            .trim()
            .split('\n')[0]
            .slice(0, 200);
        }
        const hits = re => re && lines.filter(l => new RegExp(re).test(l.text)),
          few = l => l && { n: l.length, last: l.slice(-3).map(x => x.text.slice(0, 300)), timed: l.some(x => x.at) };
        const said = (rule.say ?? []).map(([re, to]) => {
          const l = hits(re).at(-1),
            m = l && new RegExp(re).exec(l.text);
          return m ? to.replace(/\$(\d)/g, (_, k) => m[k] ?? '') : null;
        });
        return {
          job: j,
          log: unit ? '시스템 기록(journal)' : log,
          why,
          total: lines.length,
          tail: lines.slice(-40).map(l => l.text.slice(0, 300)),
          script: script(j.cmd),
          said_last: j.post?.text?.slice(0, 1500),
          ok: few(hits(rule.ok)),
          bad: few(hits(rule.bad)),
          said,
        };
      }),
    ),
  );
} else {
  let found = collect(cfg, now);
  const done = [];
  for (const c of commands) {
    let result = 'ok',
      out = '';
    try {
      out = act(cfg, found.jobs, c) ?? '';
    } catch (e) {
      out = e.out ?? '';
      result = String(e.stderr || e.stdout || e.message)
        .trim()
        .split('\n')
        .at(-1)
        .slice(0, 200);
    }
    done.push({ id: c.id, result, out });
  }
  if (commands.length) found = collect(cfg, now);
  const skip = new Set((cfg.hidden ?? []).map(h => h.source + '\n' + h.key)),
    jobs = show(found).filter(j => cfg.all || !skip.has(j.source + '\n' + j.key)),
    keys = new Set(jobs.map(j => j.key));
  console.log(
    JSON.stringify({
      jobs,
      read: found.read,
      failed: found.failed,
      posts: cfg.quiet ? [] : posts(cfg, now, jobs).filter(p => keys.has(p.job)),
      done,
    }),
  );
  if (!cfg.quiet) {
    mkdirSync(cfg.state, { recursive: true });
    writeFileSync(join(cfg.state, 'runs.json'), JSON.stringify({ at: now }));
  } // 지난 회차를 여기까지 보냈다
}
