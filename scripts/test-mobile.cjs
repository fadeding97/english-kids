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
  assert.deepEqual(await playback(p), prev);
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

const finish = (p, n) => p.tap('[data-task-done="' + n + '"]');
const changeAge = (p, months) => p.evaluate(m => setMonths(m), months);
const done = p => p.evaluate(() => doneToday());
// 切换阶段 400ms 后会预加载新词录音，等这一批请求解码完再刷新，避免中断 WebKit 的请求。
const waitForAudio = p => p.waitForFunction(() => gameLines(GAME_FALLBACK).every(t => BUF.get(audioName(t))));

test('月龄切换与刷新后任务独立，另一阶段做两件不能凑出一张贴纸', async p => {
  await enter(p);
  await finish(p, 0);
  await p.reload();
  assert.deepEqual(await done(p), [0]);
  await changeAge(p, 64);
  assert.equal(await p.locator('.td-task.ok').count(), 0);
  await waitForAudio(p);
  await p.reload();
  assert.deepEqual(await done(p), []);
  await waitForAudio(p);
  await p.tap('[data-task="1"]');
  await finish(p, 1);
  await p.reload();
  await waitForAudio(p);
  await p.tap('[data-task="2"]');
  await finish(p, 2);
  assert.deepEqual(await done(p), [1,2]);
  assert.deepEqual(await p.evaluate(() => [streak(), stickers()]), [0,{}]);
  await p.reload();
  await changeAge(p, 13);
  assert.deepEqual(await done(p), [0]);
  await changeAge(p, 64);
  assert.deepEqual(await done(p), [1,2]);
  await enter(p);
  await finish(p, 0);
  assert.equal(await p.locator('.dn').count(), 1);
  await p.reload();
  await changeAge(p, 13);
  assert.deepEqual(await done(p), [0]);
  assert.deepEqual(await p.evaluate(() => [streak(), Object.keys(stickers()).length]), [1,1]);
});

test('旧记录只绑定一次，历史、贴纸、同阶段进度保留', async p => {
  const legacy = {'2026-02-28':[0,1,2], '2026-03-01':[0,2]};
  await p.evaluate(data => {
    localStorage.checks = JSON.stringify(data);
    localStorage.stickers = JSON.stringify({'2026-02-28':{w:'hello',c:1}});
  }, legacy);
  await p.reload();
  await changeAge(p, 64);
  assert.deepEqual(await done(p), []);
  await changeAge(p, 14);
  assert.deepEqual(await done(p), [0,2]);
  assert.deepEqual(await p.evaluate(() => checks()), legacy);
  assert.deepEqual(await p.evaluate(() => [streak(),stickers()['2026-02-28'].w]), [1,'hello']);
  await p.evaluate(() => { profile.env = '双语家庭'; render(); });
  assert.deepEqual(await done(p), []);
  await p.evaluate(() => {
    profile.env = '';
    const day = pstore.get('series-day');
    day.eps['Super Simple Songs'] = 1;
    pstore.set('series-day', day);
  });
  assert.deepEqual(await done(p), [2]);
});

test('手机任务按钮中心能点到，底部不与导航重叠', async p => {
  await enter(p);
  for (const [width, height] of [[320,568],[375,667],[393,727],[430,740],[390,844],[390,664]]) {
    await p.setViewportSize({width, height});
    const box = await p.locator('.tk-done').boundingBox();
    const bar = await p.locator('#tabbar').boundingBox();
    assert.ok(box.y + box.height < bar.y, width + ' × ' + height + ' 按钮被遮挡');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
  }
  // 直接点屏幕坐标，避免 locator.tap() 自动滚动掩盖误触问题。
  const box = await p.locator('.tk-done').boundingBox();
  await p.touchscreen.tap(box.x + box.width/2, box.y + box.height/2);
  await p.waitForSelector('[data-task-done="1"]');
  assert.deepEqual(await done(p), [0]);
});

test('6 周课程结束，打卡、时长、贴纸按真实周滚动', async p => {
  await changeAge(p,64);
  assert.equal(await p.evaluate(() => planPos().ws.length), 6);
  await p.clock.setSystemTime(new Date('2026-04-11T04:00:00Z'));
  await p.reload();
  const complete = async () => {
    await enter(p);
    for (let i=0; i<3; i++) await finish(p,i);
    await p.waitForSelector('.dn');
    assert.match(await p.innerText('.dn-row'), /再集 6 个/);
  };
  await complete();
  await p.evaluate(() => logUse(300));
  await p.clock.setSystemTime(new Date('2026-04-12T04:00:00Z'));
  await p.reload();
  assert.deepEqual(await p.evaluate(() => weekStats(planPos())), {days:0,min:0});
  await complete();
  await p.evaluate(() => logUse(60));
  await p.reload();
  assert.match(await p.innerText('.td-stk'), /1 \/ 7/);
  assert.match(await p.innerText('.td-week small'), /主题复习/);
  assert.match(await p.innerText('.td-week'), /1 \/ 7 天/);
  assert.equal(await p.evaluate(() => streak()), 2);
  await p.tap('.tab[data-ch="plan"]');
  assert.match(await p.innerText('.pt2-h'), /第 7 周 · 主题复习/);
  assert.match(await p.innerText('.pw-top'), /听了 1 分钟/);
  assert.equal(await p.locator('.pw-day.now .ok').count(), 1);
  await p.clock.setSystemTime(new Date('2026-06-09T04:00:00Z'));
  await p.reload();
  assert.equal(await p.evaluate(() => planPos().dayN), 101);
  await complete();
  assert.equal(await p.evaluate(() => weekStats(planPos()).days), 1);
});

test('耳机和循环开关在浅色、深色下均能看清', async p => {
  await enter(p);
  await p.tap('#loopBtn');
  for (const theme of ['light','dark']) {
    await p.evaluate(mode => document.documentElement.dataset.theme=mode, theme);
    for (const id of ['listenBtn','loopBtn']) {
      const btn = p.locator('#' + id);
      for (const pressed of ['true','false']) {
        assert.equal(await btn.getAttribute('aria-pressed'), pressed);
        assert.ok(await btn.getAttribute('aria-label'));
        await p.waitForTimeout(250);
        const [ink,background] = await btn.evaluate(b =>
          [getComputedStyle(b.querySelector('svg')).stroke, getComputedStyle(b).backgroundColor]);
        assert.notEqual(ink,background);
        await btn.tap();
      }
    }
  }
});

test('取消连播后不跳集，单曲循环仍受时长上限约束', async (p, frame) => {
  frame.respond = true;
  await enter(p);
  await p.evaluate(() => { player.dur = 3; });
  await confirm(p);
  await p.clock.runFor(3200);
  await p.tap('[data-cancel-next]');
  await p.clock.runFor(7000);
  assert.equal(await p.locator('.end-cover').isVisible(), true);
  assert.equal((await playback(p)).episode, 0);
  assert.equal((await playback(p)).seconds, 3);
  await p.tap('#loopBtn');
  await p.evaluate(() => { player.dur = 2; settings.limit = 15; use.sec = 894; });
  await confirm(p);
  await p.clock.runFor(7500);
  assert.equal((await playback(p)).seconds, 900);
  assert.equal(await p.locator('.lock').isVisible(), true);
});

test('隔夜未关闭的任务不能替新的一天打卡', async p => {
  await enter(p);
  await p.clock.setSystemTime(new Date('2026-03-02T04:00:00Z'));
  await finish(p, 0);
  await p.waitForSelector('.td-card');
  assert.deepEqual(await done(p), []);
  assert.equal(await p.locator('.td-task.ok').count(), 0);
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
