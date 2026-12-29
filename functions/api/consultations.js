import { businesses, consentVersion, solutions } from '../../public/options.js';

const reply = (status, error) => Response.json(error ? { error } : { ok: true }, {
  status, headers: { 'Cache-Control': 'no-store' },
});

function validText(value, limit) {
  return typeof value === 'string' && value.trim() && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value);
}

function validate(data) {
  if (!validText(data?.name, 50)) return '성명을 확인해 주세요.';
  if (typeof data.phone !== 'string' || !/^(02|0[1-9]\d|050\d)-\d{3,4}-\d{4}$/.test(data.phone)) return '전화번호를 확인해 주세요.';
  if (!businesses.includes(data.business)) return '사업자 종류를 선택해 주세요.';
  if (!validText(data.industry, 80)) return '업종을 확인해 주세요.';
  const selected = data.solutions;
  if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length ||
      !selected.every(key => typeof key === 'string' && Object.hasOwn(solutions, key))) {
    return '상담할 솔루션을 선택해 주세요.';
  }
  if (selected.includes('other') && !validText(data.other, 100)) return '기타 솔루션을 입력해 주세요.';
  if (data.consent !== true) return '개인정보 수집 및 이용 동의가 필요합니다.';
  if (data.consentVersion !== consentVersion) return '개인정보 수집 및 이용 안내가 변경되었습니다. 새로고침 후 다시 확인해 주세요.';
}

function formatNotification({ id, receivedAt, name, phone, business, industry, selected, other }) {
  return [
    '🔔 필론즈페이 신규 상담접수',
    `접수 일시  ${receivedAt} (한국 시간)`,
    '',
    `성명  ${name}`,
    `전화번호  ${phone}`,
    `사업자 종류  ${business}`,
    `업종  ${industry}`,
    '',
    '관심 솔루션',
    ...selected.map(label => `• ${label}`),
    ...(other ? [`기타 입력 내용  ${other}`] : []),
    '',
    '개인정보 수집 및 이용 동의  완료',
    `접수 번호  ${id}`,
  ].join('\n');
}

async function notify(env, consultation) {
  const { id } = consultation;
  let status = 'unconfigured';
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    status = 'failed';
    try {
      const response = await fetch('https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text: formatNotification(consultation),
          protect_content: true,
          link_preview_options: { is_disabled: true },
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok && (await response.json()).ok === true) status = 'sent';
    } catch {
      // Do not log request URLs containing the bot token.
    }
  }
  if (status !== 'sent') console.warn('Consultation notification', id, status);
  try {
    await env.DB.prepare('UPDATE consultations SET notification_status = ? WHERE id = ?').bind(status, id).run();
  } catch {
    console.error('Could not record notification status', id);
  }
}

export async function onRequest({ request, env, waitUntil }) {
  if (request.method !== 'POST') return reply(405, 'POST 요청만 가능합니다.');
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, '요청 출처를 확인해 주세요.');
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    return reply(415, '지원하지 않는 요청 형식입니다.');
  }
  const id = request.headers.get('Idempotency-Key');
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(id)) {
    return reply(400, '접수 번호를 확인해 주세요.');
  }
  let data;
  try {
    if (Number(request.headers.get('Content-Length')) > 4096) return reply(413, '요청이 너무 큽니다.');
    const body = await request.text();
    if (body.length > 4096) return reply(413, '요청이 너무 큽니다.');
    data = JSON.parse(body);
  } catch {
    return reply(400, '신청 정보를 읽을 수 없습니다.');
  }
  const error = validate(data);
  if (error) return reply(400, error);
  const phone = data.phone.replaceAll('-', '');
  const name = data.name.trim();
  const industry = data.industry.trim();
  const selected = data.solutions.map(key => solutions[key]);
  const other = data.solutions.includes('other') ? data.other.trim() : '';
  let inserted;
  try {
    // A single conditional insert keeps concurrent retries from creating duplicate alerts.
    inserted = await env.DB.prepare(`
      INSERT INTO consultations (id, name, phone, business, industry, solutions, other, consent_version)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT count(*) FROM consultations WHERE phone = ? AND created_at >= datetime('now', '-10 minutes')) < 3
      ON CONFLICT(id) DO NOTHING
      RETURNING datetime(created_at, '+9 hours') AS receivedAt
    `).bind(id, name, phone, data.business, industry, JSON.stringify(selected), other, consentVersion, phone).first();
    if (!inserted) {
      const existing = await env.DB.prepare('SELECT 1 FROM consultations WHERE id = ? AND phone = ?').bind(id, phone).first();
      if (existing) return reply(200);
      return reply(429, '접수 요청이 많습니다. 10분 후 다시 시도해 주세요.');
    }
  } catch {
    console.error('Consultation storage failed', id);
    return reply(503, '저장하지 못했습니다. 잠시 후 다시 시도하거나 02-3482-2085로 문의해 주세요.');
  }
  waitUntil(notify(env, {
    id, receivedAt: inserted.receivedAt, name, phone: data.phone, business: data.business, industry, selected, other,
  }));
  return reply(201);
}
