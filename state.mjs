// 상태는 저장하지 않고 볼 때 계산한다. 네 가지뿐: ok 정상 · check 확인 필요 · off 보류 · unknown 모름
export function state(job, hostSeen, now) {
  if (!job.enabled) return 'off';
  if (job.source === 'post') return job.every && now - job.last_ok > job.every * 1.5 ? 'check' : 'ok';
  const late = job.ok === 0 && (!job.last_ok || now - job.last_ok > (job.grace ?? 3600)); // 자주 도는 작업의 한 번 실패는 넘긴다
  if (late) return 'check'; // 컴퓨터가 꺼져도 마지막에 본 실패는 그대로 보여 준다
  if (now - hostSeen > 1200) return 'unknown';
  return job.ok === null ? 'unknown' : 'ok';
}
export function ago(at, now) {
  const s = Math.max(0, now - at);
  return s < 90
    ? '방금'
    : s < 5400
      ? `${Math.round(s / 60)}분 전`
      : s < 129600
        ? `${Math.round(s / 3600)}시간 전`
        : `${Math.floor(s / 86400)}일 전`;
}
export function missing(job, now) {
  // "안 온 것" 한 줄
  if (job.note?.startsWith('멈춤')) return '멈춤'; // 켜져 있는데 죽은 서비스, state가 멈췄다고 한 봇
  if (!job.last_ok) return '성공 기록 없음';
  const d = Math.floor((now - job.last_ok) / 86400);
  return d >= 1 ? `${d}일째 안 옴` : `${ago(job.last_ok, now)}이 마지막`;
}
