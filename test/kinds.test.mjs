import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { folders, plan, root, sorter } from '../chats/kinds.mjs';
const H = mkdtempSync('/var/tmp/kinds-'),
  S = `${H}/.agent-office`;
after(() => rmSync(H, { recursive: true }));
for (const d of ['work/roof/src/deep', 'work/door', 'old/roof', 'loose/a', 'Documents/Codex/2026-12-30/1'])
  mkdirSync(`${H}/${d}`, { recursive: true });
mkdirSync(`${H}/work/roof/.git`);
writeFileSync(`${H}/work/door/AGENTS.md`, '');
writeFileSync(`${H}/AGENTS.md`, ''); // 집 폴더에 둔 글은 프로젝트의 표시가 아니다

test('프로젝트: 표시가 있는 가장 가까운 윗폴더, 없으면 그 폴더. 집 폴더와 그 위, 임시 폴더는 아니다', () => {
  const at = d => root(d, H, S).replace(H, '~');
  assert.equal(at(`${H}/work/roof/src/deep`), '~/work/roof');
  assert.equal(at(`${H}/work/door`), '~/work/door');
  assert.equal(at(`${H}/loose/a`), '~/loose/a');
  for (const d of [H, '/', '/var', `${H}/없음`, `${S}/ask`, '/tmp/x', 'work', '', undefined, `${H}/Documents/Codex/2026-12-30/1`])
    assert.equal(at(d), '', d);
});
test('이름이 같은 폴더가 둘이면 윗폴더 이름을 붙인다. 묶음은 사용자가 정한 것이 먼저다', () => {
  const l = folders([`${H}/work/roof/src`, `${H}/work/roof`, `${H}/old/roof`, `${H}/work/door`, H], H, S);
  assert.deepEqual(
    l.map(d => d.name),
    ['door', 'roof (old)', 'roof (work)'],
  );
  const groups = [{ name: '집 고치기', folders: ['roof (work)', '없는 폴더'] }],
    sort = sorter(l, groups, H, S);
  assert.deepEqual(sort(`${H}/work/roof/src`), { kind: '집 고치기', sub: 'roof (work)', dir: 'roof (work)' });
  assert.deepEqual(sort(`${H}/work/door`), { kind: '프로젝트', sub: 'door', dir: 'door' });
  assert.deepEqual(sort(H), { kind: '그 밖', sub: '', dir: '' });
  assert.deepEqual(plan(groups), [
    ['집 고치기', ['roof (work)', '없는 폴더']],
    ['프로젝트', []],
    ['그 밖', []],
  ]);
});
