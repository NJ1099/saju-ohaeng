// 귀인 지도 · 생년월일 유형 · 약관 UI 검증 (Playwright).
// 서버가 http://localhost:4476 에 떠 있어야 한다: node server.js
// 실행: node tests/verify-map.mjs
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:4476';

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; fails.push(`✗ ${name}${extra ? ` — ${extra}` : ''}`); console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ''}`); }
}
function eq(name, got, want) {
  ok(name, JSON.stringify(got) === JSON.stringify(want), `기대 ${JSON.stringify(want)} / 실제 ${JSON.stringify(got)}`);
}

const browser = await chromium.launch();
const errors = [];

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return page;
}

/** 지도 화면에서 현재 링크를 만든다(앱과 같은 방식으로 조립). */
const mapLink = (page, withGuest) => page.evaluate((g) => {
  const s = window.__gwiinmap.state;
  const q = new URLSearchParams(g ? { h: s.hostEnc, g: s.guestEnc } : { h: s.hostEnc });
  return `${location.origin}${location.pathname}#/map?${q.toString()}`;
}, withGuest);

// ── 1) 메뉴에 귀인 지도가 있다 ─────────────────────────────
{
  console.log('\n[1] 메뉴');
  const page = await newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  eq('메뉴 타일 3개', await page.locator('.menu-tile').count(), 3);
  eq('타일 라벨', await page.locator('.menu-tile .mt-name').allTextContents(), ['사주', '타로', '귀인 지도']);
  ok('푸터 노출', await page.isVisible('.site-foot'));
  await page.context().close();
}

// ── 2) 생년월일 유형 카드 (사주 결과) ──────────────────────
{
  console.log('\n[2] 생년월일 유형');
  const page = await newPage();
  await page.goto(`${BASE}/#/saju`, { waitUntil: 'networkidle' });
  await page.fill('#in-name', '홍길동');
  await page.selectOption('#in-year', '1992');
  await page.selectOption('#in-month', '7');
  await page.selectOption('#in-day', '8');
  await page.click('#btn-submit');
  await page.waitForSelector('.persona-card', { timeout: 5000 });

  eq('유형 라벨', await page.textContent('.persona-label b'), '여름 화초형');
  eq('한 줄 해석', await page.textContent('.persona-tagline'), '뜨거운 날에도 쉽게 시들지 않는 사람');
  eq('기질 칩 3개', await page.locator('.persona-traits .chip').count(), 3);
  ok('계절 자리 설명', (await page.textContent('.persona-stance b')).includes('여름에 태어난 화초'));
  ok('그늘(주의) 접힘', !(await page.locator('.persona-more p').isVisible()));
  await page.click('.persona-more summary');
  await page.waitForTimeout(200);
  ok('그늘 펼침', await page.locator('.persona-more p').isVisible());

  // 용어 팝오버 — 물상론이 사전에 있어야 한다
  await page.locator('.persona-note .term[data-term="물상론"]').click();
  await page.waitForTimeout(250);
  ok('물상론 팝오버', (await page.textContent('#term-pop .tp-def')).includes('자연물에 빗대'));

  // 다른 생일은 다른 유형이 나온다 (40조합이 실제로 갈리는지)
  await page.click('#btn-restart');
  await page.waitForTimeout(300);
  await page.selectOption('#in-year', '2000');
  await page.selectOption('#in-month', '11');
  await page.selectOption('#in-day', '2');
  await page.click('#btn-submit');
  await page.waitForSelector('.persona-card', { timeout: 5000 });
  eq('다른 생일 → 다른 유형', await page.textContent('.persona-label b'), '가을 큰나무형');
  await page.context().close();
}

// ── 2b) 공유 링크 값 — 정해진 값만 받는다 ─────────────────
{
  console.log('\n[2b] 공유 링크 값 확인');
  const page = await newPage();
  await page.goto(`${BASE}/?y=1992&mo=7&d=8&g=${encodeURIComponent('기타')}&c=other&b=other`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.result-birth', { timeout: 5000 });
  eq('모르는 성별은 기본값', await page.textContent('.result-birth'), '양력 1992.07.08 · 시간 미상 · 남');
  await page.goto(`${BASE}/?y=1992&mo=7&d=8&g=${encodeURIComponent('여')}&c=lunar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.result-birth', { timeout: 5000 });
  const birth = await page.textContent('.result-birth');
  ok('올바른 값은 그대로', birth.startsWith('음력 1992.7.8') && birth.endsWith('여'), birth);
  await page.context().close();
}

// ── 3) 귀인 지도 — 만들기 → 참여 → 누적 ────────────────────
{
  console.log('\n[3] 귀인 지도 전체 흐름');
  const host = await newPage();
  await host.goto(`${BASE}/#/map`, { waitUntil: 'networkidle' });
  await host.waitForSelector('#gm-host-form', { timeout: 5000 });
  eq('유형 소개 5종', await host.locator('.gm-type-chip').count(), 5);

  await host.fill('#gm-h-name', '기웅');
  await host.selectOption('#gm-h-year', '1992');
  await host.selectOption('#gm-h-month', '7');
  await host.selectOption('#gm-h-day', '8');
  await host.click('#gm-host-form .cta');
  await host.waitForSelector('.gm-tally', { timeout: 5000 });

  eq('지도 제목', await host.textContent('.gm-title'), '기웅님의 귀인 지도');
  ok('방장 유형 표시', (await host.textContent('.gm-host-card b')).includes('형'));
  ok('부족한 기운 힌트', (await host.textContent('.gm-host-hint')).includes('귀한 구성'));
  ok('처음엔 비어 있음', (await host.textContent('.gm-empty')).includes('아직 아무도 없어요'));

  const invite = await mapLink(host, false);
  ok('초대 링크에 방장 정보', invite.includes('#/map?h='));

  // 친구가 참여
  const guest = await newPage();
  await guest.goto(invite, { waitUntil: 'networkidle' });
  await guest.waitForSelector('#gm-guest-form', { timeout: 5000 });
  ok('참여 화면에 방장 이름', (await guest.textContent('.gm-title')).includes('기웅'));
  ok('참여 폼 안내', (await guest.textContent('.gm-form-title')).includes('어떤 사람일까'));

  await guest.fill('#gm-g-name', '지영');
  await guest.selectOption('#gm-g-year', '1990');
  await guest.selectOption('#gm-g-month', '3');
  await guest.selectOption('#gm-g-day', '21');
  await guest.click('#gm-guest-form .cta');
  await guest.waitForSelector('.gm-result-type', { timeout: 5000 });

  const type = (await guest.textContent('.gm-result-type')).replace(/\s+/g, ' ').trim();
  ok('관계 유형 판정', /귀인|단짝|내 사람|오른팔|호랑이 선생/.test(type), type);
  ok('판정 근거 노출', (await guest.locator('.gm-reasons li').count()) >= 1);
  ok('참여자 본인 유형도 보여 줌', await guest.isVisible('.gm-host-card.inline'));
  ok('생년월일이 링크에 담긴다는 고지', (await guest.textContent('.gm-send .gm-privacy')).includes('생년월일'));

  // 방장이 결과 링크를 열면 지도에 쌓인다
  const resultUrl = await mapLink(guest, true);
  await host.goto(resultUrl, { waitUntil: 'networkidle' });
  await host.waitForSelector('.gm-entry', { timeout: 5000 });
  eq('지도에 1명', await host.locator('.gm-entry').count(), 1);
  ok('이름 표시', (await host.textContent('.gm-entry-body b')) === '지영');
  ok('집계 반영', (await host.textContent('.gm-tally')).replace(/\s+/g, '').includes('1'));

  // 새로고침해도 남아 있다
  await host.goto(`${BASE}/#/map`, { waitUntil: 'networkidle' });
  await host.waitForSelector('.gm-entry', { timeout: 5000 });
  eq('새로고침 후에도 유지', await host.locator('.gm-entry').count(), 1);

  // 삭제
  await host.click('.gm-entry-del');
  await host.waitForTimeout(400);
  eq('삭제되면 사라짐', await host.locator('.gm-entry').count(), 0);

  // 전체 지우기 → 다시 만들기 화면
  await host.click('#gm-reset');
  await host.waitForSelector('#gm-host-form', { timeout: 5000 });
  ok('전체 지우기 후 초기 화면', await host.isVisible('#gm-host-form'));

  await guest.context().close();
  await host.context().close();
}

// ── 3a) 저장된 지도를 묻지 않고 덮어쓰지 않는다 ─────────────
{
  console.log('\n[3a] 저장된 지도 보호');
  const page = await newPage();
  let answer = false, asked = 0;
  page.on('dialog', (d) => { asked++; return answer ? d.accept() : d.dismiss(); });
  const MINE = '나~m~s~1992~7~8~~~', OTHER = '다른이~f~s~1980~5~5~~~', FRIEND = '지영~f~s~1990~3~21~~~';
  const link = (q) => `${BASE}/#/map?${new URLSearchParams(q)}`;
  const stored = () => page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem(window.__gwiinmap.STORE_KEY));
    return s && { host: s.host, names: s.entries.map((e) => e.name) };
  });
  const mine = { host: MINE, names: ['지영'] };
  // 같은 페이지에서 해시만 바뀌는 이동과 새로 여는 이동을 모두 거치도록 빈 화면을 지난다
  const open = async (q) => { await page.goto('about:blank'); await page.goto(link(q), { waitUntil: 'networkidle' }); };

  await open({ h: MINE, all: FRIEND });
  eq('내 지도 링크로 옮겨 오기', await stored(), mine);
  eq('빈 브라우저에서는 묻지 않는다', asked, 0);

  await open({ h: OTHER, all: '' });
  eq('다른 지도 링크 — 취소하면 그대로', await stored(), mine);
  eq('한 번만 묻는다', asked, 1);
  ok('내 지도를 보여 준다', (await page.textContent('.gm-title')).startsWith('나님'));

  await open({ h: '깨진값', all: '' });
  eq('손상된 지도 링크 — 그대로', await stored(), mine);
  ok('손상 안내', await page.isVisible('.gm-error'));

  await open({ h: OTHER, g: FRIEND });
  await page.click('#gm-make-mine');
  ok('이미 지도가 있으면 내 지도로', (await page.textContent('.gm-title')).startsWith('나님'));
  eq('내 지도 만들기 — 그대로', await stored(), mine);

  await page.click('#gm-reset');
  eq('전체 지우기 — 취소하면 그대로', await stored(), mine);

  answer = true;
  await open({ h: OTHER, all: '' });
  eq('다른 지도 링크 — 확인하면 바뀐다', await stored(), { host: OTHER, names: [] });

  const back = await page.evaluate(() => {
    const { encodePerson, decodePerson } = window.__gwiinmap;
    return encodePerson({ ...decodePerson('x~m~s~1990~1~1~~~'), name: '김,철수' }).split(',').length;
  });
  eq('이름의 쉼표가 사람 구분자와 섞이지 않는다', back, 1);
  await page.context().close();
}

// ── 3c) 복사 결과 안내 · 지도 화면 밖에서의 동작 ───────────
{
  console.log('\n[3c] 복사 결과 안내 · 숨은 지도');
  const page = await newPage();
  // 복사가 막힌 브라우저 흉내: 예외 없이 false 만 돌려준다
  await page.addInitScript(() => {
    navigator.clipboard.writeText = (t) => (window.__allow ? ((window.__copied = t), Promise.resolve()) : Promise.reject(new Error('막힘')));
    document.execCommand = () => false;
    window.confirm = () => true;
  });
  const toast = () => page.textContent('#toast');
  const ME = '나~m~s~1992~7~8~~~', YOU = '지영~f~s~1990~3~21~~~';
  const hash = (q) => `#/map?${new URLSearchParams(q)}`;

  await page.goto(`${BASE}/${hash({ h: ME, all: YOU })}`, { waitUntil: 'networkidle' });
  await page.click('#gm-copy-invite');
  ok('지도 링크 복사 실패를 알린다', (await toast()).includes('복사하지 못했어요'));
  await page.evaluate(() => { window.__allow = true; });
  await page.click('#gm-copy-invite');
  eq('지도 링크 복사 성공', await toast(), '링크를 복사했어요.');

  // 지도를 떠나면 궤도 그림이 멈추고, 돌아오면 다시 돈다
  const moving = async () => {
    const at = () => page.evaluate(() => document.querySelector('.gm-orb-spin').getAttribute('transform'));
    await page.waitForTimeout(100);
    const before = await at();
    await page.waitForTimeout(200);
    return (await at()) !== before;
  };
  ok('지도에서는 궤도가 돈다', await moving());
  await page.click('#btn-home');
  ok('다른 화면에서는 멈춘다', !(await moving()));
  const renders = page.evaluate(() => new Promise((done) => {
    let n = 0;
    new MutationObserver(() => n++).observe(document.querySelector('#map-root'), { childList: true });
    setTimeout(() => done(n), 500);
  }));
  await page.click('.menu-tile:has-text("귀인 지도")');
  eq('돌아올 때 한 번만 그린다', await renders, 1);
  ok('돌아오면 다시 돈다', await moving());

  // 결과 링크 화면의 「링크 복사」는 지금 보이는 결과를 담는다
  await page.evaluate((h) => { location.hash = h; }, hash({ h: '방장~f~s~1980~5~5~~~', g: YOU }));
  await page.waitForSelector('#gm-copy-result');
  await page.evaluate(() => { window.__gwiinmap.state.guestEnc = '예전값~m~s~1970~1~1~~~'; });
  await page.click('#gm-copy-result');
  ok('보이는 결과의 링크', decodeURIComponent(await page.evaluate(() => window.__copied)).includes(YOU));

  // 사주 화면
  await page.goto(`${BASE}/?y=1992&mo=7&d=8`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#btn-copy');
  await page.evaluate(() => document.querySelector('[data-share="link"]').click());
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('복사'));
  ok('사주 링크 복사 실패를 알린다', (await toast()).includes('복사하지 못했어요'));
  await page.evaluate(() => { window.__allow = true; });
  for (const [btn, name] of [['#btn-copy', '프롬프트를'], ['#btn-copy-theory', '명리 관법 프롬프트를']]) {
    const label = await page.textContent(btn);
    await page.click(btn);
    await page.waitForFunction((b) => document.querySelector(b).textContent.startsWith('✓'), btn);
    ok(`${name} 복사 안내`, (await toast()).startsWith(name));
    await page.click(btn);
    await page.waitForTimeout(2900);
    eq(`${name} 연달아 눌러도 문구가 돌아온다`, await page.textContent(btn), label);
  }
  await page.route('**/data/*.txt', (r) => r.fulfill({ status: 404, body: '없음' }));
  await page.evaluate(() => { window.__copied = null; });
  await page.click('#btn-copy');
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('불러올 수 없'));
  eq('템플릿을 못 받으면 복사하지 않는다', await page.evaluate(() => window.__copied), null);
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('404')));
  await page.context().close();
}

// ── 3b) 귀인 지도 날짜 — 윤달·말일 ────────────────────────────────
{
  console.log('\n[3b] 귀인 지도 날짜 가드');
  const page = await newPage();
  await page.goto(`${BASE}/#/map`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#gm-h-year', { timeout: 5000 });
  const yearNow = new Date().getFullYear();
  const years = await page.locator('#gm-h-year option').evaluateAll((els) => els.map((e) => e.value));
  ok('연도 하한 1900', years.includes('1900'));
  ok('연도 상한은 다음 해', years.includes(String(yearNow + 1)));
  ok('고정 상한 2026만 있지 않음', years.includes(String(yearNow + 1)) && years[0] === String(yearNow + 1));

  await page.selectOption('#gm-h-year', '1990');
  await page.selectOption('#gm-h-month', '2');
  eq('1990년 2월은 28일', await page.locator('#gm-h-day option').count(), 28);

  await page.locator('#gm-h-cal .seg[data-val="lunar"]').click();
  await page.selectOption('#gm-h-year', '2020');
  await page.selectOption('#gm-h-month', '5');
  ok('2020년 음력 5월은 윤달 아님', await page.locator('#gm-h-leap-wrap').isHidden());
  await page.selectOption('#gm-h-month', '4');
  ok('2020년 음력 4월은 윤달 옵션', await page.locator('#gm-h-leap-wrap').isVisible());
  await page.check('#gm-h-leap');
  eq('2020 윤4월은 29일', await page.locator('#gm-h-day option').count(), 29);
  await page.context().close();
}

// ── 4) 손상된 지도 링크 방어 ───────────────────────────────
{
  console.log('\n[4] 손상 링크 방어');
  const page = await newPage();
  await page.goto(`${BASE}/#/map?h=%EA%B9%A8%EC%A7%84%EA%B0%92`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  ok('안내 메시지 노출', await page.isVisible('.gm-error'));
  eq('라우트 유지', await page.getAttribute('body', 'data-route'), 'map');
  await page.context().close();
}

// ── 5) 약관 · 개인정보처리방침 ─────────────────────────────
{
  console.log('\n[5] 약관·개인정보처리방침');
  const page = await newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await page.click('.foot-link:has-text("이용약관")');
  await page.waitForTimeout(400);
  eq('약관 라우트', await page.getAttribute('body', 'data-route'), 'terms');
  eq('약관 제목', await page.textContent('#route-terms .legal-title'), '이용약관');
  ok('면책 조항', (await page.textContent('#route-terms')).includes('전문적 판단도 대체하지 않습니다'));

  await page.click('#route-terms .legal-btn:has-text("개인정보처리방침")');
  await page.waitForTimeout(400);
  eq('개인정보 라우트', await page.getAttribute('body', 'data-route'), 'privacy');
  eq('개인정보 제목', await page.textContent('#route-privacy .legal-title'), '개인정보처리방침');
  ok('서버 미전송 고지', (await page.textContent('#route-privacy')).includes('서버로 전송되거나 저장되지 않습니다'));
  ok('공유 링크 주의', (await page.textContent('#route-privacy')).includes('주소(URL) 안에 담깁니다'));
  ok('문의 이메일', (await page.textContent('#route-privacy')).includes('kiwoong0219@gmail.com'));
  eq('표 2개', await page.locator('#route-privacy .legal-table').count(), 2);

  // 새로고침으로 직접 진입
  await page.goto(`${BASE}/#/privacy`, { waitUntil: 'networkidle' });
  ok('직접 진입 가능', await page.isVisible('#route-privacy'));
  await page.context().close();
}

// ── 결과 ───────────────────────────────────────────────────
const realErrors = errors.filter((e) => !/favicon|ERR_NETWORK_CHANGED/i.test(e));
ok('콘솔 에러 0', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

await browser.close();
console.log(`\n귀인 지도·유형·약관 검증: ${pass} PASS / ${fail} FAIL`);
if (fails.length) { console.log('\n' + fails.join('\n')); process.exit(1); }
