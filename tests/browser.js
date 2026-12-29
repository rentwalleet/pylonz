import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Run against the local Pages server only. Intercept all form submissions.
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  const requests = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/consultations', route => {
    requests.push(route.request());
    return requests.length === 1
      ? route.fulfill({ status: 503, json: { error: '저장 오류' } })
      : route.fulfill({ status: 201, json: { ok: true } });
  });
  await page.goto('http://127.0.0.1:8788/');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => {
      image.loading = 'eager';
      return image.decode();
    }));
  });
  for (const width of [1863, 1440, 1024, 880, 768, 701, 480, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
  await page.locator('.dots button').last().click();
  assert.equal(await page.locator('.slide').last().getAttribute('aria-hidden'), 'false');
  await page.click('.toggle');
  await page.click('nav a[href="#partner"]');
  assert.equal(await page.locator('nav').isVisible(), false);

  async function fillConsultation() {
    await page.fill('#name', '로컬 테스트');
    await page.fill('[name="area"]', '010');
    await page.fill('[name="middle"]', '0000');
    await page.fill('[name="last"]', '0000');
    await page.check('[value="개인사업자"]');
    await page.fill('#industry', '테스트업종');
    await page.waitForSelector('[name="consent"]:enabled');
  }

  const form = page.locator('#consultation form');
  for (const close of [
    () => page.click('#consultation .close'),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(4, 4),
  ]) {
    await page.click('.contact');
    await fillConsultation();
    await page.check('[value="api"]');
    await page.fill('[name="other"]', '기타 문의');
    await page.check('[name="consent"]');
    await close();
    await page.locator('#consultation').waitFor({ state: 'hidden' });
    await page.click('.contact');
    assert.equal(await form.locator('input:checked').count(), 0);
    assert.ok(await form.locator('input[type=text], input[type=tel]').evaluateAll(inputs => inputs.every(input => !input.value)));
    assert.equal(await form.locator('[name="other"]').evaluate(input => input.required), false);
    assert.equal(await form.locator('[role="alert"]').textContent(), '');
    await page.keyboard.press('Escape');
  }

  await page.click('[data-info="qr"]');
  await page.click('#info [data-apply]');
  assert.deepEqual(await form.evaluate(node => new FormData(node).getAll('solutions')), ['pos']);
  await fillConsultation();
  assert.match(await form.locator('.consent').textContent(), /Telegram 봇.*성명, 전화번호 전체/);
  await page.click('.submit');
  assert.equal(requests.length, 0);
  await page.check('[name="consent"]');
  await page.click('.submit');
  await page.getByText('저장 오류').waitFor();
  await page.click('.submit');
  await page.click('.success button');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].headers()['idempotency-key'], requests[1].headers()['idempotency-key']);
  assert.equal(requests[1].postDataJSON().phone, '010-0000-0000');
  assert.equal(requests[1].postDataJSON().consentVersion, 'consultation-v2');
  await page.click('.contact');
  assert.equal(await page.inputValue('#name'), '');
  assert.equal(await page.isChecked('[name="consent"]'), false);

  // Hold a response until the dialog is reopened with a different draft.
  const pending = Promise.withResolvers();
  await page.route('**/api/consultations', route => pending.resolve(route), { times: 1 });
  await fillConsultation();
  await page.check('[value="api"]');
  await page.check('[name="consent"]');
  await page.click('.submit');
  const route = await pending.promise;
  await page.keyboard.press('Escape');
  await page.click('.contact');
  await page.fill('#name', '새 상담');
  const finished = page.waitForEvent('requestfinished', request => request.url().endsWith('/api/consultations'));
  await route.fulfill({ status: 201, json: { ok: true } });
  await finished;
  assert.ok(await form.isVisible());
  assert.equal(await page.inputValue('#name'), '새 상담');
  assert.ok(await page.isEnabled('.submit'));
  await page.keyboard.press('Escape');
  await page.click('[data-policy="terms"]');
  await page.getByText(/제1조 목적/).waitFor();
  assert.deepEqual(errors, []);
  console.log('Responsive layout, navigation and consultation flow passed.');
} finally {
  await browser.close();
}
