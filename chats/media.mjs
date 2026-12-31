// 대화에 나온 결과물(그림, 영상, 페이지)을 화면에 내준다. 어느 파일인지는 rooms.mjs가 적은 media.json에만 있다. 원본은 읽기만 하고 복사하지 않는다.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { shot } from './apps.mjs';
import { json } from './rooms.mjs';
import { hide } from './talk.mjs';

// 번호 → { path, v, w }. 그사이 지워졌거나 바뀐 파일은 내주지 않는다(번호에 크기와 고친 때가 들어 있다). 사용자가 붙인 사진은 번호가 내용이라 그대로 믿는다
export const media = id => {
  const m = json('media.json')[id],
    now = m && shot(m.path);
  return now && (now.id === id || m.path.endsWith(`/pics/${id}.jpg`)) ? now : null;
};
// 페이지는 화면이 바깥과 끊어 보여 준다. 같은 폴더 아래의 모양·스크립트·그림은 안에 넣고, 그 밖의 것은 안 나온다. 열쇠처럼 보이는 글자는 가린다
export function pack(path) {
  const dir = dirname(path),
    get = (u, how) => {
      const f = resolve(dir, decodeURI(u.split(/[?#]/)[0]));
      if (!f.startsWith(dir + '/')) throw new Error('폴더 밖');
      return readFileSync(f, how);
    },
    swap = (s, re, make) =>
      s.replace(re, (m, ...a) => {
        try {
          return make(...a);
        } catch {
          return m;
        }
      });
  let s = readFileSync(path, 'utf8');
  s = swap(s, /<link\b(?=[^>]*stylesheet)[^>]*?href=["']([^"':>]+)["'][^>]*>/gi, u => `<style>${get(u, 'utf8')}</style>`);
  s = swap(
    s,
    /<script\b([^>]*?)\ssrc=["']([^"':>]+)["']([^>]*)>\s*<\/script>/gi,
    (a, u, b) => `<script${a}${b}>${get(u, 'utf8').replaceAll('</script', '<\\/script')}</script>`,
  );
  return swap(
    s,
    /(<img\b[^>]*?\ssrc=["'])([^"':>]+\.(png|jpe?g|webp|gif|svg))(?=["'])/gi,
    (a, u, e) => `${a}data:image/${e === 'svg' ? 'svg+xml' : e.replace('jpg', 'jpeg')};base64,${get(u, 'base64')}`,
  )
    .split('\n')
    .map(hide)
    .join('\n');
}
