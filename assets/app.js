// 화면은 전부 서버가 그린다. 이 파일은 바뀐 자리만 갈아 끼우고 움직임을 붙인다. 꺼져 있어도 모든 링크와 버튼은 그대로 동작한다.
// 움직임 참고: Lucian UX/UI Prompt 096 098 328 459 462번 (MIT, © 2026 Seokwoooo, lucianlabs.dev/uxui-prompt)
const $ = (s, r = document) => r.querySelector(s),
  S = $('#sheet'),
  F = $('#folder'),
  body = document.body,
  base = () => location.pathname;
const doc0 = () => performance.now() / 1000;
let ahead = +body.dataset.now - doc0();
const clock = () => ahead + doc0(); // 서버의 시각
const two = n => String(n).padStart(2, '0'),
  at = () => new URL(location).searchParams.get('o');
let did = '',
  timer,
  bye,
  ready = new Map(),
  readyAt = -1e9;
// ── 바뀐 자리만 갈아 끼우기 ──
function sync(a, b) {
  if (a.id === 'zoom' || a.isEqualNode(b) || a.matches?.('.nm:focus-within') || (a.matches?.('.ph,.mk') && b.matches?.('.ph,.mk'))) return; // 확대·축소, 지금 고치는 이름, 붙인 사진과 표시, 보고 있는 결과물은 여기서만 안다
  if (a.nodeName !== b.nodeName || a.dataset?.k !== b.dataset?.k) return a.replaceWith(document.importNode(b, true));
  if (a.nodeType !== 1) return void (a.data = b.data);
  const keep = ['on', 'hold', 'vt'].filter(c => a.classList.contains(c)),
    x = a.matches('.slide') && a.style.getPropertyValue('--x');
  for (const { name } of [...a.attributes])
    if (!b.hasAttribute(name) && !(name === 'open' && a.matches('details'))) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.matches('.nm input')) a.value = a.defaultValue;
  a.classList.add(...keep);
  if (x && a.classList.contains('ok')) push(a, 1);
  const B = [...b.childNodes];
  B.forEach((y, i) => {
    const k = y.dataset?.k,
      z = k && [...a.children].find(c => c.dataset.k === k);
    if (z && z !== a.childNodes[i]) a.insertBefore(z, a.childNodes[i] ?? null); // 차례가 바뀐 칸은 옮긴다
    a.childNodes[i] ? sync(a.childNodes[i], y) : a.append(document.importNode(y, true));
  });
  while (a.childNodes.length > B.length) a.lastChild.remove();
}
const parse = t => new DOMParser().parseFromString(t, 'text/html');
async function get(u, o) {
  const r = await fetch(u, o),
    t = await r.text();
  if (!r.ok) {
    let m = '';
    try {
      m = JSON.parse(t).error;
    } catch {
      /* 글이 아님 */
    }
    throw new Error(m || '연결이 끊겼어요');
  }
  return [parse(t), r.url];
}
function put(d) {
  if (d.body.dataset.v !== body.dataset.v && ![...document.querySelectorAll('[name=text]')].some(i => i.value) && !$('.nm:focus-within'))
    return location.reload(); // 새 버전이 나왔다. 옛 스타일에 새 내용을 끼우면 화면이 깨진다
  ahead = +d.body.dataset.now - doc0();
  body.dataset.poll = d.body.dataset.poll;
  body.dataset.path = d.body.dataset.path;
  $('meta[name=theme-color]', document).content = $('meta[name=theme-color]', d).content;
  document.title = d.title;
  const was = J.clientWidth && look(),
    there = marks();
  sync($('main'), $('main', d));
  sync(F.firstElementChild, $('#folder', d).firstElementChild);
  lay(was);
  const T = $('#sheet', d),
    t = $('.toast', d),
    old = $('.toast'),
    n = S.querySelectorAll('.talk .r').length;
  if (t) t.remove();
  const room = () => $('.talk[data-k]', S),
    r = room(),
    k = r?.dataset.k,
    tall = r?.scrollHeight,
    low = S.scrollHeight - S.scrollTop - S.clientHeight < 90; // 대화는 맨 아래를 보고 있을 때만 새 글을 따라 내려간다
  if (S.open && T.open && !moving) {
    paint(T);
    const e = room();
    if (e?.dataset.k !== k || (e && low && e.scrollHeight !== tall)) end();
    const l = S.querySelectorAll('.talk .r');
    if (!e && l.length > n) l[l.length - 1].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  arrive(there);
  if (t && old?.dataset.k !== t.dataset.k) toast(t);
  else if (!t && old?.dataset.k) old.remove();
  dress();
  dots();
}
function paint(T) {
  S.dataset.o = T.dataset.o;
  S.className = `${T.className}${S.classList.contains('vt') ? ' vt' : ''}`;
  const y = S.style.translate;
  S.setAttribute('style', T.getAttribute('style'));
  S.style.translate = y;
  sync(S.firstElementChild, T.firstElementChild);
}
// T3 Code에서 배운 것(MIT, pingdotgg/t3code의 #55396 #60961): 글자를 치는 동안에는 나머지 화면을 다시 그리지 않는다
let typed = -1e9;
const typing = () => performance.now() - typed < 700,
  busy = () => typing() || air.size || grip || y0 !== null || moving || document.hidden;
async function refresh(u) {
  clearTimeout(timer);
  if (!busy())
    try {
      const here = location.href,
        x = new URL(u ?? here);
      if (did) x.searchParams.set('did', did);
      const [d] = await get(x);
      if (here === location.href && !busy()) put(d);
    } catch {
      /* 다음 번에 다시 받는다 */
    }
  if (clock() - readyAt > 120 && !document.hidden) warm();
  clearTimeout(timer);
  timer = setTimeout(refresh, typing() ? 800 : (+body.dataset.poll || 30) * 1000);
}
async function warm() {
  readyAt = clock();
  try {
    const [d] = await get('/sheets?at=' + base());
    ready = new Map([...d.querySelectorAll('dialog')].map(x => [x.dataset.o, x]));
  } catch {
    /* 없어도 누르면 받아 온다 */
  }
} // 누르면 바로 열리게 상세를 미리 받아 둔다
async function send(form, more, back) {
  // back: 보내지 못했을 때 되돌릴 것
  const f = new URLSearchParams(new FormData(form));
  for (const [k, v] of Object.entries(more ?? {})) f.set(k, v);
  try {
    const [d, u] = await get(form.getAttribute('action'), { method: 'POST', body: f });
    did = new URL(u).searchParams.get('did') ?? did;
    const c = new URL(u).searchParams.get('c') ?? '';
    if (S.open && c && (c !== seat || new URL(location).searchParams.has('r'))) {
      history.replaceState(history.state, '', u);
      seat = c;
    } // 다른 AI에게 넘기면 새 대화로 옮겨 가고, 결과물을 보다 보냈으면 대화로 돌아온다
    ready.clear();
    readyAt = -1e9;
    if (S.open && !new URL(u).searchParams.has('o')) shut();
    /* 숨기면 서버가 상세 없이 돌려보낸다 */ if (new URL(location).searchParams.has('ask'))
      go(base() + '?o=' + encodeURIComponent(at()), true);
    put(d);
  } catch (e) {
    say(e.message);
    if (form.matches('.name')) {
      form.reset();
      fit($('.nm', form));
    }
    back?.();
    refresh();
  }
  clearTimeout(timer);
  timer = setTimeout(refresh, (+body.dataset.poll || 30) * 1000);
}
function toast(t) {
  $('.toast')?.remove();
  clearTimeout(bye);
  const e = document.importNode(t, true);
  (S.open ? S : body).append(e);
  if (!('wait' in e.dataset))
    bye = setTimeout(() => {
      e.remove();
      did = '';
    }, 4000);
}
const say = m => {
  const e = document.createElement('div');
  e.className = 'toast';
  e.setAttribute('role', 'status');
  e.textContent = m;
  toast(e);
};
// ── 누른 칸이 그대로 커져 상세가 되고, 닫으면 그 칸으로 돌아간다. 지원하지 않는 브라우저에서는 그냥 떠오른다 ──
const VT = document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches;
let from = null,
  seat = new URL(location).searchParams.get('c') ?? '';
const tile = id =>
  [...document.querySelectorAll(`#folder[open] [data-open="${CSS.escape(id ?? '')}"],main [data-open="${CSS.escape(id ?? '')}"]`)]
    .map(b => b.closest('.b') ?? b.closest('.w'))
    .find(e => e?.offsetWidth) ??
  (J.offsetWidth
    ? $('.fold .w', J)
    : seat && [...document.querySelectorAll(`#chats a[href*="c=${CSS.escape(seat)}"]`)].find(e => e.offsetWidth)) ??
  null; // seat: 채팅에서 열어 둔 대화. 그 줄이 커져 대화가 된다
const name = (e, n) => {
  if (e) e.style.viewTransitionName = n;
};
let moving = null,
  queue = Promise.resolve();
const next = f => (queue = queue.then(f).catch(e => console.error(e))); // 빠르게 눌러도 하나씩 차례로
function morph(a, b, act, twin = () => [], as = 'card') {
  // twin: 함께 옮겨 갈 작은 것들(폴더의 아이콘). 부를 때마다 지금 보이는 것을 준다
  if (!VT || !a) return act();
  moving?.skipTransition();
  document.querySelectorAll('[style*="view-transition-name"]').forEach(e => name(e, ''));
  name(a, as);
  const few = () => twin().forEach((e, i) => name(e, 'm' + i));
  few();
  const t = (moving = document.startViewTransition(() => {
    name(a, '');
    twin().forEach(e => name(e, ''));
    act();
    name(b(), as);
    few();
  }));
  t.ready.catch(() => {});
  t.finished
    .catch(() => {})
    .then(() => {
      if (moving === t) {
        moving = null;
        name(b(), '');
        twin().forEach(e => name(e, ''));
      }
    });
  return t.updateCallbackDone;
}
const tiny = id => document.documentElement.toggleAttribute('data-tiny', !!tile(id)?.matches('.b')); // 아이콘만 한 칸은 화면만 하게 늘리지 않는다
const hide = () =>
  next(() => {
    if (S.open) {
      tiny(from);
      return morph(
        S,
        () => tile(from),
        () => {
          const t = $('.toast', S);
          S.close();
          if (t) body.append(t);
        },
        () => icon(from),
      );
    }
  });
const show = T =>
  next(() => {
    const id = (from = T.dataset.o);
    S.classList.toggle('vt', !!VT && !!tile(id));
    if (S.open) return paint(T);
    tiny(id);
    return morph(
      tile(id),
      () => S,
      () => {
        S.replaceChildren(document.importNode(T.firstElementChild, true));
        paint(T);
        lift();
      },
      () => icon(id),
    );
  });
const end = () => {
  const t = $('.talk[data-k]', S),
    p = t && !$('.want', t) && [...t.children].findLast(e => e.matches('p'));
  S.scrollTop =
    !t || $('.mk', t) ? 0 : p ? S.scrollTop + p.getBoundingClientRect().top - S.getBoundingClientRect().top - 84 : S.scrollHeight;
}; // 대화는 마지막으로 한 말부터, 허락할 일이 있으면 그 버튼이 보이게
function lift() {
  S.removeAttribute('open');
  S.showModal();
  end();
  S.style.translate = '';
  const t = $('.talk', S);
  if (t) t.scrollTop = t.lastElementChild?.previousElementSibling?.offsetTop ?? 0;
  dress();
}
// 대화는 미리 받아 둔 것이 없다. 받아 오는 동안 서버가 실어 둔 빈 틀(#sk)에 누른 줄의 이름만 옮겨 적어 먼저 띄운다
function bones(u, id) {
  const c = new URL(u, location).searchParams,
    k = c.get('c'),
    t = $('#sk', document)?.content.firstElementChild;
  if (!t || t.dataset.o !== id || !k || c.has('r') || $('.ask[data-k]', S)?.dataset.k === 's:' + k) return null; // 보고 있던 대화 안에서 옮겨 갈 때는 그대로 둔다
  const row = [...document.querySelectorAll('#chats a[href]')].find(a => new URL(a.href).searchParams.get('c') === k),
    T = t.cloneNode(true);
  const h = $('h2', T),
    b = row && $('b', row);
  if (b) h.innerHTML = b.innerHTML;
  else h.textContent = row?.textContent.trim() || row?.getAttribute('aria-label') || '';
  return T;
}
async function open(u, id) {
  // 미리 받아 둔 것이 있으면 바로 열고, 새것은 열린 뒤에 갈아 끼운다
  const sk = ready.get(id) ? null : bones(u, id),
    T = ready.get(id) ?? sk;
  seat = new URL(u, location).searchParams.get('c') ?? '';
  if (T && (sk || !S.open)) show(T);
  try {
    const [d] = await get(u),
      N = $('#sheet', d);
    await queue;
    await moving?.finished.catch(() => {});
    if (new URL(u, location).href !== location.href) return; // 그사이 다른 데로 갔으면 늦게 온 답은 버린다
    if (S.open || !N.open) put(d);
    else {
      show(N);
      put(d);
    }
  } catch (e) {
    if (!T || sk)
      location.href = u; // 빈 틀만 띄워 둔 채로 남기지 않는다
    else say(e.message);
  }
}
const folder = on =>
  next(() => {
    // 폴더 칸이 그대로 커져 열리고, 안의 아이콘도 제자리에서 커진다
    if (F.open === on) return;
    const c = $('.fold .w', J),
      minis = () => [...$('.minis', J).children].filter(e => !e.hidden && e.offsetHeight).slice(0, 15),
      big = () => minis().map(m => $(`.b[data-at="${m.dataset.at}"] .app`, F));
    F.classList.toggle('vt', !!VT);
    return morph(
      !c?.offsetWidth ? null : on ? c : F,
      () => (on ? F : c),
      () => {
        if (!on) return F.close();
        F.removeAttribute('open');
        F.showModal();
      },
      () => (F.open ? big() : minis()),
    );
  });
function go(u, swap) {
  // 주소가 바뀌면 화면이 따라간다
  const x = new URL(u, location),
    id = x.searchParams.get('o'),
    deep = (history.state?.deep ?? 0) + 1;
  if (x.searchParams.has('f')) {
    if (!pinched()) {
      history.pushState({ f: 1 }, '', x);
      folder(true);
    }
    return;
  }
  if (!id) return x.pathname === base() ? shut() : tab(x.pathname);
  if (x.pathname !== base()) return void (location.href = x.href);
  swap ? history.replaceState(history.state, '', x) : history.pushState({ deep }, '', x);
  fold(false);
  open(x.href, id);
}
const shut = () => {
  const h = history.state;
  if (h?.deep) history.go(-h.deep);
  else if (h?.f) history.back();
  else {
    history.replaceState(null, '', base());
    hide();
    folder(false);
  }
};
function tab(path) {
  const k = ['/', '/jobs', '/chat'].indexOf(path);
  if (path !== base()) history.pushState(null, '', path);
  $('.seg').dataset.at = k;
  [$('#today'), J, $('#chats')].forEach((e, n) => {
    e.hidden = n !== k;
    $('#t' + n).setAttribute('aria-selected', n === k);
  });
  body.dataset.path = path;
  scrollTo(0, 0);
  lay();
  readyAt = -1e9;
  refresh();
}
addEventListener('popstate', () => {
  E.close();
  const id = at();
  if (id) return open(location.href, id);
  if (S.open) hide();
  folder(new URL(location).searchParams.has('f'));
  if (body.dataset.path !== base()) {
    body.dataset.path = base();
    tab(base());
  } else refresh();
});
addEventListener('click', e => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if (pinched()) return e.preventDefault();
  if (E.open) {
    e.preventDefault();
    return void unsee();
  }
  const shot = e.target.closest('.shots a:not(.cm,.pg)');
  if (shot) {
    e.preventDefault();
    return void see(shot);
  }
  const z = e.target.closest('[data-z]');
  if (z) return void zoom(gi + +z.dataset.z);
  const a = e.target.closest('a[href]'),
    pick = e.target.closest('[data-one] button'),
    slide = e.target.closest('.slide button'),
    isl = e.target.closest('#isl');
  if (pick) choose(pick);
  else if (slide && e.detail)
    e.preventDefault(); // 눌러서는 보내지 않는다. 밀어야 한다(자판은 되묻는 화면으로)
  else if (isl) fold(!isl.classList.contains('on'));
  else if (a && !a.target && a.origin === location.origin) {
    e.preventDefault();
    if (!a.matches('.grab') || !dragged) go(a.href);
    dragged = false;
  } else if (e.target === S || e.target === F) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shut();
  }
  if (!isl) fold(false);
});
const ime = e => e.isComposing || e.keyCode === 229; // 한글을 조합하는 중의 키. isComposing만으로는 놓치는 브라우저가 있다(T3 Code의 composer-logic.ts)
addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.repeat && !ime(e) && e.target.matches('textarea') && matchMedia('(hover:hover)').matches) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
}); // PC에서는 엔터로 보낸다(한글을 쓰는 중에는 아니다)
const fit = l => (l.dataset.v = $('input', l).value || $('input', l).placeholder); // 이름 칸은 글 길이만큼
addEventListener('change', e => {
  const i = e.target;
  if (!i.matches('.nm input')) return;
  i.value = i.value.trim() || i.placeholder;
  fit(i.parentNode);
  if (i.value !== i.defaultValue) send(i.form);
});
addEventListener('keydown', e => {
  if (ime(e)) return;
  if (e.key === 'Escape' && e.target.matches('.nm input')) {
    e.preventDefault();
    e.target.value = e.target.defaultValue;
    fit(e.target.parentNode);
    e.target.blur();
  } else if (e.key === 'Escape' && E.open) {
    e.preventDefault();
    unsee();
  } else if (e.key === 'Escape') S.open || F.open || moving ? (e.preventDefault(), shut()) : fold(false);
});
addEventListener('submit', e => {
  const f = e.target,
    b = e.submitter,
    sw = $('.sw', f);
  if (f.method !== 'post') return;
  e.preventDefault();
  if (f.matches('.name')) return $('.nm input', f).blur();
  if (sw) {
    const on = sw.getAttribute('aria-checked') !== 'true',
      k = sw.dataset.sw;
    for (const s of k ? document.querySelectorAll(`[data-sw="${CSS.escape(k)}"]`) : [sw]) {
      freeze(s, on);
      s.setAttribute('aria-checked', on);
      (s.closest('dialog') ?? s.closest('.w,.bot'))?.classList.toggle(s.closest('.bot') ? 'no' : 'off', !on);
      if (s.closest('dialog') && !s.closest('.bot'))
        S.style.setProperty('--h', on ? (tile(k)?.style.getPropertyValue('--h') ?? '#889') : '#5b5e68');
    }
  }
  if (b?.name === 'mode') {
    const x = new URL(base(), location),
      v = new FormData(f);
    x.searchParams.set('o', at());
    x.searchParams.set('ask', v.get('a'));
    for (const [k, y] of v) if (k !== 'job' && k !== 'a') x.searchParams.set(k, y);
    return go(x.href);
  }
  if (b?.name === 'press') {
    if ('fix' in b.dataset) refill(b.dataset.fix, b.dataset.pics.split(',').filter(Boolean));
    return void send(f, { press: b.value });
  }
  const i = $('[name=text]', f),
    t = $('.talk', f.closest('.in') ?? f),
    ph = $('.ph', f),
    text = i?.value ?? '',
    kids = [...(ph?.children ?? [])],
    pix = kids.filter(k => !k.matches('.mc'));
  if (ph) {
    if (!text.trim() && !kids.length) return i.focus();
    if (loads) return void up.then(() => f.isConnected && f.requestSubmit());
  }
  send(f, b?.name && { [b.name]: b.value }, () => {
    if (i && !i.value) {
      i.value = text;
      ph?.append(...kids);
      jot(i);
    }
  });
  if (i) launch(f);
  if (i && t) {
    const p = document.createElement('p'),
      r = i.getBoundingClientRect();
    p.textContent = text;
    ph?.replaceChildren();
    dots();
    if (pix.length) {
      const g = document.createElement('span');
      g.className = `shots${pix.length === 1 ? ' one' : ''}`;
      g.append(
        ...pix.map(k => {
          const s = document.createElement('a');
          s.append(copy(k.firstElementChild));
          return s;
        }),
      );
      p.append(g);
    }
    t.append(p);
    t.dataset.k ? end() : p.scrollIntoView({ block: 'nearest' });
    fly(p, r);
  } else if (i) say(i.placeholder.replace('시킬 일', '보냈어요'));
  if (i) {
    i.value = '';
    jot(i);
  } // 카드에서 보낸 것은 알림으로 답하고, 큰 카드에는 '방금 시킨 일'로 나타난다
});
// ── 채팅 입력창: 쓰던 글은 대화마다 이 기기에 남고, 사진은 줄여서 먼저 올린 뒤 번호만 보낸다 ──
const box = () => $('#say textarea', S),
  met = new WeakSet(),
  slot = i => 'say:' + i.form.dataset.d;
let loads = 0,
  up = Promise.resolve();
const jot = i => {
  if (i.matches('#say textarea')) i.value ? localStorage.setItem(slot(i), i.value) : localStorage.removeItem(slot(i));
};
let late;
addEventListener('input', e => {
  if (!e.target.matches('textarea')) return;
  typed = performance.now();
  clearTimeout(late);
  late = setTimeout(jot, 300, e.target);
}); // 글자마다 적지 않고 손을 멈추면 적는다. 화면을 떠날 때는 바로(T3 Code의 composerDraftStore.ts)
addEventListener('pagehide', () => box() && jot(box()));
const copy = e => {
  if (e.nodeName !== 'CANVAS') return e.cloneNode();
  const c = e.cloneNode();
  c.getContext('2d').drawImage(e, 0, 0);
  return c;
}; // 그린 것까지 베낀다
function chip(pic, id) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-label', '붙인 사진 빼기');
  if (pic) b.append(pic);
  if (id) named(b, id);
  $('.ph', S).append(b);
  return b;
}
const named = (b, id) => b.appendChild(Object.assign(document.createElement('input'), { type: 'hidden', name: 'pics', value: id }));
function refill(text, pics) {
  const i = box();
  if (!i) return;
  i.value = [text, i.value].filter(Boolean).join('\n');
  jot(i);
  for (const id of pics) chip(Object.assign(new Image(), { src: '/pic/' + id, alt: '' }), id);
  i.focus();
}
function attach(files) {
  const l = [...files].filter(f => f.type.startsWith('image/')),
    ph = $('.ph', S),
    room = 6 - (ph?.querySelectorAll(':scope>:not(.mc)').length ?? 6);
  if (!ph || !l.length) return;
  if (l.length > room) say('사진은 여섯 장까지 붙일 수 있어요');
  up = Promise.all([up, ...l.slice(0, room).map(load)]);
}
async function load(file) {
  const b = chip();
  loads++;
  b.className = 'up';
  try {
    const m = await createImageBitmap(file),
      k = Math.min(1, 2000 / Math.max(m.width, m.height)),
      c = Object.assign(document.createElement('canvas'), { width: Math.round(m.width * k), height: Math.round(m.height * k) }),
      g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(m, 0, 0, c.width, c.height);
    b.prepend(c);
    let d;
    for (const q of [0.86, 0.7, 0.5, 0.3]) {
      d = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
      if (d.size < 14e5) break;
    }
    const r = await fetch('/photo', { method: 'POST', body: d });
    if (!r.ok) throw new Error('올리지 못함');
    named(b, (await r.json()).id);
  } catch {
    b.remove();
    say(`${file.name || '사진'}을 붙이지 못했어요`);
  } finally {
    loads--;
    b.className = '';
  }
}
addEventListener('change', e => {
  if (!e.target.matches('.pic input')) return;
  attach(e.target.files);
  e.target.value = '';
  box()?.focus();
});
addEventListener('click', e => {
  const c = e.target.closest('.cp');
  if (!c) return;
  navigator.clipboard.writeText(c.previousElementSibling.textContent).then(
    () => {
      c.textContent = '복사했어요';
      setTimeout(() => (c.textContent = '복사'), 1500);
    },
    () => say('복사하지 못했어요'),
  );
});
addEventListener('click', e => {
  e.target.closest('.ph button')?.remove();
  dots();
});
// ── 결과물에 표시하기: 그림은 누른 자리, 영상은 지금 장면, 페이지는 방금 누른 곳. 입력창 위에 번호로 쌓인다 ──
let hint = '';
function dots() {
  // 지금 보는 그림 위의 번호. 입력창 위의 표시에서 다시 그린다
  const m = $('.mk', S),
    g = m && $('img', m);
  if (!g) return;
  for (const x of m.querySelectorAll('i')) x.remove();
  [...S.querySelectorAll('.mc input')].forEach((x, n) => {
    const [id, px, py] = x.value.split('|');
    if (id === m.dataset.r && px)
      m.insertAdjacentHTML(
        'beforeend',
        `<i style="left:${g.offsetLeft + px * g.offsetWidth}px;top:${g.offsetTop + py * g.offsetHeight}px">${n + 1}</i>`,
      );
  });
}
addEventListener('resize', dots);
function mark(m, x, y, t, word) {
  if (S.querySelectorAll('.mc').length > 11) return;
  const b = chip();
  b.className = 'mc';
  b.setAttribute('aria-label', '표시 빼기');
  b.append(word || m.dataset.n);
  named(b, [m.dataset.r, x, y, t, word].join('|')).name = 'marks';
  dots();
  box().focus();
}
addEventListener('click', e => {
  const m = e.target.closest('.mk'),
    v = m && $('video', m);
  if (!m || !$('.ph', S)) return;
  if (e.target.matches('img,i')) {
    const q = $('img', m).getBoundingClientRect();
    mark(m, ((e.clientX - q.left) / q.width).toFixed(3), ((e.clientY - q.top) / q.height).toFixed(3), '', '');
  } else if (e.target.matches('.mk>button'))
    v
      ? mark(m, '', '', v.currentTime.toFixed(1), `${Math.floor(v.currentTime / 60)}:${two(Math.floor(v.currentTime % 60))}`)
      : hint
        ? mark(m, '', '', '', hint)
        : say('페이지에서 가리킬 곳을 먼저 눌러 주세요');
});
addEventListener('message', e => {
  if (e.source === $('.mk iframe', S)?.contentWindow && typeof e.data?.hint === 'string') hint = e.data.hint.slice(0, 80);
});
addEventListener('paste', e => {
  if (S.open && e.clipboardData?.files.length) {
    e.preventDefault();
    attach(e.clipboardData.files);
  }
});
for (const t of ['dragover', 'drop'])
  addEventListener(t, e => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    if (t === 'drop' && S.open) attach(e.dataTransfer.files);
  });
// ── 작업 화면: 칸을 키우면 넘치는 것이 폴더로 들어가고, 줄이면 나온다. 고른 것은 칸의 크기라서 창이나 브라우저 배율이 바뀌어도 같은 크기로 다시 채운다 ──
const J = $('#jobs'),
  Z = $('#zoom'),
  air = new Map();
let grids = [],
  gi = 0,
  like = +localStorage.unit || 0,
  tock = 0,
  pin = null; // air: 날아가는 칸 { p 지금 [중심x, 중심y, 폭, 높이], v 속도, t 갈 곳, base 배치된 자리 }
const spot = e => [e.offsetLeft + e.offsetWidth / 2, e.offsetTop + e.offsetHeight / 2, e.offsetWidth, e.offsetHeight],
  calmly = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
function measure() {
  // 이 창에서 고를 수 있는 격자들. 가장 크게 봐도 분류마다 하나와 폴더는 남고, 가장 작게 보면 전부 나온다
  const W = J.clientWidth,
    H = J.clientHeight,
    g = parseFloat(getComputedStyle(J).columnGap),
    n = J.children.length - 1,
    kinds = +J.dataset.kinds,
    min = kinds + 4,
    few = W < 700,
    w = c => (W + g) / c - g,
    h = r => (H + g) / r - g,
    off = (c, r) => Math.abs(Math.log(w(c) / h(r) / (few ? 1.05 : 1.3)));
  let [c, r] = Array.from({ length: 9 }, (_, i) => [i + 1, Math.ceil(min / (i + 1))]).sort(
    (a, b) => off(...a) + a[0] * a[1] * 0.12 - off(...b) - b[0] * b[1] * 0.12,
  )[0];
  for (grids = []; ; ) {
    const x = [c, r, Math.sqrt(w(c) * h(r)), (w(c) / h(r)).toFixed(1), 0];
    if (!grids.length || room(c, r, n, kinds) > room(...grids.at(-1).slice(0, 2), n, kinds)) grids.push(x);
    if (room(c, r, n, kinds) === n) break;
    off(c + 1, r) <= off(c, r + 1) ? c++ : r++;
    if (w(c) < 74 || h(r) < 62) {
      grids.at(-1)[4] = 1;
      break;
    }
  }
  const near = to => grids.reduce((b, x, i) => (Math.abs(Math.log(x[2] / to)) < Math.abs(Math.log(grids[b][2] / to)) ? i : b), 0),
    easy = near(few ? 110 : 150),
    all = grids.findIndex(([c, r]) => room(c, r, n, kinds) >= +J.dataset.on); // 처음에는 켜진 것이 다 보일 만큼, 다만 글이 편히 읽히는 크기까지만
  gi = like ? near(like) : all < 0 ? easy : Math.min(all, easy);
}
const look = () =>
  new Map([...J.children].filter(e => air.has(e) || !e.hidden).map(e => [e, air.get(e) ?? { p: spot(e), v: [0, 0, 0, 0], base: spot(e) }])); // 지금 보이는 자리
function lay(was, got) {
  // 지금 격자대로 놓는다. was(있던 자리)를 주면 거기서 새 자리로 날아간다
  if (!J.clientWidth) return;
  J.dataset.fit = '';
  measure();
  const n = J.children.length - 1,
    [c, r, , shape, tight] = grids[gi],
    { cap, spots } = got ?? pack(),
    pe = held(),
    out = n - cap - (pe?.dataset.at >= cap),
    fold = J.lastElementChild,
    den = was && was.get(fold)?.base,
    fly = was && !calmly();
  for (const [e] of air) bare(e);
  air.clear();
  J.style.setProperty('--c', c);
  J.style.setProperty('--n', r);
  fold.hidden = !out;
  for (const e of document.querySelectorAll('#jobs [data-at],#folder [data-at]'))
    e.hidden = e.dataset.at === pe?.dataset.at ? !e.matches('.cell') : e.matches('.cell') ? e.dataset.at >= cap : e.dataset.at < cap;
  [...J.children]
    .filter(e => !e.hidden)
    .forEach((e, i) => {
      e.style.gridArea = spots[i] ?? '';
    });
  $('strong b', fold).textContent = out + '개';
  document.cookie = `grid=${c}x${r}x${shape}x${tight};path=/;max-age=31536000;samesite=lax`;
  Z.hidden = false;
  const i = $('input', Z),
    o = $('output', Z);
  i.max = grids.length - 1;
  i.value = grids.length - 1 - gi;
  i.setAttribute('aria-valuetext', (o.textContent = out ? `${n - out}개` : `${n}개 모두`));
  $('[data-z="1"]', Z).disabled = gi === grids.length - 1;
  $('[data-z="-1"]', Z).disabled = !gi;
  if (!fly) return;
  const now = new Map([...J.children].filter(e => !e.hidden).map(e => [e, spot(e)])),
    mouth = now.get(fold) ?? den ?? [J.clientWidth, J.clientHeight, 0, 0],
    seed = (m, b) => [m[0], m[1], 30, (30 * b[3]) / b[2]];
  let k = 0;
  for (const e of J.children) {
    const a = was.get(e),
      b = now.get(e);
    if (!a && !b) continue;
    if (a && b && Math.hypot(...b.map((x, i) => x - a.p[i])) < 1) continue;
    if (!b) {
      e.hidden = false;
      const [x, y, w, h] = a.base;
      Object.assign(e.style, {
        gridArea: '',
        position: 'absolute',
        left: x - w / 2 + 'px',
        top: y - h / 2 + 'px',
        width: w + 'px',
        height: h + 'px',
        zIndex: 2,
      });
    } // 폴더로 들어가는 칸은 있던 자리에 띄워 놓고 보낸다
    const base = b ?? a.base;
    air.set(e, {
      p: a?.p ?? seed(e === fold ? b : (den ?? mouth), base),
      v: a?.v ?? [0, 0, 0, 0],
      b: a?.b,
      t: b ?? seed(mouth, base),
      base,
      out: !b,
      fade: !a || !b || a.fade,
      wait: !a || !b ? k++ * 0.014 : pe && e !== pe ? 0.07 : 0,
    });
    if (e === pe) e.style.zIndex = 1; // 키우는 카드가 먼저 움직이고 나머지가 뒤따라 비킨다
  }
  J.classList.add('fly');
  for (const [e, a] of air) draw(e, a);
  if (!tock) {
    let last = performance.now();
    tock = requestAnimationFrame(function step(t) {
      const dt = Math.min(0.06, Math.max(0, t - last) / 1000);
      last = t;
      for (const [e, a] of air) move(e, a, dt);
      tock = air.size ? requestAnimationFrame(step) : (J.classList.remove('fly'), 0);
    });
  }
}
const bare = e => {
  const a = e.style.gridArea;
  e.removeAttribute('style');
  e.style.gridArea = a;
  e.firstElementChild.style.transform = e.firstElementChild.lastElementChild.style.transform = '';
};
function land(e, a) {
  air.delete(e);
  bare(e);
  if (a.out) {
    e.hidden = true;
    const f = air.get(J.lastElementChild);
    if (f) {
      f.v[2] += 90;
      f.v[3] += 70;
    }
  }
} // 칸을 삼킨 폴더는 살짝 부푼다
function move(e, a, dt) {
  if ((a.wait -= dt) > 0) return;
  const { p, v, t } = a;
  for (let n = 0; n < 4; n++)
    for (let i = 0; i < 4; i++) {
      v[i] += (((t[i] - p[i]) * 230 - v[i] * 25) * dt) / 4;
      p[i] += (v[i] * dt) / 4;
    }
  a.b = (a.b ?? 0) + (Math.max(0, Math.min(9, (Math.hypot(v[0], v[1]) - 320) * 0.0046)) - (a.b ?? 0)) * (1 - Math.exp(-dt * 38)); // 번짐의 세기는 빠르기를 한 박자 늦게 따라간다. 빠를 때만 생기고, 켜지고 꺼지는 순간이 보이지 않는다
  const far = Math.hypot(t[0] - p[0], t[1] - p[1]) + Math.abs(t[2] - p[2]);
  (a.out ? far < 9 : far < 0.5 && Math.hypot(...v) < 9) ? land(e, a) : draw(e, a);
}
function draw(e, { p: [x, y, w, h], v, b = 0, base: [X, Y, W, H], fade }) {
  // 번짐은 가는 쪽으로만: 그 방향으로 눌러 놓고(q) 흐린 뒤 도로 늘린다. q는 1에서 이어져 커진다. 글과 아이콘은 찌그러지지 않게 안에서 되돌린다
  const sx = w / W,
    sy = h / H,
    k = Math.min(sx, sy),
    on = b > 0.3,
    soft = Math.min(b, 0.9 + b * 0.09),
    q = on ? b / soft : 1,
    a = Math.atan2(v[1], v[0]),
    box = e.firstElementChild;
  e.style.transform = `translate(${x - X}px,${y - Y}px)${on ? ` rotate(${a}rad) scale(${q},1)` : ''}`;
  e.style.filter = on ? `blur(${soft}px)` : '';
  e.style.opacity = fade ? Math.max(0, Math.min(1, (w - 30) / W / 0.4)) : '';
  box.style.transform = `${on ? `scale(${1 / q},1) rotate(${-a}rad) ` : ''}scale(${sx},${sy})`;
  box.lastElementChild.style.transform = `scale(${k / sx},${k / sy})`;
}
const held = () => (pin && grids[gi]?.join() === pin.g && $(`#jobs>[data-k="${CSS.escape(pin.k)}"]`)) || (pin = null),
  items = () => [...J.children].slice(0, -1).map(e => [+e.dataset.at, +e.dataset.c]); // 박아 둔 카드. 격자가 바뀌었거나 카드가 없어졌으면 푼다
function pack() {
  const [c, r, , shape, tight] = grids[gi],
    e = held(),
    [w, h] = e ? pin.sizes.at(-1) : [];
  return (
    (e && plan(items(), c, r, +shape, tight, [[...J.children].indexOf(e), Math.min(pin.x, c - w + 1), Math.min(pin.y, r - h + 1), w, h])) ||
    ((pin = null), plan(items(), c, r, +shape, tight))
  );
}
function grow(e, d) {
  // 커서를 올린 카드만 제자리에서 한 단계 키우거나(d 1) 줄인다(d -1). 격자는 그대로이고 나머지가 둘레에 다시 놓인다. 분류마다 하나와 폴더가 남지 못하게 되면 더 크지 않는다. 키웠으면 1
  if (
    d > 0 &&
    [...e.querySelectorAll('.x>div>*,.x dd small,.days>*,.say')].every(s => s.offsetHeight) &&
    ![...e.querySelectorAll('.x li')].some(l => l.offsetLeft) &&
    getComputedStyle($('.x>div', e)).visibility === 'visible'
  )
    return; // 숨은 것이 없으면 더 키우지 않는다
  const was = look(),
    [c, r, , shape] = grids[gi],
    old = pin,
    [y, x, h, w] = e.style.gridArea.match(/\d+/g).map(Number),
    p = e === held() ? pin : { k: e.dataset.k, g: grids[gi].join(), x, y, sizes: [[w, h]] },
    far = ([a, b]) => Math.abs(Math.log(((a / b) * shape) / 1.45));
  if (d < 0) {
    pin = p.sizes.length > 2 ? { ...p, sizes: p.sizes.slice(0, -1) } : null;
    return lay(was);
  }
  for (const s of [
    [w + 1, h],
    [w, h + 1],
  ]
    .filter(s => s[0] <= c && s[1] <= r)
    .sort((a, b) => far(a) - far(b))) {
    pin = { ...p, sizes: [...p.sizes, s] };
    const got = pack();
    if (pin) {
      lay(was, got);
      return 1;
    }
  }
  pin = old;
}
function zoom(i) {
  i = Math.max(0, Math.min(grids.length - 1, i));
  if (i === gi || !J.clientWidth) return;
  localStorage.unit = like = grids[i][2];
  lay(look());
  const o = $('output', Z);
  o.classList.remove('say');
  o.offsetWidth;
  o.classList.add('say');
}
Z.addEventListener('input', e => zoom(grids.length - 1 - e.target.value));
let turn = 0,
  wheel,
  hot;
addEventListener(
  'wheel',
  e => {
    if (!e.ctrlKey || !J.clientWidth || S.open || F.open) return;
    e.preventDefault();
    if (!wheel) hot = e.target.closest?.('#jobs>.cell:not(.fold)');
    clearTimeout(wheel);
    wheel = setTimeout(() => (turn = wheel = 0), 200);
    turn += e.deltaY * (e.deltaMode ? 30 : 1);
    if (Math.abs(turn) >= 30) {
      const d = Math.sign(turn),
        mine = hot && hot === held();
      if (!(hot && (d < 0 || mine) && grow(hot, -d)) && !mine) zoom(gi + d);
      turn = 0;
    }
  },
  { passive: false },
); // Ctrl+휠과 트랙패드 벌리기. 카드 위에서 키우면 그 카드만 큰다(손짓이 끝날 때까지 처음 가리킨 카드를 잡는다). 더 보여 줄 것이 없는 카드면 전체를 키우고, 이미 키워 둔 카드가 다 찼으면 그대로 둔다
const tips = new Map();
let gap0 = 0,
  pinch = -1e9;
const pinched = () => performance.now() - pinch < 350,
  apart = () => {
    const [a, b] = [...tips.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }; // 두 손가락으로 벌리고 오므리기
J.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  tips.set(e.pointerId, [e.clientX, e.clientY]);
  if (tips.size === 2) gap0 = apart();
});
addEventListener('pointermove', e => {
  if (!tips.has(e.pointerId)) return;
  tips.set(e.pointerId, [e.clientX, e.clientY]);
  if (tips.size !== 2) return;
  pinch = performance.now();
  const x = apart() / gap0;
  if (x > 1.2 || x < 0.83) {
    gap0 = apart();
    zoom(gi + (x > 1 ? -1 : 1));
  }
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => tips.delete(e.pointerId));
new ResizeObserver(() => {
  if (J.clientWidth) {
    const g = grids[gi]?.join();
    if (g) measure();
    if (g !== grids[gi]?.join()) lay(g && look());
  }
}).observe(J); // 창이나 배율이 바뀌면 같은 크기로 다시 채운다
// ── 날짜 고르기와 밀어서 제출 ──
function choose(b) {
  const i = $('input', b.closest('.field')),
    [d, t] = i.value.split('T');
  i.value = b.parentNode.dataset.one === 'd' ? `${b.dataset.v}T${t}` : `${d}T${b.dataset.v}`;
  press(i);
}
const press = i => {
  const v = i.value.split('T');
  i.closest('.field')
    .querySelectorAll('[data-one] button')
    .forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v[+(b.parentNode.dataset.one === 't')]));
};
addEventListener('input', e => {
  if (e.target.type === 'datetime-local') press(e.target);
  else if (e.target.matches('.nm input')) fit(e.target.parentNode);
});
let grip = null,
  dragged = false,
  sent = null;
const wide = el => el.clientWidth - 60,
  push = (el, p) => {
    el.style.setProperty('--x', p * wide(el) + 'px');
    el.style.setProperty('--p', p);
  };
addEventListener('pointerdown', e => {
  const b = e.target.closest('.slide:not(.ok) button');
  if (!b) return;
  const el = b.parentNode;
  grip = { el, x0: e.clientX, p: 0 };
  el.classList.add('hold');
  b.setPointerCapture(e.pointerId);
});
addEventListener('pointermove', e => {
  if (!grip) return;
  grip.p = Math.max(0, Math.min(1, (e.clientX - grip.x0) / wide(grip.el)));
  push(grip.el, grip.p);
});
const drop = () => {
  if (!grip) return;
  const { el, p } = grip;
  grip = null;
  el.classList.remove('hold');
  if (p < 0.88 || !el.closest('form').reportValidity()) return push(el, 0);
  push(el, 1);
  el.classList.add('ok');
  $('span', el).textContent = '확인하는 중';
  send(el.closest('form'), { mode: 'go' });
};
addEventListener('pointerup', drop);
addEventListener('pointercancel', drop);
function dress() {
  for (const el of document.querySelectorAll('.slide.ok')) if (!el.style.getPropertyValue('--x')) push(el, 1);
  if ($('.slide[data-busy]', S)) sent = at();
  else if (sent && $('.slide[data-done]', S)) {
    const o = sent;
    sent = null;
    spark($('.slide[data-done]', S));
    setTimeout(() => S.open && at() === o && shut(), 1100);
  }
  const i = box();
  if (i && !met.has(i)) {
    met.add(i);
    i.value ||= localStorage.getItem(slot(i)) ?? '';
  }
  tick();
}
// ── 누른 것이 따라오고, 얼고, 밀려 들어오고, 날아간다 (참고: x.com/uxdamini_ 의 카드 앱 영상. 코드는 가져오지 않았다) ──
const inView = e => {
    const r = e?.getBoundingClientRect();
    return !!r?.width && r.bottom > 0 && r.top < innerHeight;
  },
  SOFT = 'cubic-bezier(.2,.95,.25,1)',
  HOP = 'cubic-bezier(.3,1.4,.5,1)';
const icon = id => {
  // 함께 옮겨 갈 것: 칸의 아이콘, 채팅에서는 줄에 있던 결과 사진이 대화 속 제자리로(아래 버튼도 이름을 붙여 사진 위에 둔다)
  const t = tile(id),
    src = t?.matches('.rooms a') && $('img', t)?.getAttribute('src'),
    e = src
      ? S.open
        ? [...S.querySelectorAll('.shots :is(img,video)')].find(x => (x.getAttribute('poster') ?? x.getAttribute('src')) === src)
        : $('img', t)
      : S.open
        ? $('.who .app', S)
        : t && $('.app', t);
  return inView(e) ? [e, src && S.open && $('.ask', S)].filter(Boolean) : [];
};
const ROWS = '#today [data-k]:not(.cell),#chats .rooms a[data-k]',
  marks = () => {
    const t = $('.talk[data-k]', S),
      p = t && [...t.children].findLast(e => e.matches('p')),
      air = p?.getAnimations().some(a => a.playState === 'running') && p.getBoundingClientRect();
    return {
      air,
      rows: new Map(
        [...document.querySelectorAll(ROWS)].filter(inView).map(e => [e, [e.getBoundingClientRect(), $('time', e)?.textContent]]),
      ),
      talk: S.open && t ? [t.dataset.k, t.children.length, !!t.lastElementChild?.querySelector('.beat')] : null,
    };
  };
const rise = (e, i = 0) =>
    e.animate(
      [
        { opacity: 0, translate: '0 16px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 460, delay: i * 55, easing: SOFT, fill: 'backwards' },
    ),
  glow = e => {
    const c = `color-mix(in srgb,var(--h) 38%,${e.matches('.w') ? 'var(--tile)' : 'transparent'})`;
    e.animate(
      [{ backgroundColor: c, boxShadow: `0 0 0 8px ${c}`, borderRadius: '10px', offset: 0 }].map(k =>
        e.matches('.w') ? { backgroundColor: c, offset: 0 } : k,
      ),
      { duration: 1500, easing: 'ease-out' },
    );
  };
function arrive({ air, rows, talk }) {
  // 새 줄은 자리를 벌리고 들어와 잠깐 밝았다가 가라앉는다. 새 답은 아래에서 차례로 올라온다
  if (calmly() || moving) return;
  const l = [...document.querySelectorAll(ROWS)].filter(inView),
    kin = e => [...rows.keys()].some(o => o.parentNode === e.parentNode),
    news = l.filter(e => (rows.has(e) ? rows.get(e)[1] !== $('time', e)?.textContent : kin(e)));
  if (rows.size)
    for (const e of l) {
      const was = rows.get(e)?.[0],
        r = e.getBoundingClientRect(),
        x = was && was.left - r.left,
        y = was && was.top - r.top;
      if (was ? Math.abs(x) + Math.abs(y) > 2 : kin(e))
        e.animate([was ? { translate: `${x}px ${y}px` } : { opacity: 0, translate: '0 -18px', scale: 0.97 }, { translate: '0 0' }], {
          duration: 560,
          easing: SOFT,
        });
    }
  if (news.length < 4) news.forEach(glow); // 오래 덮어 뒀다 열어서 한꺼번에 바뀐 때는 반짝이지 않는다
  const t = talk && $('.talk[data-k]', S);
  if (!t || t.dataset.k !== talk[0]) return;
  const p = air && [...t.children].findLast(e => e.matches('p'));
  if (p) {
    p.getAnimations().forEach(a => a.cancel());
    fly(p, air, 1);
  } // 날던 말은 화면이 갈려도 그 자리에서 이어 난다
  [...t.children]
    .slice(talk[1])
    .filter(e => e !== p)
    .forEach(rise);
  if (talk[2] && t.children.length === talk[1] && !$('.beat', t.lastElementChild))
    [...t.lastElementChild.children].slice(0, 12).forEach(rise);
}
function freeze(s, on) {
  // 끄면 스위치 자리에서 서리가 번지고 얼음 결정이 스친다. 켜면 제 색이 번지고 아이콘이 뛴다
  const big = s.closest('dialog') && !s.closest('.bot'),
    e = big ? $('.who .app', S) : s.closest('.w,.bot');
  if (calmly() || !inView(e)) return;
  const r = e.getBoundingClientRect(),
    b = s.getBoundingClientRect(),
    x = big ? r.width / 2 : b.left + b.width / 2 - r.left,
    y = big ? r.height / 2 : b.top + b.height / 2 - r.top,
    at = R => `circle(${R}px at ${x}px ${y}px)`,
    far = Math.hypot(r.width, r.height),
    i = document.createElement('i'),
    mark = big ? e : $('.app', e),
    c = getComputedStyle(mark ?? e).getPropertyValue('--h');
  i.className = 'ice';
  Object.assign(i.style, {
    left: r.left + 'px',
    top: r.top + 'px',
    width: r.width + 'px',
    height: r.height + 'px',
    borderRadius: getComputedStyle(e).borderRadius,
    background: on ? tile(s.dataset.sw)?.style.getPropertyValue('--h') || c : '',
  });
  const f = !on && r.height > 50 && $('.app .ic,.ic', big ? S : e)?.cloneNode(true);
  if (f) {
    const u = $('use', f);
    u.setAttribute('href', u.getAttribute('href').replace(/#.*/, '#snowflake'));
    i.append(f);
    f.animate(
      [
        { scale: 0.4, rotate: '-50deg', opacity: 0 },
        { scale: 1.12, rotate: '6deg', opacity: 1, offset: 0.35 },
        { scale: 1, rotate: '14deg', opacity: 1, offset: 0.6 },
        { scale: 1.05, rotate: '20deg', opacity: 0 },
      ],
      { duration: 1000, easing: 'ease-out', fill: 'both' },
    );
  }
  (e.closest('dialog') ?? body).append(i);
  i.animate(
    [
      { clipPath: at(0), opacity: on ? 0.75 : 0.95 },
      { clipPath: at(far), opacity: on ? 0.4 : 0.85, offset: 0.42 },
      { clipPath: at(far), opacity: 0 },
    ],
    { duration: on ? 700 : 1000, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'both' },
  ).finished.then(() => i.remove());
  mark?.animate(
    on
      ? [{ scale: 1 }, { scale: 0.82, offset: 0.2 }, { scale: 1.24, rotate: '-8deg', offset: 0.5 }, { scale: 1 }]
      : [{ translate: '0' }, { translate: '-2px' }, { translate: '2px' }, { translate: '-2px' }, { translate: '1px' }, { translate: '0' }],
    { duration: on ? 560 : 380, easing: 'ease-out' },
  );
}
const fly = (p, r, on) => {
  if (calmly()) return;
  const q = p.getBoundingClientRect(),
    o = on ? {} : { scale: 0.94, opacity: 0.35 };
  p.animate([{ translate: `${r.left - q.left}px ${r.top - q.top}px`, ...o }, { translate: '0 0' }], {
    duration: 560,
    easing: 'cubic-bezier(.3,.9,.3,1)',
  });
}; // 보낸 말이 입력창에서 제자리로 날아오른다
const launch = f => {
  if (!calmly())
    $('button:not(.halt) .ic', f)?.animate(
      [{ translate: '0 0' }, { translate: '26px -26px', offset: 0.42 }, { translate: '-26px 26px', offset: 0.43 }, { translate: '0 0' }],
      { duration: 620, easing: 'cubic-bezier(.5,0,.3,1)' },
    );
};
function spark(el) {
  if (calmly() || !inView(el)) return;
  const r = el.getBoundingClientRect();
  for (let n = 0; n < 16; n++) {
    const b = document.createElement('i'),
      a = Math.PI * (1.08 + (0.84 * n) / 15),
      d = 70 + (60 * ((n * 7) % 5)) / 4;
    b.className = 'bit';
    Object.assign(b.style, {
      left: r.left + r.width / 2 + 'px',
      top: r.top + 8 + 'px',
      background: ['#ffc53d', '#f4f1ea', 'var(--h)'][n % 3],
    });
    S.append(b);
    b.animate(
      [
        { translate: '0 0', rotate: '0deg' },
        { translate: `${Math.cos(a) * d * 1.5}px ${Math.sin(a) * d}px`, rotate: `${n * 40}deg`, opacity: 1, offset: 0.55 },
        { translate: `${Math.cos(a) * d * 1.7}px ${Math.sin(a) * d + 60}px`, rotate: `${n * 80}deg`, opacity: 0 },
      ],
      { duration: 950, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'both' },
    ).finished.then(() => b.remove());
  }
}
// 결과 사진은 그 자리에서 화면 가득 커지고, 누르거나 끌어내리면 제자리로 돌아간다
const E = document.createElement('dialog');
E.className = 'see';
body.append(E);
let from2 = null,
  y1 = null,
  pulled = false;
async function see(a) {
  const s = (from2 = $('img', a)),
    im = Object.assign(new Image(), { src: s.src, alt: a.getAttribute('aria-label') ?? '', draggable: false });
  await im.decode().catch(() => {});
  E.replaceChildren(im);
  E.classList.toggle('vt', !!VT);
  return next(() =>
    morph(
      s,
      () => im,
      () => E.showModal(),
      undefined,
      'shot',
    ),
  );
}
const unsee = () =>
  next(
    () =>
      E.open &&
      morph(
        E.firstElementChild,
        () => (from2?.isConnected ? from2 : null),
        () => {
          E.close();
          E.style.removeProperty('--y');
        },
        undefined,
        'shot',
      ),
  );
E.addEventListener('pointerdown', e => {
  y1 = e.clientY;
  pulled = false;
  E.setPointerCapture(e.pointerId);
});
E.addEventListener('pointermove', e => {
  if (y1 === null) return;
  const d = Math.max(0, e.clientY - y1);
  pulled ||= d > 6;
  E.style.setProperty('--y', d);
});
for (const t of ['pointerup', 'pointercancel'])
  E.addEventListener(t, e => {
    if (y1 === null) return;
    const d = e.clientY - y1;
    y1 = null;
    if (pulled && d < 90) {
      E.style.setProperty('--y', 0);
      E.addEventListener('click', x => x.stopImmediatePropagation(), { once: true, capture: true });
      setTimeout(() => (pulled = false));
    }
  });
// ── 지금 도는 것, 끌어내려 닫기 ──
function tick() {
  for (const t of S.querySelectorAll('time[data-from]')) {
    const s = lap(clock() - t.dataset.from);
    if (t.textContent !== s) t.textContent = s;
  }
  const el = $('#isl'),
    { began, took } = el.dataset;
  if (!began) return;
  const s = Math.max(0, Math.floor(clock() - began)),
    t = `${Math.floor(s / 60)}:${two(s % 60)}`;
  el.querySelectorAll('time').forEach(x => {
    if (x.textContent !== t) x.textContent = t;
  });
  if (+took) el.querySelectorAll('circle+circle').forEach(c => (c.style.strokeDashoffset = 100 - Math.min(s / took, 1) * 100));
  if (el.classList.contains('on')) el.style.setProperty('--open', $('.l', el).offsetHeight + 'px');
}
const fold = on => {
  const el = $('#isl');
  on &&= 'began' in el.dataset;
  el.classList.toggle('on', on);
  el.style.setProperty('--open', $('.l', el).offsetHeight + 'px');
  $('.tap', el).setAttribute('aria-expanded', on);
};
setInterval(tick, 1000);
// 아이폰의 자판은 화면을 줄이지 않고 덮는다(interactive-widget을 따르지 않는다). 보이는 자리에 창을 맞춘다
// 옮긴 곳: T3 Code의 PR #34998 pinShellToKeyboardViewport (apps/web/src/lib/softwareKeyboard.ts, MIT, chats/LICENSE.t3code)
const V = window.visualViewport,
  root = document.documentElement;
let low = false; // 대화의 맨 아래를 보고 있었는지. 자판이 올라와도 마지막 말이 입력창 뒤로 숨지 않게
S.addEventListener('scroll', () => (low = S.scrollHeight - S.scrollTop - S.clientHeight < 90), { passive: true });
function overKeys() {
  const h = Math.round(V.height),
    up = V.scale <= 1.01 && root.clientHeight - h > 150,
    top = Math.max(0, Math.round(V.offsetTop));
  root.toggleAttribute('data-kb', up);
  root.style.setProperty('--kb-h', h + 'px');
  root.style.setProperty('--kb-b', Math.max(0, root.clientHeight - top - h) + 'px');
  if (low && box() === document.activeElement) S.scrollTop = S.scrollHeight;
}
for (const t of ['resize', 'scroll']) V?.addEventListener(t, overKeys, { passive: true });
let y0 = null;
addEventListener('pointerdown', e => {
  if (e.target.closest('.grab')) {
    y0 = e.clientY;
    dragged = false;
    e.target.setPointerCapture(e.pointerId);
  }
});
addEventListener('pointermove', e => {
  if (y0 !== null) S.style.translate = `0 ${Math.max(0, e.clientY - y0)}px`;
});
addEventListener('pointerup', e => {
  if (y0 === null) return;
  const d = e.clientY - y0;
  y0 = null;
  dragged = Math.abs(d) > 6;
  if (d <= 110) S.style.translate = '';
  else shut();
});
$('main').addEventListener('dragstart', e => e.preventDefault());
S.addEventListener('dragstart', e => e.preventDefault());
lay();
if (F.hasAttribute('open')) {
  F.removeAttribute('open');
  F.showModal();
}
if (S.hasAttribute('open')) {
  from = S.dataset.o;
  lift();
}
{
  const u = new URL(location);
  did = u.searchParams.get('did') ?? '';
  if (did) {
    u.searchParams.delete('did');
    history.replaceState(history.state, '', u);
  }
  const t = $('.toast');
  if (t) toast(t);
}
document.addEventListener('visibilitychange', () => (document.hidden ? box() && jot(box()) : refresh()));
dress();
setTimeout(warm, 600);
timer = setTimeout(refresh, (+body.dataset.poll || 30) * 1000);
