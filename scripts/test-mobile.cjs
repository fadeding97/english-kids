// npm install --no-save --package-lock=false playwright && npx playwright install chromium webkit
// node scripts/test-mobile.cjs   (不依赖线上网站或真实 B 站视频)
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit, devices } = require('playwright');
const site = 'https://english.test/';
const root = path.resolve(__dirname, '..');
const start = new Date('2026-03-01T04:00:00Z');
const cases = [];
const test = (name, run, url = site) => cases.push({ name, run, url });
const enter = async p => {
  await p.tap('[data-task="0"]');
  await p.waitForSelector('#player iframe');
};
const confirm = p => p.tap('#watchTimer [data-confirm-play]');
const playback = p => p.evaluate(() => ({
  seconds: use.sec, episode: player.idx, locked: player.locked,
  history: useHist(), progress: progress['Mother Goose Club']
}));

// 连播测试固定使用同一套多集素材，不依赖当天主题。
const enterSeries = async p => {
  await p.evaluate(() => {
    PLAN_WEEKS.s1[0].song = [{n:'Mother Goose Club',t:'Bingo'}];
    annualPlans.clear();
    render();
  });
  await enter(p);
};

test('播放器请求失败，不扣时、不覆盖旧记录、不跳集', async p => {
  await p.evaluate(() => {
    progress['Mother Goose Club'] = {ep: 0, t: 20, at: 123};
    saveJSON('progress', progress);
  });
  const prev = await playback(p);
  await enterSeries(p);
  await p.clock.runFor(145000);
  assert.deepEqual(await playback(p), prev);
  await p.reload();
  const now = await playback(p);
  assert.deepEqual(now, prev);
  await p.evaluate(() => { settings.limit = 15; });
  await enterSeries(p);
  await p.clock.runFor(32000);
  assert.equal(await p.locator('#player iframe').count(), 0);
  assert.deepEqual(await playback(p), prev);
});

test('空白 iframe 加载和聚焦不算播放，确认后才计时，停止后不再计时', async (p, frame) => {
  frame.respond = true;
  await enterSeries(p);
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
  // WebKit 的触摸派发可能跨过下一秒，以停止按钮生效时的读数为准。
  const stopped = await playback(p);
  await p.clock.runFor(8000);
  assert.deepEqual(await playback(p), stopped);
  assert.equal(await p.locator('#player iframe').count(), 0);
});

test('开启等我点播放时连播三集都请求出声，WebKit 等待期间不扣时，末集结束', async (p, frame) => {
  frame.respond = true;
  await p.evaluate(() => {
    settings.listen = 'off';
    settingsChange({target: {dataset: {set: 'waitForSound'}, checked: true}});
  });
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.settings).waitForSound), true);
  await enterSeries(p);
  await p.evaluate(() => {
    const eps = media(ITEMS[player.item]).episodes;
    eps.length = 3;
    player.dur = eps[1].duration = eps[2].duration = 6;
  });
  assert.equal(await p.textContent('#watchTimer [data-confirm-play]'), '开始连播');
  await confirm(p);
  for (let i = 1; i <= 2; i++) {
    await p.clock.runFor(10200);
    assert.equal((await playback(p)).seconds, i * 6);
    assert.equal((await playback(p)).episode, i - 1);
    await p.clock.runFor(1000);
    await p.waitForFunction(ep => player.idx === ep, i);
    const iframe = p.locator('#player iframe');
    const mobile = p.frameLocator('#player iframe').locator('button');
    await mobile.waitFor();
    if (p.context().browser().browserType().name() === 'chromium')
      assert.equal(await mobile.evaluate(() => document.featurePolicy.allowsFeature('autoplay')), true);
    const url = new URL(await iframe.getAttribute('src'));
    assert.equal(url.searchParams.get('p'), String(i + 1));
    assert.equal(url.searchParams.get('autoplay'), 'true');
    assert.equal(url.searchParams.get('muted'), 'false');
    assert.equal(url.searchParams.get('autoplayMode'), 'unmuted');
    if (p.context().browser().browserType().name() === 'webkit') {
      await p.clock.runFor(12000);
      assert.equal(await p.evaluate(() => player.confirmed), false);
      assert.equal((await playback(p)).seconds, i * 6);
      assert.equal((await playback(p)).episode, i);
      assert.equal(await p.locator('.sound-hint').isVisible(), true);
      await mobile.tap();
    }
    await p.waitForFunction(() => player.confirmed);
    assert.equal(await p.locator('.sound-hint').count(), 0);
    assert.equal((await playback(p)).seconds, i * 6);
  }
  await p.clock.runFor(12500);
  assert.equal((await playback(p)).seconds, 18);
  assert.equal((await playback(p)).progress.ep, 2);
  assert.equal(await p.locator('.end-cover').isVisible(), true);
  assert.equal(await p.locator('.end-cover [data-next]').count(), 0);
});

test('下一集播放器无法连接时不扣时，允许手动恢复', async (p, frame) => {
  frame.respond = true;
  await p.evaluate(() => { settings.listen = 'off'; });
  await enterSeries(p);
  await p.evaluate(() => { player.dur = 8; });
  await confirm(p);
  frame.respond = false;
  await p.clock.runFor(15500);
  await p.waitForFunction(() => player.idx === 1);
  assert.equal((await playback(p)).seconds, 8);
  await p.clock.runFor(6000);
  assert.equal((await playback(p)).seconds, 8);
  assert.equal((await playback(p)).progress.ep, 0);
  frame.respond = true;
  await p.tap('#watchTimer [data-replay]');
  await confirm(p);
  await p.clock.runFor(5000);
  assert.equal((await playback(p)).progress.ep, 1);
});

test('关闭自动播放时不换集，倒计时途中也能关闭', async (p, frame) => {
  frame.respond = true;
  await enterSeries(p);
  await p.evaluate(() => { player.dur = 2; });
  await confirm(p);
  await p.clock.runFor(3100);
  assert.equal(await p.locator('.up-next').isVisible(), true);
  await p.evaluate(() => settingsChange({target: {dataset: {set: 'autoNext'}, checked: false}}));
  await p.clock.runFor(7000);
  assert.equal((await playback(p)).episode, 0);
  await p.tap('.end-cover [data-next]');
  assert.equal(await p.textContent('#watchTimer [data-confirm-play]'), '开始计时');
  await p.evaluate(() => { player.dur = 2; });
  await confirm(p);
  await p.clock.runFor(8100);
  assert.equal((await playback(p)).episode, 1);
  assert.equal((await playback(p)).seconds, 4);
});

test('低龄儿歌默认显示画面，手动只听声音不影响下次打开', async p => {
  await p.evaluate(() => localStorage.setItem('kid-months','12'));
  await p.reload();
  await enterSeries(p);
  assert.equal(await p.locator('#player .listen').count(), 0);
  await p.tap('#listenBtn');
  assert.equal(await p.locator('#player .listen').count(), 1);
  await p.evaluate(() => localStorage.setItem('settings',JSON.stringify({listen:'auto'})));
  await p.reload();
  await enterSeries(p);
  assert.equal(await p.locator('#player .listen').count(), 0);
  assert.equal(await p.evaluate(() => settings.listen), 'off');
});

test('只听声音不允许静音起播，连播仍受家长限时约束', async (p, frame) => {
  frame.respond = true;
  await p.evaluate(() => { settings.listen = 'on'; settings.limit = 15; use.sec = 892; });
  await enterSeries(p);
  await p.evaluate(() => { player.dur = 2; });
  await confirm(p);
  await p.clock.runFor(3300);
  await p.tap('.up-next [data-next]');
  await p.waitForFunction(() => player.idx === 1);
  assert.match(await p.locator('#player iframe').getAttribute('src'), /autoplayMode=unmuted/);
  if (p.context().browser().browserType().name() === 'webkit') {
    await p.clock.runFor(4000);
    assert.equal((await playback(p)).seconds, 894);
    await p.frameLocator('#player iframe').locator('button').tap({force:true});
  }
  await p.waitForFunction(() => player.confirmed);
  await p.clock.runFor(10000);
  assert.equal((await playback(p)).seconds, 900);
  assert.equal((await playback(p)).locked, true);
});

test('陌生专辑链接回到首页，不启动播放器', async p => {
  assert.equal(await p.evaluate(() => view.mode), 'home');
  assert.equal(await p.locator('#player iframe').count(), 0);
}, site + '?album=unknown');

test('专辑直达后正常片长连播，手动选集和重试不沿用确认', async (p, frame) => {
  frame.respond = true;
  assert.equal(await p.textContent('.album-info .en'), 'Daily Routine English');
  assert.equal(await p.locator('#player iframe').count(), 0);
  await p.tap('[data-play]');
  assert.match(await p.getAttribute('#player iframe', 'src'), /muted=false&autoplayMode=unmuted/);
  await confirm(p);
  for (let i = 1; i <= 2; i++) {
    const duration = await p.evaluate(() => player.dur);
    await p.clock.runFor((duration + 5) * 1000 + 100);
    await p.waitForFunction(ep => player.idx === ep, i);
    await p.waitForFunction(ep => player.idx === ep && player.confirmed, i);
    const url = new URL(await p.getAttribute('#player iframe', 'src'));
    const apple = p.context().browser().browserType().name() === 'webkit';
    assert.equal(url.searchParams.get('autoplay'), 'true');
    assert.equal(url.searchParams.get('muted'), String(apple));
    assert.equal(url.searchParams.get('autoplayMode'), apple ? 'muted' : 'unmuted');
    assert.equal(await p.locator('.sound-hint').count(), 0);
    if (apple) assert.match(await p.textContent('#elapsed'), /喇叭/);
    assert.equal(await p.getAttribute('#biliLink', 'href'), 'https://www.bilibili.com/video/BV1DZ4y1p76Q?p=' + (i + 1));
  }
  await p.tap('#watchTimer [data-replay]');
  await p.clock.runFor(3000);
  assert.equal(await p.evaluate(() => player.confirmed), false);
  await confirm(p);
  await p.tap('[data-ep="3"]');
  await p.clock.runFor(3000);
  assert.equal(await p.evaluate(() => player.confirmed), false);
  assert.equal((await playback(p)).episode, 3);
}, site + '?album=BV1DZ4y1p76Q');

test('等待连播加载时停止，迟到的网络响应不能启动新选集', async (p, frame) => {
  frame.respond = true;
  await p.evaluate(() => {
    settings.listen = 'off';
    Object.defineProperty(navigator, 'getAutoplayPolicy', {value: () => 'allowed'});
  });
  await enterSeries(p);
  await confirm(p);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await p.route('https://player.bilibili.com/**', async route => {
    if (route.request().method() === 'HEAD') await pending;
    return route.fallback();
  });
  const head = p.waitForRequest(req => req.method() === 'HEAD');
  await p.tap('#nextBtn');
  await head;
  await p.tap('#watchTimer [data-stop-play]');
  assert.equal(await p.locator('#player iframe').count(), 0);
  await p.tap('[data-ep="2"]');
  release();
  await p.clock.runFor(4000);
  assert.equal((await playback(p)).episode, 2);
  assert.equal(await p.evaluate(() => player.confirmed), false);
  assert.equal(await p.evaluate(() => player.t), 0);
});

test('家长限时到点锁定，不能继续计时', async (p, frame) => {
  frame.respond = true;
  await p.evaluate(() => { settings.limit = 15; use.sec = 895; });
  await enterSeries(p);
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
    PLAN_WEEKS.s1[0].song = [{n:'Mother Goose Club',t:'London Bridge'}];
    annualPlans.clear();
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

test('52 周课程结束，打卡、时长、贴纸按真实周滚动', async p => {
  await changeAge(p,64);
  await waitForAudio(p);
  assert.equal(await p.evaluate(() => planPos().ws.length), 52);
  await p.clock.setSystemTime(new Date('2027-02-27T04:00:00Z'));
  await p.reload();
  const complete = async () => {
    await enter(p);
    for (let i=0; i<3; i++) await finish(p,i);
    await p.waitForSelector('.dn');
    assert.match(await p.innerText('.dn-row'), /再集 6 个/);
  };
  await complete();
  await p.evaluate(() => logUse(300));
  await p.clock.setSystemTime(new Date('2027-02-28T04:00:00Z'));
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
  assert.match(await p.innerText('.pt2-h'), /第 53 周 · 主题复习/);
  assert.match(await p.innerText('.pw-top'), /听了 1 分钟/);
  assert.equal(await p.locator('.pw-day.now .ok').count(), 1);
  await p.clock.setSystemTime(new Date('2027-03-07T04:00:00Z'));
  await p.reload();
  assert.equal(await p.evaluate(() => planPos().dayN), 372);
  await complete();
  assert.equal(await p.evaluate(() => weekStats(planPos()).days), 1);
});

test('耳机和循环开关在浅色、深色下均能看清', async p => {
  await enter(p);
  assert.equal(await p.getAttribute("#listenBtn","aria-pressed"),"false");
  await p.tap("#listenBtn");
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
  await enterSeries(p);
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

test('13 月龄八周的绘本和互动分集来自对应周计划', async p => {
  const misses = await p.evaluate(() => {
    const misses = [];
    for (let day = 0; day < 56; day++) {
      pstore.set('plan-start', {s1: addDays(midnight(), -day)});
      const {week, tasks: [, book, play]} = todayTasks();
      const title = media(play.it).episodes[play.ep].title;
      if (!week.book.includes(book.it.n) || !week.play.some(x =>
        x === play.it.n || (x.n === play.it.n && title.includes(x.t)))) misses.push(day + 1);
    }
    return misses;
  });
  assert.deepEqual(misses, []);
});

test('13 月龄老人模式从儿歌切到本周绘本和亲子示范', async p => {
  await p.evaluate(() => { settings.elder = true; render(); });
  await enter(p);
  await finish(p, 0);
  for (const [k, title] of [[1, 'Where’s Spot?'], [2, 'English Fingerplays']]) {
    await p.waitForSelector('#player iframe');
    assert.equal(await p.evaluate(() => ITEMS[player.item].n), title);
    await finish(p, k);
  }
  await p.waitForSelector('.dn');
});

test('跨 60 月龄即时换任务，每天稳定、隔天轮换、每周换词', async p => {
  await changeAge(p, 59);
  assert.match(await p.innerText('.td-tasks'), /单词游戏/);
  await changeAge(p, 60);
  assert.match(await p.innerText('.td-tasks'), /复述表达/);
  const snapshot = () => p.evaluate(() => todayTasks().tasks.map(t => t.key));
  const first = await snapshot();
  assert.deepEqual(await snapshot(), first);
  await p.clock.setSystemTime(new Date('2026-03-02T04:00:00Z'));
  const second = await snapshot();
  assert.ok(second.every((key,i) => key !== first[i]));
  await p.clock.setSystemTime(new Date('2026-03-08T04:00:00Z'));
  assert.equal(await p.evaluate(() => gameWords().words[0]), 'head');
});

test('听音辨物答完再打卡，刷新后保留', async p => {
  await changeAge(p, 20);
  await p.tap('[data-task="2"]');
  assert.deepEqual(await done(p), []);
  await p.tap('[data-gback]');
  assert.deepEqual(await done(p), []);
  await p.tap('[data-task="2"]');
  const count = await p.evaluate(() => G.order.length);
  for (let i = 0; i < count; i++) {
    const word = await p.evaluate(() => G.order[G.round]);
    if (!i) await p.tap('[data-pick]:not([data-pick="' + word + '"])');
    await p.tap('[data-pick="' + word + '"]');
    assert.deepEqual(await done(p), []);
    await p.tap('[data-gnext]');
  }
  assert.deepEqual(await done(p), [2]);
  await p.reload();
  assert.deepEqual(await done(p), [2]);
  const report = await p.evaluate(() => growthReport(pstore.get('practice-log'),7));
  assert.match(report, /首次答对 5 \/ 6/);
  assert.match(report, /可以再练 dog/);
});

test('点读故事、亲子问答和成长报告', async p => {
  await changeAge(p, 6);
  await p.tap('[data-task="1"]');
  await p.waitForSelector('[data-story]');
  assert.equal(await p.locator('[data-story]').count(), 3);
  await finish(p, 1);
  assert.deepEqual(await done(p), [1]);
  await changeAge(p, 64);
  await p.tap('[data-task="2"]');
  await p.waitForSelector('[data-say]');
  assert.equal(await p.locator('[data-say]').count(), 3);
  await finish(p, 2);
  await p.evaluate(() => go({mode:'plan'}));
  await p.tap('details.pw summary');
  assert.match(await p.innerText('details.pw'), /近 30 天 · 完成 2 项/);
});

test('已下架的系列跳转官方页面，各月龄有三种不同的有效任务', async p => {
  const result = await p.evaluate(() => {
    const links = Object.keys(officialPages).map(n => {
      view = {mode:'detail', value:ITEMS.find(x => x.n === n).id};
      render();
      return [document.querySelector('.album-actions a')?.hostname, !!document.querySelector('[data-play]')];
    });
    view = {mode:'home'};
    const tasks = [6,13,20,30,42,50,64].map(m => {
      setMonths(m);
      return todayTasks().tasks.map(t => t.it ? media(t.it)?.episodes[t.ep] && t.t : t.t).join('/');
    });
    return {links, tasks};
  });
  assert.deepEqual(result.tasks, ['song/book/play','song/book/play','song/book/game','song/video/game','video/book/play','video/book/game','video/book/play']);
  assert.deepEqual(result.links, ['supersimple.com','www.netflix.com','www.netflix.com','laurieberkner.com','www.blippi.com'].map(host => [host,false]));
});

test('隔夜唤醒刷新首页，轮换复习，不自动打开昨天的卡片', async p => {
  const title = () => p.innerText('[data-task="0"] b');
  const before = await title();
  await p.clock.setSystemTime(new Date('2026-03-02T04:00:00Z'));
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.notEqual(await title(), before);
  await enter(p);
  assert.equal(await p.evaluate(() => player.idx === todayTasks().tasks[0].ep), true);
  const themes = await p.evaluate(() => Array.from({length:52}, (_, i) => {
    pstore.set('plan-start', {s1:addDays(midnight(), -7*i)});
    return todayTasks().week.theme;
  }));
  assert.ok(themes.every((v,i) => !i || themes[i-1] !== v));
});

test('首页和播放页精简操作，直接完成不虚增播放时长', async p => {
  await enter(p);
  await finish(p,0);
  await p.waitForSelector('[data-task-done="1"]');
  assert.equal(await p.locator('.offline,[data-dismiss],[data-swap],[data-offline]').count(),0);
  for (const theme of ['light','dark']) {
    await p.evaluate(t => document.documentElement.dataset.theme=t,theme);
    assert.equal(await p.locator('.tk-tip').evaluate(el => getComputedStyle(el).backgroundColor),
      await p.locator('#main').evaluate(el => getComputedStyle(el).backgroundColor));
    assert.equal(await p.locator('.tk').evaluate(el=>getComputedStyle(el).backgroundColor),
      theme==='light' ? 'rgb(255, 255, 255)' : 'rgb(44, 42, 39)');
  }
  await finish(p,1);
  await finish(p,2);
  await p.waitForSelector('.dn');
  await p.reload();
  assert.deepEqual(await done(p),[0,1,2]);
  assert.deepEqual(await p.evaluate(()=>useHist()),{});
  assert.equal(await p.locator('[data-undo],[data-swap]').count(),0);
});

test('小屏任务卡与全站标题字体一致', async p=>{
  assert.ok(await p.evaluate(()=>{
    const font = sel => getComputedStyle(document.querySelector(sel)).font;
    return font('.td-title') === font('.td-sechead .sec-h') &&
      getComputedStyle(document.querySelector('.td-txt b')).fontFamily === getComputedStyle(document.body).fontFamily;
  }));
  for(const width of [320,375,390,430]){
    await p.setViewportSize({width,height:width===320?568:844});
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.td-task')].every(b=>b.offsetHeight>=44 && b.offsetWidth>=44) && [...document.querySelectorAll('.td-txt b')].every(b=>b.scrollWidth<=b.clientWidth) && document.documentElement.scrollWidth===innerWidth));
    if(width===390 && process.env.SHOT) await p.screenshot({path:'../scratch/home.png',scale:'css'});
  }
});

test('主题选集、学习标签与已下架整套替代', async p => {
  const result = await p.evaluate(() => {
    const {tasks:[a,b,c],word} = todayTasks();
    for (const e of media(b.it).episodes) missing.add(e.bvid + ':' + e.page);
    pools.clear();
    const after = todayTasks().tasks;
    return [after[0].key===a.key,after[1].it.n!==b.it.n,after[1].t,after[2].key===c.key,
      [a,b,c].every(x=>x.tip.includes(word)),ITEMS.every(i=>i.tags.goal && i.tags.scene && i.search.includes(i.lv.toLowerCase()))];
  });
  assert.deepEqual(result,[true,true,'book',true,true,true]);
  await enter(p);
  assert.match(await p.innerText('#lessonTags'),/问候/);
});

test('跳过已下架分集，保留原始集号', async p => {
  await p.evaluate(()=>{
    const e = MEDIA_['Mother Goose Club'].episodes[1];
    missing.add(e.bvid+':'+e.page);
  });
  await enterSeries(p);
  assert.ok(await p.isDisabled('[data-ep="1"]'));
  await p.tap('#nextBtn');
  await p.waitForFunction(()=>player.idx===2);
  assert.match(await p.innerText('#nowTitle'),/第 3 集/);
});

test('兴趣保存后乐园优先打开绘本，搜索支持多个关键词', async p => {
  await p.tap('.tab[data-ch="me"]');
  await p.tap('.me-profile');
  await p.tap('[data-me-edit="likes"]');
  await p.tap('[data-opt="绘本"]');
  await p.tap('[data-opt="汽车"]');
  await p.tap('[data-me-save]');
  await p.tap('.tab[data-ch="res"]');
  assert.equal(await p.evaluate(()=>view.value),'book');
  assert.deepEqual(await p.evaluate(()=>profile.likes),['绘本','汽车']);
  assert.equal(await p.evaluate(()=>searchItems('spot where')[0].n),'Where’s Spot?');
  await p.reload();
  assert.deepEqual(await p.evaluate(()=>profile.likes),['绘本','汽车']);
});

test('周计划试听不改进度，易错词复习不重复打卡', async p => {
  await p.evaluate(() => {
    pstore.set('practice-log',{[todayIso()]:[{mode:'game',words:['cat','dog'],misses:['dog']}]});
    go({mode:'plan'});
  });
  await p.tap('[data-week="2"]');
  assert.match(await p.innerText('.sheet'),/第 2 周/);
  await p.locator('.word-actions button').first().tap();
  await p.tap('[data-week-close]');
  await p.tap('details.pw summary');
  await p.locator('[data-review]').first().tap();
  assert.equal(await p.locator('[data-say]').count(),1);
  await p.tap('[data-game="find"]');
  assert.equal(await p.locator('[data-pick]').count(),3);
  await p.tap('[data-pick="dog"]');
  await p.tap('[data-gnext]');
  await p.waitForSelector('details.pw[open]');
  assert.deepEqual(await done(p),[]);
  assert.equal(await p.evaluate(()=>planPos().weekN),1);
});

test('外部播放等待后可练图卡，完成不增加视频时长', async p => {
  await enter(p);
  assert.equal(await p.isVisible('[data-practice]'),false);
  await p.clock.runFor(11500);
  await p.tap('[data-practice]');
  assert.equal(await p.locator('#player iframe').count(),0);
  await p.locator('[data-say]').first().tap();
  await finish(p,0);
  assert.deepEqual(await done(p),[0]);
  assert.deepEqual(await p.evaluate(()=>[use.sec,pstore.get('practice-log')[todayIso()][0].mode]),[0,'cards']);
});

test('小屏点读、连续听词与切页停止', async p => {
  await p.setViewportSize({width:320,height:640});
  await p.tap('.td-phrase');
  await p.tap('.tab[data-ch="plan"]');
  await p.tap('[data-go-game="listen"]');
  await p.tap('[data-read-all]');
  assert.equal(await p.locator('.gm-card[aria-current]').count(),1);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),320);
  await p.tap('[data-gback]');
  assert.equal(await p.evaluate(()=>!voiceQueue.length && !curSrc && VOICE.paused),true);
  assert.deepEqual(await done(p),[]);
});

test('个人中心入口独立，周报按真实完成数统计，观看偏好可保存', async p=>{
  await p.evaluate(()=>pstore.set('checks',{[todayIso()]:[0,1],[dkey(addDays(midnight(),-6))]:[0],[dkey(addDays(midnight(),-7))]:[0,1,2]}));
  await p.tap('.tab[data-ch="me"]');
  await p.waitForSelector('.me-stats');
  const done=async()=>{await p.tap('[data-dismiss]');await p.waitForSelector('.sheet-wrap',{state:'detached'});};
  for(const attr of ['profile','stickers','preferences','report'])
    assert.equal(await p.locator('.me [data-'+attr+']').count(),1);
  await p.tap('[data-report]');
  assert.match(await p.innerText('.me-report'),/陪伴 2 天，完成 3 项任务/);
  assert.equal(await p.locator('.me-bars i').count(),7);
  await done();
  await p.tap('[data-preferences]');
  await p.tap('[data-help]');
  assert.match(await p.innerText('.sheet'),/添加到手机桌面/);
  await done();
  await p.tap('[data-open-settings="time"]');
  assert.equal(await p.locator('[data-clear-progress],[data-set-pin]').count(),0);
  await p.tap('[data-limit="30"]');
  await done();
  assert.match(await p.innerText('#me-limit'),/30/);
  await p.tap('[data-open-settings="play"]');
  await p.waitForSelector('[data-set="autoNext"]');
  await done();
  for(const mode of ['elder','kid']) {
    if(mode==='kid') await p.tap('[data-preferences]');
    await p.tap('[data-mode-info="'+mode+'"]');
    await p.tap('[data-enter-mode]');
    await p.tap('[data-'+mode+'-exit]');
    await p.waitForFunction(k=>!settings[k],mode);
  }
});

test('开启儿童模式时设密码，取消退出仍受保护',async p=>{
  await p.tap('.tab[data-ch="me"]');
  await p.tap('[data-preferences]');
  await p.tap('[data-mode-info="kid"]');
  await p.check('[data-mode-pin]');
  await p.tap('[data-enter-mode]');
  const pin=async title=>{
    await p.waitForSelector('.sheet-wrap:not(.closing) .pin h3:has-text("'+title+'")');
    await p.keyboard.type('2468');
  };
  await pin('设置家长密码');
  await pin('再输入一次');
  await p.tap('[data-kid-exit]');
  await p.tap('.sheet-wrap:not(.closing) [data-k="cancel"]');
  assert.ok(await p.evaluate(()=>settings.kid));
  await p.tap('[data-kid-exit]');
  await pin('输入家长密码');
  await p.waitForFunction(()=>!settings.kid);
});

test('模式共享当日加时，重计保留累计记录，次日清零',async p=>{
  await p.evaluate(()=>{use.sec=600; settings.limit=15;});
  await p.tap('.tab[data-ch="me"]');
  await p.tap('[data-preferences]');
  await p.tap('[data-open-settings="time"]');
  assert.match(await p.innerText('[data-quota-left]'),/5 分钟/);
  await p.tap('[data-add-time]');
  assert.match(await p.innerText('[data-quota-left]'),/20 分钟/);
  assert.match(await p.evaluate(()=>elderView()),/还剩 20 分钟/);
  assert.match(await p.evaluate(()=>kidHomeView()),/还剩 20 分钟/);
  p.once('dialog',d=>d.dismiss());
  await p.tap('[data-reset-today]');
  assert.equal(await p.evaluate(()=>remaining()),1200);
  p.once('dialog',d=>d.accept());
  await p.tap('[data-reset-today]');
  assert.deepEqual(await p.evaluate(()=>[remaining(),watchedToday()]),[900,600]);
  await p.evaluate(()=>{use.sec+=10;});
  assert.equal(await p.evaluate(()=>watchedToday()),610);
  assert.deepEqual(await p.evaluate(()=>{use.day='yesterday'; rollDay(); return [remaining(),watchedToday()];}),[900,0]);
});

test('家长密码保护与取消清空观看记录', async p=>{
  await p.evaluate(async()=>{
    settings.pin=await sha('1234');
    progress['Mother Goose Club']={ep:0,t:10,at:Date.now()};
  });
  await p.tap('.tab[data-ch="me"]');
  await p.tap('[data-preferences]');
  await p.tap('[data-controls]');
  await p.tap('[data-k="cancel"]');
  await p.waitForSelector('.sheet-wrap',{state:'detached'});
  assert.ok(await p.evaluate(()=>settings.pin));
  await p.tap('[data-open-settings="time"]');
  await p.waitForSelector('.pin-pad');
  await p.keyboard.type('1234');
  await p.waitForSelector('[data-limit]');
  await p.tap('[data-dismiss]');
  await p.waitForSelector('.sheet-wrap',{state:'detached'});
  await p.tap('[data-me-return]');
  await p.tap('[data-me-hist]');
  p.once('dialog',d=>d.dismiss());
  await p.tap('[data-clear-hist]');
  assert.ok(await p.evaluate(()=>progress['Mother Goose Club']));
});

test('成长足迹与个人中心入口', async p=>{
  await p.tap('.tab[data-ch="me"]');
  await p.waitForSelector('.me-stats');
  assert.equal(await p.locator('[data-issue]').count(),0);
  assert.equal(await p.locator('.shortcuts button').count(),3);
  await p.tap('[data-preferences]');
  for(const width of [320,390,768]) {
    await p.setViewportSize({width,height:844});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await p.tap('[data-leave="logout"]');
  await p.waitForSelector('form[action="/logout?next=logout"]');
  await p.tap('[data-dismiss]');
  await p.waitForSelector('.sheet-wrap',{state:'detached'});
  await p.tap('[data-me-return]');
  await p.tap('.me-profile');
  await p.tap('[data-me-edit="name"]');
  await p.fill('#meName','小米');
  await p.tap('[data-me-save]');
  await p.waitForSelector('.sheet-wrap',{state:'detached'});
  assert.match(await p.innerText('.me-txt'),/小米/);
  await p.evaluate(()=>{isOwner=true; render()});
  await p.waitForSelector('[data-issue="new"]');
  for(const width of [320,390,768]) {
    await p.setViewportSize({width,height:844});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
});

test('月龄滚轮保存后资料卡与宝宝信息同步', async p => {
  await p.tap('.tab[data-ch="me"]');
  for (const m of [2,3,4,5,6,7]) {
    await p.tap('.me-profile');
    await p.tap('.sheet [data-age-pick]');
    await p.tap('#wM [data-i="'+m+'"]');
    await p.tap('[data-age-done]');
    await p.waitForFunction(m=>localStorage.getItem('kid-months')===String(12+m),m);
    await p.waitForSelector('.sheet-wrap',{state:'detached'});
    const expected = '1 岁 '+m+' 个月';
    assert.equal(await p.evaluate(()=>months),12+m);
    assert.ok((await p.innerText('.me-txt')).includes(expected));
  }
  await p.reload();
  await p.tap('.tab[data-ch="me"]');
  assert.match(await p.innerText('.me-txt'),/1 岁 7 个月/);
});

async function suite(name, engine) {
  const browser = await engine.launch({ executablePath: process.env[name.toUpperCase() + '_PATH'] });
  try {
    for (const {name: label, run, url} of cases) {
      if (process.env.TEST_FILTER && !new RegExp(process.env.TEST_FILTER).test(label)) continue;
      const p = await browser.newPage({...devices['iPhone 14'], locale:'zh-CN', timezoneId:'Asia/Shanghai', reducedMotion:'reduce'});
      const errors = [], frame = {respond: false};
      p.setDefaultTimeout(18000);
      p.on('pageerror', e => errors.push(e.message));
      await p.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === 'https://player.bilibili.com' && frame.respond)
          return route.fulfill({contentType:'text/html', body:'<script>location.replace("https://www.bilibili.com/blackboard/webplayer/mbplayer.html" + location.search)</script>'});
        if (url.origin === 'https://www.bilibili.com' && frame.respond)
          return route.fulfill({contentType:'text/html', body:'<!doctype html><style>body{margin:0}button{width:100vw;height:100vh}</style><button>播放</button>'});
        if (url.origin + '/' !== site) return route.abort();
        if (url.pathname === '/session') return route.fulfill({status:204,headers:{'X-Role':'family'}});
        const file = url.pathname === '/' ? '/index.html' : url.pathname;
        return route.fulfill({path: path.join(root, file)});
      });
      try {
        await p.clock.install({time: start});
        await p.goto(url);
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
