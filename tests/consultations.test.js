import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/consultations.js';

const migration = readFileSync(new URL('../migrations/0001_consultations.sql', import.meta.url), 'utf8');
const input = {
  name: '테스트', phone: '010-0000-0000', industry: '음식점', business: '개인사업자',
  solutions: ['pos', 'other'], other: '문의 예시', consent: true,
};

function setup(t) {
  const db = new DatabaseSync(':memory:');
  db.exec(migration);
  t.after(() => db.close());
  const env = {
    DB: {
      prepare(sql) {
        const stmt = db.prepare(sql);
        return {
          bind: (...args) => ({
            run: () => ({ meta: stmt.run(...args) }),
            first: () => stmt.get(...args),
          }),
        };
      },
    },
    TELEGRAM_BOT_TOKEN: 'fake',
    TELEGRAM_CHAT_ID: 'test',
  };
  const telegram = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }));
  async function submit(data = input, id = crypto.randomUUID(), options = {}) {
    const request = new Request('https://test.invalid/api/consultations', {
      method: 'POST', body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id, ...options },
    });
    const work = [];
    const result = await onRequest({ request, env, waitUntil: promise => work.push(promise) });
    await Promise.all(work);
    return result.status;
  }
  return { env, submit, telegram, rows: () => db.prepare('SELECT * FROM consultations').all() };
}

test('stores selected options, sends only the reference, and ignores a retry', async t => {
  const { submit, telegram, rows } = setup(t);
  const id = crypto.randomUUID();
  assert.equal(await submit(input, id), 201);
  assert.equal(await submit(input, id), 200);
  assert.equal(rows().length, 1);
  const [record] = rows();
  assert.equal(record.phone, '01000000000');
  assert.equal(record.other, input.other);
  assert.deepEqual(JSON.parse(record.solutions), ['포스, 키오스크, 테이블오더, QR주문결제', '기타']);
  assert.equal(record.notification_status, 'sent');
  assert.equal(telegram.mock.callCount(), 1);
  const [url, options] = telegram.mock.calls[0].arguments;
  assert.equal(url, 'https://api.telegram.org/botfake/sendMessage');
  const message = JSON.parse(options.body);
  assert.equal(message.chat_id, 'test');
  assert.ok(message.text.includes(id));
  for (const value of [input.name, input.phone, record.phone, input.other, input.industry]) {
    assert.ok(!message.text.includes(value));
  }
});

test('rejects invalid or cross-site submissions before writing or notifying', async t => {
  const { submit, telegram, rows } = setup(t);
  for (const invalid of [
    { name: ' ' }, { phone: '123' }, { industry: 'x'.repeat(81) }, { business: 'invalid' },
    { solutions: [] }, { solutions: ['other'], other: '' }, { solutions: ['__proto__'] },
    { solutions: ['api', 'api'] }, { consent: false }, { consent: 'true' },
  ]) assert.equal(await submit({ ...input, ...invalid }), 400);
  assert.equal(await submit(input, 'invalid'), 400);
  assert.equal(await submit(input, undefined, { Origin: 'https://other.invalid' }), 403);
  assert.equal(await submit(input, undefined, { 'Content-Type': 'text/plain' }), 415);
  assert.equal(await submit({ ...input, name: 'x'.repeat(5000) }), 413);
  assert.equal(rows().length, 0);
  assert.equal(telegram.mock.callCount(), 0);
});

test('limits new submissions by phone and still accepts a retry', async t => {
  const { submit, rows, telegram } = setup(t);
  const id = crypto.randomUUID();
  assert.equal(await submit(input, id), 201);
  await submit();
  await submit();
  assert.equal(await submit(), 429);
  assert.equal(await submit(input, id), 200);
  assert.equal(rows().length, 3);
  assert.equal(telegram.mock.callCount(), 3);
});

test('keeps the submission if Telegram fails or is not configured', async t => {
  const { submit, rows, env, telegram } = setup(t);
  telegram.mock.mockImplementationOnce(async () => { throw new Error('offline'); });
  assert.equal(await submit(), 201);
  assert.equal(rows()[0].notification_status, 'failed');
  delete env.TELEGRAM_CHAT_ID;
  assert.equal(await submit(), 201);
  assert.equal(rows()[1].notification_status, 'unconfigured');
  assert.equal(telegram.mock.callCount(), 1);
});

test('never sends a notification or reports success when D1 is unavailable', async t => {
  const { submit, telegram, env } = setup(t);
  delete env.DB;
  assert.equal(await submit(), 503);
  assert.equal(telegram.mock.callCount(), 0);
});
