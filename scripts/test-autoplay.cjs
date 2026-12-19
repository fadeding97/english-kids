// 运行 node scripts/test-autoplay.cjs 需要 Playwright 和带 libx264、AAC 的 FFmpeg。
// 自制带音轨的短片。测试只模拟跨域跳转、参数解析和点击播放，不替浏览器处理播放失败。
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, unlinkSync, rmdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { chromium, webkit, devices } = require('playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://english.test';
const mobile = 'https://www.bilibili.com/blackboard/webplayer/mbplayer.html';

function sampleVideo() {
  const dir = mkdtempSync(path.join(tmpdir(), 'jiujiu-test-'));
  const file = path.join(dir, 'sample.mp4');
  try {
    execFileSync('ffmpeg', ['-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=teal:s=320x180:r=24:d=3',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', 'faststart', file]);
    return readFileSync(file, 'base64');
  } finally {
    try { unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    rmdirSync(dir);
  }
}
const sample = sampleVideo();
const playerHtml = `<!doctype html><style>body{margin:0}video{width:100vw;height:100vh}</style>
<video playsinline preload="auto" src="data:video/mp4;base64,${sample}"></video>
<script>
const params = new URLSearchParams(location.search), v = document.querySelector('video');
const ep = Number(params.get('p'));
v.muted = params.get('autoplayMode') === 'muted' || params.get('muted') === 'true';
v.onclick = () => v.play();
let first;
v.ontimeupdate = () => {
  if (v.paused || v.ended || v.currentTime <= 0) return;
  if (first == null) first = v.currentTime;
  if (v.currentTime - first > 0.35) {
    console.log('sample:' + JSON.stringify({ ep, first, time:v.currentTime, muted:v.muted, volume:v.volume }));
    v.ontimeupdate = null;
  }
};
if (params.get('autoplay') === 'true') v.play().catch(e => console.log('blocked', ep, e.name));
</script>`;

async function check(engine) {
  const name = engine.name();
  const browser = await engine.launch({ executablePath: process.env[name.toUpperCase() + '_PATH'] });
  try {
    const page = await browser.newPage({ ...devices['iPhone 14'], reducedMotion:'reduce' });
    const samples = [];
    page.on('console', msg => {
      if (msg.text().startsWith('sample:')) samples.push(JSON.parse(msg.text().slice(7)));
    });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin)
        return route.fulfill({path: path.join(root, url.pathname === '/' ? 'index.html' : url.pathname)});
      if (url.origin === 'https://player.bilibili.com')
        return route.fulfill({contentType:'text/html', body:`<script>location.replace("${mobile}" + location.search)</script>`});
      if (url.href.startsWith(mobile + '?'))
        return route.fulfill({contentType:'text/html', body:playerHtml});
      return route.abort();
    });
    await page.goto(origin + '/?album=BV1DZ4y1p76Q');
    await page.evaluate(() => media(ITEMS[view.value]).episodes.forEach(ep => ep.duration = 3));
    await page.tap('[data-play]');
    await page.frameLocator('#player iframe').locator('video').tap();
    await page.tap('#watchTimer [data-confirm-play]');
    // 首集确认之后不触摸页面，也不进入后两集的 iframe。只观察视频自行发出的时间事件。
    const until = Date.now() + 30000;
    while (samples.length < 3 && Date.now() < until) await page.waitForTimeout(200);
    console.log(name, samples);
    assert.deepEqual(samples.map(s => s.ep), [1, 2, 3]);
    for (const s of samples) {
      assert.ok(s.time > s.first && s.volume > 0);
      assert.equal(s.muted, name === 'webkit' && s.ep > 1);
    }
  } finally { await browser.close(); }
}
(async () => { await check(webkit); await check(chromium); })()
  .catch(error => { console.error(error); process.exitCode = 1; });
