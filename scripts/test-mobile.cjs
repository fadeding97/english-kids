// npm install --no-save --package-lock=false playwright && npx playwright install chromium webkit
// node scripts/test-mobile.cjs   (不依赖线上网站或真实 B 站视频)
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit, devices } = require('playwright');
const site = 'https://english.test/';
const root = path.resolve(__dirname, '..');
const start = new Date('2026-03-01T04:00:00Z');
const cases = [];
const test = (name, run) => cases.push({ name, run });
const enter = async p => {
  await p.tap('[data-task="0"]');
  await p.waitForSelector('#player iframe');
};
const confirm = p => p.tap('#watchTimer [data-confirm-play]');
const playback = p => p.evaluate(() => ({
  seconds: use.sec, episode: player.idx, locked: player.locked,
  history: useHist(), progress: progress['Super Simple Songs']
}));

test('播放器请求失败，不扣时、不覆盖旧记录、不跳集', async p => {
  await p.evaluate(() => {
    progress['Super Simple Songs'] = {ep: 0, t: 20, at: 123};
    saveJSON('progress', progress);
  });
  const prev = await playback(p);
  await enter(p);
  await p.clock.runFor(145000);
  await p.reload();
  const now = await playback(p);
  assert.deepEqual(now, prev);
  await p.evaluate(() => { settings.limit = 15; });
  await enter(p);
  await p.clock.runFor(32000);
  assert.equal(await p.locator('#player iframe').count(), 0);
  assert.deepEqual(await playback(p), prev);
});

test('空白 iframe 加载和聚焦不算播放，确认后才计时，停止后不再计时', async (p, frame) => {
  frame.respond = true;
  await enter(p);
  await p.focus('#player iframe');
  await p.clock.runFor(6000);
  assert.equal((await playback(p)).seconds, 0);
  await p.tap('#watchTimer [data-replay]');
  await confirm(p);
  await p.clock.runFor(5100);
  const state = await playback(p);
  assert.equal(state.seconds, 5);
  assert.equal(state.history['2026-03-01'], 5);
  assert.equal(state.progress.t, 5);
  await p.tap('[data-stop-play]');
  await p.clock.runFor(8000);
  assert.equal((await playback(p)).seconds, 5);
  assert.equal(await p.locator('#player iframe').count(), 0);
});

test('确认后可连播，倒计时和下一集等待确认期间不扣时', async (p, frame) => {
  frame.respond = true;
  await enter(p);
  await p.evaluate(() => { player.dur = 8; });
  await confirm(p);
  await p.clock.runFor(15500);
  await p.waitForFunction(() => player.idx === 1);
  assert.equal((await playback(p)).seconds, 8);
  await p.clock.runFor(6000);
  assert.equal((await playback(p)).seconds, 8);
  assert.equal((await playback(p)).progress.ep, 0);
  await confirm(p);
  await p.clock.runFor(5000);
  assert.equal((await playback(p)).progress.ep, 1);
});

test('家长限时到点锁定，不能继续计时', async (p, frame) => {
  frame.respond = true;
  await p.evaluate(() => { settings.limit = 15; use.sec = 895; });
  await enter(p);
  await confirm(p);
  await p.clock.runFor(9500);
  assert.equal((await playback(p)).seconds, 900);
  assert.equal(await p.locator('.lock').isVisible(), true);
  assert.equal(await p.locator('#player iframe').count(), 0);
});

async function suite(name, engine) {
  const browser = await engine.launch({ executablePath: process.env[name.toUpperCase() + '_PATH'] });
  try {
    for (const {name: label, run} of cases) {
      const p = await browser.newPage({...devices['iPhone 14'], locale:'zh-CN', timezoneId:'Asia/Shanghai', reducedMotion:'reduce'});
      const errors = [], frame = {respond: false};
      p.setDefaultTimeout(6000);
      p.on('pageerror', e => errors.push(e.message));
      await p.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === 'https://player.bilibili.com' && frame.respond)
          return route.fulfill({contentType:'text/html', body:'<!doctype html><button>播放</button>'});
        if (url.origin + '/' !== site) return route.abort();
        const file = url.pathname === '/' ? '/index.html' : url.pathname;
        return route.fulfill({path: path.join(root, file)});
      });
      try {
        await p.clock.install({time: start});
        await p.goto(site);
        await run(p, frame);
        assert.deepEqual(errors, []);
        console.log(name, 'PASS', label);
      } catch (err) {
        console.error(name, 'FAIL', label, err);
        process.exitCode = 1;
      } finally { await p.context().close(); }
    }
  } finally { await browser.close(); }
}

(async () => {
  await suite('chromium', chromium);
  await suite('webkit', webkit);
})().catch(e => { console.error(e); process.exitCode = 1; });
