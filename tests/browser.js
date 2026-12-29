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
  assert.equal(await page.evaluate(() => window.dataLayer), undefined);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://pylonzpay.com/');
  const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  assert.equal(schema['@graph'].find(item => item['@type'] === 'WebSite').name, '필론즈페이먼츠');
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
  const policy = page.locator('#policy');
  await page.route('**/consent.txt', route => route.fulfill({ status: 503 }), { times: 1 });
  await page.click('.contact');
  await form.getByText(/내용을 불러오지 못했습니다/).waitFor();
  assert.ok(await form.locator('[name="consent"]').isDisabled());
  await page.keyboard.press('Escape');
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
  await form.locator('[data-policy="privacy"]').click();
  await policy.getByText('유동민 이사', { exact: false }).waitFor();
  assert.equal(await policy.locator('h3').count(), 12);
  assert.equal(await policy.locator('.panel').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await policy.locator('.close').click();
  assert.equal(await page.inputValue('#name'), '로컬 테스트');
  assert.equal(await page.isChecked('[name="consent"]'), false);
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
  assert.equal(requests[1].postDataJSON().consentVersion, 'consultation-v4');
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
  assert.equal(await policy.locator('h3').count(), 12);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click('footer [data-policy="privacy"]');
  await policy.getByText(/개인정보 보호책임자 및 열람청구 접수/).waitFor();
  assert.match(await policy.textContent(), /Cloudflare D1/);
  await page.keyboard.press('Escape');

  // Simulate the live hostname using local Pages responses. No requests go to vendors.
  const tags = new Map([
    ['https://www.googletagmanager.com/gtm.js?id=GTM-W56JMSR8', ''],
    ['https://www.clarity.ms/tag/vinx6rrjqb', ''],
    ['https://wsa.mig-log.com/wsalog.js', `
      window.wsa = { inflow: domain => window.site = domain };
      window.wsa_do = () => { window.visits = (window.visits || 0) + 1 };
    `],
    ['https://wcs.naver.net/wcslog.js', `
      window.leads = [];
      window.wcs = { inflow() {}, trans: data => window.leads.push(data) };
      window.wcs_do = () => { window.views = (window.views || 0) + 1 };
    `],
  ]);
  const loaded = [];
  let saved = false;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://pylonzpay.com') {
      if (url.pathname === '/api/consultations') {
        return route.fulfill({ status: saved ? 201 : 503, json: { ok: saved, error: '저장 오류' } });
      }
      return route.fulfill({ response: await page.request.get('http://127.0.0.1:8788' + url.pathname) });
    }
    if (!tags.has(url.href)) return route.abort();
    loaded.push(url.href);
    return route.fulfill({ contentType: 'application/javascript', body: tags.get(url.href) });
  });
  await page.goto('https://pylonzpay.com/');
  assert.deepEqual(loaded.sort(), [...tags.keys()].sort());
  assert.deepEqual(await page.evaluate(() => [site, visits, wcs_add.wa, views]), ['pylonzpay.com', 1, 's_53d5a1dedcfb', 1]);
  const conversions = () => page.evaluate(() => ({
    google: dataLayer.filter(item => item[0] === 'event').map(item => Array.from(item)),
    naver: window.leads,
  }));
  await page.click('.contact');
  await fillConsultation();
  await page.check('[value="api"]');
  await page.check('[name="consent"]');
  await page.click('.submit');
  await page.getByText('저장 오류').waitFor();
  assert.deepEqual(await conversions(), { google: [], naver: [] });
  saved = true;
  await page.click('.submit');
  await page.click('.success button');
  assert.deepEqual(await conversions(), {
    google: [['event', 'conversion', { send_to: 'AW-17932138180/lOe0CNnKjfcbEMTt2uZC' }]],
    naver: [{ type: 'lead' }],
  });
  // Vendor failures should not affect the application or the success dialog.
  tags.clear();
  await page.reload();
  await page.click('.contact');
  await fillConsultation();
  await page.check('[value="api"]');
  await page.check('[name="consent"]');
  await page.click('.submit');
  await page.click('.success button');
  assert.deepEqual(errors, []);
  console.log('Responsive layout, navigation, consultations, SEO and simulated ad conversions passed.');
} finally {
  await browser.close();
}
