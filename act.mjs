// 버튼이 실제로 하는 일. 방금 이 컴퓨터에서 읽은 목록에 있는 작업이고, 설정에서 버튼을 켰을 때(cfg.can)만 한다. 지우기는 없다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OFF, POWERSHELL, codexFile, cronEntries } from './collect.mjs';

const run = (cmd, args, input) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 100000, input, stdio: ['pipe', 'pipe', 'pipe'] });

export function editCrontab(text, key, verb) {
  const hit = cronEntries(text).filter(e => e.key === key);
  if (hit.length !== 1) throw new Error(`crontab에서 줄을 하나로 특정하지 못함 (${hit.length}개)`);
  const { raw, off } = hit[0],
    lines = text.split('\n'),
    i = lines.indexOf(raw);
  if (verb === 'stop' && !off) lines[i] = OFF + raw;
  else if (verb === 'start' && off) lines[i] = raw.slice(OFF.length);
  return lines.join('\n');
}

// Codex 앱의 자동 작업: 앱이 켜고 끌 때 고치는 두 줄(status·updated_at)만 바꾼다. DB는 앱이 스스로 맞춘다. 오래 꺼 둔 것을 켜면 앱이 밀린 회차를 바로 한 번 돌릴 수 있다.
export function editAutomation(text, verb, at) {
  const st = /^status = "(?:ACTIVE|PAUSED)"/gm,
    up = /^updated_at = \d+/gm;
  if (text.match(st)?.length !== 1 || text.match(up)?.length !== 1) throw new Error('Codex 자동 작업 파일의 모양이 달라 바꾸지 않음');
  return text.replace(st, `status = "${verb === 'start' ? 'ACTIVE' : 'PAUSED'}"`).replace(up, `updated_at = ${at}`);
}
export const windowsCommand = (name, verb) => {
  const t = `-TaskPath '\\' -TaskName '${name.replace(/['\u2018-\u201b]/g, '$&$&')}' -ErrorAction Stop`;
  return `${verb === 'start' ? 'Enable' : 'Disable'}-ScheduledTask ${t} | Out-Null; [string](Get-ScheduledTask ${t}).State`;
};

// 봇마다 다른 후속 동작(예: 보고서 제출). 무엇을 돌릴지는 config.json의 규칙에만 있고(MCP로는 넣지 못한다), 화면에서는 동작 이름과 칸 값만 온다.
// 칸 값은 날짜·시각 모양만 받고, 셸 없이 인자로 넘긴다. submit이 아니면 미리 보기(규칙의 submit 인자를 붙이지 않는다).
export const WHEN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export function action(rule, id, submit, args = {}) {
  const a = rule?.actions?.find(x => x.id === id),
    out = [];
  if (!a) throw new Error('이 작업에 없는 동작');
  for (const f of a.fields) if (!WHEN.test(args[f.name] ?? '')) throw new Error(`${f.label}: 날짜와 시각이 필요합니다`);
  const val = Object.fromEntries(a.fields.map(f => [f.name, args[f.name]])),
    hide = a.hide && new RegExp(a.hide);
  const keep = t =>
    String(t ?? '')
      .split('\n')
      .filter(l => l.trim() && !hide?.test(l))
      .join('\n');
  const must = a.must && !submit && new RegExp(a.must); // 미리 보기에서 봇이 '맞다'고 해야만 됨으로 친다. 허브는 그때만 제출을 이어서 내준다
  for (const [i, step] of a.steps.entries()) {
    const argv = [...step.map(s => s.replace(/\{(\w+)\}/g, (m, k) => val[k] ?? m)), ...(submit ? a.submit : [])];
    try {
      out.push(
        keep(
          execFileSync(argv[0], argv.slice(1), {
            encoding: 'utf8',
            cwd: a.cwd,
            timeout: (a.timeout ?? 100) * 1000,
            stdio: ['ignore', 'pipe', 'pipe'],
          }),
        ),
      );
    } catch (e) {
      e.out = [...out, keep(e.stdout), submit && i ? `※ 앞의 ${i}단계는 이미 제출됐습니다. 다시 제출하면 겹칩니다.` : '']
        .filter(Boolean)
        .join('\n\n');
      throw e;
    }
    if (must && !must.test(out.at(-1)))
      throw Object.assign(
        new Error(
          out
            .at(-1)
            .split('\n')
            .find(l => /불일치/.test(l)) ?? '등록 창에 들어간 값을 확인하지 못함',
        ),
        { out: out.join('\n\n') },
      );
  }
  return out.join('\n\n');
}

export function act(cfg, jobs, { key, verb, args }) {
  const job = jobs.find(j => j.key === key);
  if (!job) throw new Error('목록에 없는 작업');
  const m = /^(try|act):(\w+)$/.exec(verb);
  if (m)
    return action(
      (cfg.rules ?? []).find(r => r.source === job.source && r.key === key),
      m[2],
      m[1] === 'act',
      args,
    );
  if (!['start', 'stop'].includes(verb) || !(cfg.can?.[job.source] ?? []).includes(verb)) throw new Error('허용되지 않은 동작');
  const trash = join(cfg.state, 'trash'),
    at = new Date().toISOString().replace(/[:.]/g, '-');
  mkdirSync(trash, { recursive: true, mode: 0o700 });
  if (job.source === 'cron') {
    const before = run('crontab', ['-l']),
      after = editCrontab(before, key, verb);
    if (after === before) return;
    writeFileSync(join(trash, `${at}-crontab.txt`), before, { mode: 0o600 });
    run('crontab', ['-'], after);
    if (run('crontab', ['-l']) !== after) throw new Error('crontab이 의도대로 저장되지 않음');
  } else if (job.source === 'docker') run('docker', [verb, key]);
  else if (job.source === 'windows') {
    const now = run(POWERSHELL, ['-NoProfile', '-Command', windowsCommand(key, verb)]).trim();
    rmSync(join(cfg.state, 'windows.json'), { force: true }); // 한 시간 저장본을 버리고 바뀐 상태를 바로 읽는다
    if ((now === 'Disabled') !== (verb === 'stop')) throw new Error(`Windows 작업 스케줄러에서 바뀌지 않음 (${now})`);
  } else if (job.source === 'codex') {
    const f = codexFile(key),
      before = readFileSync(f, 'utf8'),
      after = editAutomation(before, verb, Date.now());
    writeFileSync(join(trash, `${at}-codex-${key}.toml`), before, { mode: 0o600 });
    writeFileSync(f + '.tmp-agent-office', after);
    renameSync(f + '.tmp-agent-office', f);
    rmSync(join(cfg.state, 'codex.json'), { force: true });
  } else
    run('systemctl', [...(job.source === 'systemd-user' ? ['--user'] : []), verb === 'start' ? 'enable' : 'disable', '--now', '--', key]);
}
