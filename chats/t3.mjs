// T3 Code에서 옮긴 것: AI의 답이 왜 끝났는지, 한도가 언제 풀리는지, 어떤 도구를 썼는지 읽는 표와 식.
// 원본은 github.com/pingdotgg/t3code 869e71a5 (MIT, © 2026 T3 Tools Inc., 전문은 LICENSE.t3code).
// 표·정규식·갈래 이름(class, code)은 원본 그대로이고, Effect 타입은 빼고, 사용자가 읽는 글은 우리말로 옮겼다. 원본과 다른 곳은 그 자리에 적었다.
//   apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.ts  CLAUDE_KNOWN_TOOL_CLASSIFICATIONS, terminalResultError, providerFailureFromResult, describeClaudeUsageLimit, rate_limit_event와 막힌 답 읽기
//   apps/server/src/provider/acp/AntigravityTurnOutcome.ts      QUOTA_EXHAUSTED, resetAtFrom
//   apps/server/src/project/AgentSessionScanner.ts             claudeCommand, claudeUserText(!명령), claudeRole(queued_command)
//   packages/provider-core/src/server/handoffBudget.ts          selectHistory(고르는 차례)
// 옮기지 않은 것: 여러 계정을 돌려 쓰는 게이트웨이(CLIProxyAPI) 전용 식. 우리는 구독 하나로만 부른다.

// Claude의 도구가 무엇으로 남고(item) 무엇을 묻는지(ask). 표에 없는 도구는 dynamic_tool·command
const CLAUDE_TOOLS = {
  agent: ['dynamic_tool', 'command'],
  bash: ['command_execution', 'command'],
  edit: ['file_change', 'file-change'],
  glob: ['dynamic_tool', 'file-read'],
  grep: ['dynamic_tool', 'file-read'],
  ls: ['dynamic_tool', 'file-read'],
  monitor: ['dynamic_tool', 'command'],
  multiedit: ['file_change', 'file-change'],
  notebookedit: ['file_change', 'file-change'],
  powershell: ['command_execution', 'command'],
  read: ['dynamic_tool', 'file-read'],
  sendmessage: ['dynamic_tool', 'command'],
  task: ['dynamic_tool', 'command'],
  taskstop: ['dynamic_tool', 'command'],
  todowrite: ['dynamic_tool', 'command'],
  toolsearch: ['dynamic_tool', 'command'],
  webfetch: ['web_search', 'command'],
  websearch: ['web_search', 'command'],
  write: ['file_change', 'file-change'],
};
export const claudeTool = name => {
  const [item, ask] = CLAUDE_TOOLS[
    String(name ?? '')
      .toLowerCase()
      .replaceAll(/[\s_-]/g, '')
  ] ?? ['dynamic_tool', 'command'];
  return { item, ask };
};

// 한도. Claude는 답마다 rate_limit_event로 알리고, 막힌 답에는 같은 것을 한 번 더 붙인다
const WINDOWS = {
    five_hour: '5시간',
    seven_day: '7일',
    seven_day_opus: '7일 Opus',
    seven_day_sonnet: '7일 Sonnet',
    seven_day_overage_included: '7일 모델',
    overage: '추가 사용',
  },
  when = ms => (Number.isFinite(ms) && ms > 0 && ms < 8.64e15 ? new Date(ms).toISOString() : null),
  spare = i =>
    i.overageStatus === 'allowed' || i.overageStatus === 'allowed_warning' || i.isUsingOverage === true || i.overageInUse === true,
  // 기다려도 풀리지 않는 막힘: 크레딧이 있어야 하는 모델, 꺼 둔 추가 사용
  stuck = i =>
    i.errorCode === 'credits_required' ||
    (i.rateLimitType === 'overage' &&
      typeof i.overageDisabledReason === 'string' &&
      /^(?:overage_not_provisioned|no_limits_configured|.*(?:_disabled|_zero_credit_limit))$/.test(i.overageDisabledReason));
// 한 줄(d)을 읽어 seen에 모은다. blocked: 막힌 창 → 풀리는 때(풀렸다고 오면 지운다). last: 바로 앞의 답이 한도에 막혔으면 [창, 풀리는 때]. signedOut: 로그인이 풀렸다
export function claudeLimit(d, seen = {}) {
  const type = i => (typeof i.rateLimitType === 'string' ? i.rateLimitType : 'unknown'),
    reset = i => when(typeof i.resetsAt === 'number' ? i.resetsAt * 1000 : NaN);
  if (d.type === 'assistant') {
    const i = d.error === 'rate_limit' && d.api_error_params?.rate_limit_info;
    if (d.error === 'authentication_failed') seen.signedOut = true;
    seen.last =
      d.error !== 'rate_limit'
        ? null
        : i?.status !== 'rejected'
          ? [null, null]
          : stuck(i)
            ? null
            : spare(i)
              ? [null, null]
              : [type(i), reset(i)];
  }
  const i = d.type === 'rate_limit_event' && d.rate_limit_info;
  if (!i) return seen;
  seen.blocked ??= {};
  if (i.status === 'rejected' && !spare(i) && !stuck(i)) seen.blocked[type(i)] = reset(i);
  else if (i.status === 'allowed' || i.status === 'allowed_warning' || spare(i)) delete seen.blocked[type(i)];
  return seen;
}
const wait = ms => {
  const all = Math.ceil(ms / 60000),
    h = Math.floor(all / 60),
    m = all % 60;
  return [h && `${h}시간`, m && `${m}분`].filter(Boolean).join(' ');
};
export const limitWords = (who, type, resetAt, now = Date.now()) => {
  const ms = resetAt ? Date.parse(resetAt) - now : NaN;
  return `${who} ${WINDOWS[type] ? `${WINDOWS[type]} ` : ''}한도에 닿았습니다. ${ms > 0 && ms <= 30 * 86400000 ? `${wait(ms)} 뒤에 풀립니다` : '한도가 풀린 뒤에 다시 보내 주세요'}`;
};

// Claude가 답을 끝낸 까닭(result의 terminal_reason)
const FULL = '대화가 너무 길어 Claude가 더 받지 못했습니다. 넘기기로 새 대화에서 이어 주세요',
  ENDED = {
    api_error: 'Claude가 API 오류가 거듭되어 그만두었습니다',
    malformed_tool_use_exhausted: 'Claude가 도구를 잘못 부르기를 거듭해 그만두었습니다',
    budget_exhausted: '이번 답에 쓸 토큰을 다 써서 Claude가 멈췄습니다',
    structured_output_retry_exhausted: 'Claude가 정해진 형식의 답을 만들지 못했습니다',
    tool_deferred_unavailable: '미뤄 둔 도구를 이제 쓸 수 없어 Claude가 잇지 못했습니다',
    turn_setup_failed: 'Claude가 답을 시작하지 못했습니다',
    blocking_limit: FULL, // 한도에 막힌 것일 수도 있다. 그때는 한도 글이 먼저다
    rapid_refill_breaker: '줄인 뒤에도 대화가 곧바로 다시 차서 Claude가 멈췄습니다',
    prompt_too_long: FULL,
    image_error: '대화에 든 그림 하나를 읽지 못해 Claude가 멈췄습니다',
    model_error: '모델이 오류를 돌려주어 Claude가 멈췄습니다',
  },
  CREDITS =
    /^(?:API Error:\s*)?(?:Usage credits required for 1M context|(?:Request rejected \(429\) · )?Usage credits are required for long context requests)\b/i,
  COOLDOWN = /\((?:reset|retry) after (?:(\d+)h ?)?(?:(\d+)m ?)?(?:(\d+)s)?\)/;
// result 한 줄(d)과 그때까지 모은 한도(seen)로 실패를 가른다. 실패가 아니면 null
//   class    usage_limit(한도) · provider_error(그 밖)      code  api_error_429 같은 이름      resetAt  한도가 풀리는 때(ISO). 모르면 null
//   message  사용자가 읽을 글      quoted  그 글이 우리 글이 아니라 Claude가 한 말 그대로다      retryable  조금 뒤 다시 보내면 될 수 있다
export function claudeFailure(d, seen = {}, now = Date.now()) {
  const ok = (d.subtype ?? 'success') === 'success', // 갈래가 안 적힌 result는 잘 끝난 것으로 읽는다
    said = String(d.result ?? '').trim(),
    errors = (d.errors ?? []).filter(e => typeof e === 'string'),
    status = d.api_error_status ?? null,
    reason = d.terminal_reason ?? null,
    credits = ok
      ? !!d.is_error && (d.api_error === 'model_requires_usage_credits' || CREDITS.test(said))
      : errors.some(e => CREDITS.test(e.trim())),
    held = [...Object.entries(seen.blocked ?? {}), ...(seen.last?.[0] && !(seen.last[0] in (seen.blocked ?? {})) ? [seen.last] : [])],
    limited =
      !credits &&
      !seen.signedOut &&
      (held.length > 0 || !!seen.last) &&
      (!ok || status === null || status === 429) &&
      (reason === null || reason === 'api_error' || reason === 'blocking_limit'),
    late = held.toSorted((x, y) => String(x[1] ?? '').localeCompare(String(y[1] ?? ''))).at(-1), // 가장 늦게 풀리는 창
    cool = !credits && status === 429 && said.startsWith('API Error:') && COOLDOWN.exec(said),
    after = cool ? (+(cool[1] ?? 0) * 3600 + +(cool[2] ?? 0) * 60 + +(cool[3] ?? 0)) * 1000 : 0,
    resetAt = (limited && late?.[1]) || (after > 0 ? when(now + after) : null),
    busy = 'Claude 서버가 붐빕니다(529). 조금 뒤에 다시 보내 주세요',
    hint =
      ok && (status === 403 || credits)
        ? said
        : seen.signedOut
          ? 'Claude에 로그인되어 있지 않습니다. 이 컴퓨터에서 로그인한 뒤 다시 보내 주세요'
          : limited
            ? limitWords('Claude', late?.[0], resetAt, now)
            : undefined,
    api = ok && reason === 'api_error' && (d.is_error ? said : said.startsWith('API Error:')) ? said.slice(0, 500) : undefined,
    known =
      ok && status === 529
        ? busy
        : !credits && ok && status === 429
          ? limitWords('Claude', limited ? late?.[0] : '', resetAt, now)
          : reason === 'api_error'
            ? (hint ?? api ?? ENDED.api_error)
            : reason === 'blocking_limit'
              ? (hint ?? FULL)
              : ENDED[reason],
    listed = ok && !d.is_error ? undefined : errors.find(e => !e.startsWith('[ede_diagnostic]')),
    cls = !credits && ((ok && status === 429) || limited) ? 'usage_limit' : 'provider_error',
    made = (message, code, retryable = null) => ({
      class: cls,
      code,
      message,
      quoted: [listed, said, api].includes(message),
      resetAt,
      retryable,
    });
  if (!ok) return made(listed ?? known ?? errors.join('\n'), d.subtype);
  if (!d.is_error && known === undefined) return null;
  return made(
    listed ?? known ?? hint ?? said,
    status === null ? (reason ?? 'sdk_result_error') : `api_error_${status}`,
    !credits && (status === 429 || status === 529) ? true : null,
  );
}

// Gemini(Antigravity)의 오류 글에서 한도와 풀리는 때를 읽는다. 원본과 다른 곳: 원본은 agy가 제 기록에 남긴 오류 단계의 글을 읽고, 우리는 답 끝에 온 오류 글을 읽는다(같은 글이 오는지는 아직 못 봤다).
// 또 원본은 QUOTA_EXHAUSTED일 때만 한도로 보는데, 여기서는 "Resets in …"만 있어도 한도로 본다
const QUOTA_EXHAUSTED = /\breason"?\s*:\s*"?QUOTA_EXHAUSTED\b/,
  RESET_TIMESTAMP = /\bquotaResetTimeStamp"?\s*:\s*"?([^\s\]",}]+)/,
  RESET_DELAY = /\bquotaResetDelay"?\s*:\s*"?((?:\d+(?:\.\d+)?(?:ns|us|µs|μs|ms|h|m|s))+)(?=[\s\]",}])/,
  RETRY_DELAY = /\bretryDelay"?\s*:\s*"?((?:\d+(?:\.\d+)?(?:ns|us|µs|μs|ms|h|m|s))+)(?=[\s\]",}])/,
  RESETS_IN = /\bResets in ((?:\d+(?:\.\d+)?(?:ns|us|µs|μs|ms|h|m|s))+)(?!\w|\.\d)/,
  GO_PART = /(\d+(?:\.\d+)?)(ns|us|µs|μs|ms|h|m|s)/g,
  GO_MS = { ns: 1e-6, us: 1e-3, µs: 1e-3, μs: 1e-3, ms: 1, s: 1000, m: 60000, h: 3600000 };
export function geminiFailure(text, now = Date.now()) {
  text = String(text ?? '');
  if (!QUOTA_EXHAUSTED.test(text) && !RESETS_IN.test(text)) return null;
  const at = RESET_TIMESTAMP.exec(text)?.[1],
    delay = RESET_DELAY.exec(text)?.[1] ?? RETRY_DELAY.exec(text)?.[1] ?? RESETS_IN.exec(text)?.[1];
  let ms = 0;
  for (const [, n, unit] of (delay ?? '').matchAll(GO_PART)) ms += +n * (GO_MS[unit] ?? 0);
  const resetAt = at && Number.isFinite(Date.parse(at)) ? new Date(Date.parse(at)).toISOString() : ms > 0 ? when(now + ms) : null;
  return {
    class: 'usage_limit',
    code: 'quota_exhausted',
    message: limitWords('Gemini', '', resetAt, now),
    quoted: false,
    resetAt,
    retryable: null,
  };
}

// ── 앱의 기록에서 사용자가 한 말 ──
// Claude는 답하는 도중에 받은 말을 사용자의 차례(user)가 아니라 queued_command로 적는다. 그 말의 본문. 다른 대화나 알림이 끼워 넣은 것은 null
export const queued = d => {
  const a = d.type === 'attachment' && d.attachment;
  return a && a.type === 'queued_command' && a.commandMode === 'prompt' && !a.isMeta && (a.origin?.kind ?? 'human') === 'human'
    ? a.prompt
    : null;
}; // 원본은 origin을 보지 않는다. 우리 기록에서는 다른 Claude 세션의 말(peer)도 같은 꼴로 온다
const tag = (s, name) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(s)?.[1]?.trim() ?? '';
export const typed = s => {
  if (/^<bash-input>[\s\S]*<\/bash-input>$/.test(s)) return `!${tag(s, 'bash-input')}`;
  if (!/^<command-(?:name|message)>/.test(s)) return s;
  return [tag(s, 'command-name') || `/${tag(s, 'command-message')}`, tag(s, 'command-args')].filter(Boolean).join(' ');
}; // 앱에 친 그대로: !명령, /명령 뒷말

// ── 넘기는 글 고르기 ──
// 자리가 모자라면 무엇부터 담는가: 사용자의 마지막 말 → 마지막 답 → 맨 처음 시킨 말 → 마지막에 한 일 → 마지막에 고친 파일 → 오간 말(새것부터) → 한 일(새것부터).
// parts: [{ kind: 'user'|'text'|'did'|'diff'|'error', size }]. 담을 것의 번호를 앞에서부터. 원본은 UTF-8 바이트로 재고 여기서는 글자로 잰다
export function selectHistory(parts, budget) {
  const got = new Set(),
    talk = p => p.kind !== 'did' && p.kind !== 'diff';
  const add = i => {
    if (!parts[i] || got.has(i) || parts[i].size > budget) return;
    got.add(i);
    budget -= parts[i].size;
  };
  add(parts.findLastIndex(p => p.kind === 'user'));
  add(parts.findLastIndex(p => p.kind === 'text'));
  add(parts.findIndex(p => p.kind === 'user'));
  add(parts.findLastIndex(p => !talk(p)));
  add(parts.findLastIndex(p => p.kind === 'diff'));
  for (let i = parts.length - 1; i >= 0; i--) if (talk(parts[i])) add(i);
  for (let i = parts.length - 1; i >= 0; i--) add(i);
  return [...got].sort((a, b) => a - b);
}
