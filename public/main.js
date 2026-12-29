import { businesses, consentVersion, solutions } from './options.js';

const menu = document.querySelector('#menu');
const toggle = document.querySelector('.toggle');
function setMenu(open) {
  menu.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', open);
  toggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
}
document.addEventListener('click', (event) => {
  setMenu(toggle.contains(event.target) && !menu.classList.contains('open'));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    setMenu(false);
    toggle.focus();
  }
});
function updateMenu() {
  const current = [...menu.querySelectorAll('a')].find(link => link.hash === location.hash) || menu.querySelector('a');
  menu.querySelector('[aria-current]')?.removeAttribute('aria-current');
  current.setAttribute('aria-current', 'location');
}
window.addEventListener('hashchange', updateMenu);
updateMenu();

const hero = document.querySelector('.hero');
const slides = hero.querySelectorAll('.slide');
const dots = hero.querySelectorAll('.dots button');
const playback = hero.querySelector('.playback');
let index = 0;
let timer;
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
function schedule() {
  clearTimeout(timer);
  playback.textContent = playing ? '자동 전환 정지' : '자동 전환 시작';
  if (playing && !document.hidden && !document.querySelector('dialog[open]')) {
    timer = setTimeout(() => showSlide(1 - index), 5500);
  }
}
function showSlide(next) {
  index = next;
  slides.forEach((slide, i) => {
    slide.classList.toggle('active', i === next);
    slide.setAttribute('aria-hidden', i !== next);
    dots[i].setAttribute('aria-pressed', i === next);
  });
  schedule();
}
dots.forEach((button, i) => button.addEventListener('click', () => showSlide(i)));
playback.addEventListener('click', () => { playing = !playing; schedule(); });
document.addEventListener('visibilitychange', schedule);
let startX;
hero.addEventListener('touchstart', (event) => { startX = event.touches[0].clientX; }, { passive: true });
hero.addEventListener('touchend', (event) => {
  if (Math.abs(event.changedTouches[0].clientX - startX) > 55) showSlide(1 - index);
});
schedule();

function openDialog(dialog) {
  dialog.showModal();
  dialog.querySelector('.panel').scrollTop = 0;
  schedule();
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', schedule);
}

const descriptions = {
  device: ['카드 단말기', '사업자와 비사업자 모두 상담을 신청할 수 있어요. 사업자 종류와 업종을 알려주시면 이용 가능한 단말기와 개통 절차를 안내해 드립니다.'],
  partner: ['파트너 정산', '카드로 결제하고 여러 파트너의 계좌로 한 번에 송금할 수 있어요. 정산할 파트너 등록 방법과 지급 절차를 상담해 보세요.'],
  dreampay: ['드림페이 수기 결제', '앱에서 청구서를 만들고 결제 링크를 문자로 보내세요. 고객이 링크를 열고 직접 카드 정보를 입력해 결제할 수 있어요.'],
  qr: ['QR-Code 결제', '고객이 매장에 비치된 QR 코드를 스마트폰으로 스캔하고 메뉴를 골라 주문과 결제를 진행할 수 있어요.'],
  toss: ['토스 프론트 2', '고객이 직접 결제 수단을 선택하는 매장용 단말기입니다. 사용 중인 포스와의 연결과 설치 방법을 상담해 보세요.'],
  pos: ['POS 솔루션', '매장 주문과 결제를 한곳에서 관리하세요. 매장 운영 방식에 맞춰 포스, 키오스크, 테이블오더와 QR 주문 결제를 함께 상담할 수 있어요.'],
};
const info = document.querySelector('#info');
for (const button of document.querySelectorAll('[data-info]')) {
  button.addEventListener('click', () => {
    const key = button.dataset.info;
    const [title, body] = descriptions[key];
    info.querySelector('h2').textContent = title;
    info.querySelector('p').textContent = body;
    info.querySelector('a').hidden = key !== 'dreampay';
    info.querySelector('[data-apply]').dataset.apply = key === 'qr' ? 'pos' : key;
    openDialog(info);
  });
}
info.querySelector('a').addEventListener('click', () => info.close());

const consultation = document.querySelector('#consultation');
const form = consultation.querySelector('form');
const fields = form.elements;
const success = consultation.querySelector('.success');
const error = form.querySelector('[role="alert"]');
const submit = form.querySelector('.submit');
const policy = document.querySelector('#policy');
async function loadText(name, element) {
  element.textContent = '불러오는 중…';
  try {
    const response = await fetch('/' + name + '.txt', { cache: 'no-cache' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('text/plain')) throw Error();
    const text = (await response.text()).trim();
    if (!text) throw Error();
    const blocks = text.split(/\r?\n\r?\n/).map(block => {
      const heading = /^(제\d+조 |부칙$)/.test(block);
      const node = document.createElement(heading ? 'h3' : 'p');
      node.textContent = block;
      return node;
    });
    element.replaceChildren(...blocks);
    return true;
  } catch {
    element.textContent = '내용을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.';
    return false;
  }
}
for (const button of document.querySelectorAll('[data-policy]')) {
  button.addEventListener('click', () => {
    const name = button.dataset.policy;
    policy.querySelector('h2').textContent = name === 'terms' ? '이용약관' : '개인정보처리방침';
    const body = document.createElement('div');
    policy.querySelector('.policy-body').replaceChildren(body);
    loadText(name, body);
    openDialog(policy);
  });
}

function addOption(group, type, value, text) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  Object.assign(input, { type, name: group, value, required: type === 'radio' });
  label.append(input, text);
  const container = document.getElementById(group);
  container.insertBefore(label, container.querySelector('[value=other]')?.parentElement ?? null);
}
businesses.forEach(value => addOption('business', 'radio', value, value));
for (const [value, text] of Object.entries(solutions)) {
  if (value !== 'other') addOption('solutions', 'checkbox', value, text);
}
const choices = [...form.querySelectorAll('[name=solutions]')];
const other = choices.find(item => item.value === 'other');
function validateChoices() {
  choices[0].setCustomValidity(choices.some(item => item.checked) ? '' : '솔루션을 하나 이상 선택해 주세요.');
  fields.other.required = other.checked;
}
fields.other.addEventListener('input', () => {
  other.checked = Boolean(fields.other.value.trim());
  validateChoices();
});
form.querySelector('#solutions').addEventListener('change', validateChoices);

let attempt;
function setSubmitting(busy) {
  for (const input of form.querySelectorAll('input')) input.disabled = busy;
  submit.disabled = busy;
  submit.textContent = busy ? '접수 중…' : '신청하기';
}

consultation.addEventListener('close', () => {
  attempt = undefined;
  if (submit.disabled) setSubmitting(false);
  form.reset();
  validateChoices();
  error.textContent = '';
  success.hidden = true;
  form.hidden = false;
  form.querySelector('.consent').scrollTop = 0;
});

for (const button of document.querySelectorAll('[data-apply]')) {
  button.addEventListener('click', async () => {
    info.close();
    const key = button.dataset.apply;
    if (key) choices.find(item => item.value === key).checked = true;
    validateChoices();
    openDialog(consultation);
    if (fields.consent.disabled) {
      fields.consent.disabled = !(await loadText('consent', form.querySelector('.consent')));
    }
  });
}
success.querySelector('button').addEventListener('click', () => consultation.close());

const phone = [fields.area, fields.middle, fields.last];
function splitPhone(value) {
  const digits = value.replace(/\D/g, '');
  const match = digits.match(/^(02|050\d|0\d{2})(\d{3,4})(\d{4})$/);
  if (!match) return false;
  phone.forEach((input, i) => { input.value = match[i + 1]; });
  fields.last.focus();
  return true;
}
phone.forEach(input => {
  input.addEventListener('paste', event => {
    if (splitPhone(event.clipboardData.getData('text'))) event.preventDefault();
  });
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '');
    if (input === fields.area && /^(02|050\d|0(?!50)\d\d)$/.test(input.value)) fields.middle.focus();
    if (input === fields.middle && input.value.length === 4) fields.last.focus();
  });
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  error.textContent = '';
  if (fields.consent.disabled) {
    error.textContent = '개인정보 수집 및 이용 동의 내용을 다시 확인해 주세요.';
    return;
  }
  const data = new FormData(form);
  const payload = JSON.stringify({
    name: data.get('name').trim(),
    phone: phone.map(input => input.value).join('-'),
    business: data.get('business'),
    industry: data.get('industry').trim(),
    solutions: data.getAll('solutions'),
    other: other.checked ? fields.other.value.trim() : '',
    consent: fields.consent.checked,
    consentVersion,
  });
  if (attempt?.payload !== payload) attempt = { id: crypto.randomUUID(), payload };
  const current = attempt;
  setSubmitting(true);
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': current.id },
      body: payload,
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    // A saved application still counts if the dialog was closed during the request.
    if (response.ok && result.ok === true) window.dispatchEvent(new Event('consultation:accepted'));
    // A response from a closed dialog must not overwrite a new application.
    if (attempt !== current) return;
    if (!response.ok || result.ok !== true) {
      error.textContent = result.error || '접수하지 못했습니다. 잠시 후 다시 시도해 주세요.';
      return;
    }
  } catch {
    if (attempt === current) error.textContent = '접수 여부를 확인하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.';
    return;
  } finally {
    if (attempt === current) setSubmitting(false);
  }
  form.reset();
  attempt = undefined;
  form.hidden = true;
  success.hidden = false;
  success.querySelector('h2').focus();
});
