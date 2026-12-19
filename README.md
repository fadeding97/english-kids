# 英语启蒙地图

按月龄整理的英文儿歌、动画、绘本和亲子游戏。纯静态网站，视频由 B站官方嵌入播放器播放，本站不存储视频。

线上地址：<https://jiujiu-english.pages.dev/>（Cloudflare Pages，连接 GitHub main 分支自动部署）；备用 <https://fadeding97.github.io/english-kids/>（GitHub Pages）

## 本地预览

```bash
node scripts/serve.mjs
```

然后在浏览器打开 <http://localhost:5173>。需要 Node 18 以上，无其他依赖。

## 移动端回归测试

以下命令只用于开发测试。运行网站本身无需安装 Playwright。

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium webkit
node scripts/test-mobile.cjs
```

脚本用独立的本地存储模拟手机触控、切换月龄、跨天和结课后的打卡，拦截外部播放器请求来测试加载失败与计时逻辑。上线前还需在 iPhone Safari 验证真实有声播放、横屏和切换集数。

## 连播与手机复测

打开 [日常生活英语](http://localhost:5173/?album=BV1DZ4y1p76Q)，关闭单曲循环，开启「自动播放下一集」。播放第 1 集，听到声音后点一次「开始连播」，保持页面在前台。前两集分别约 31 秒、32 秒，每集结束后有 5 秒倒计时。第 2 集和第 3 集应自动切换。点「取消」会停在当前集，换专辑、手动选集或重试时需重新确认。

每集都向 B 站请求有声播放，关闭静音重试。Safari 可能要求每次换集后再触摸新播放器，此时先点画面或封面中央的播放键。等待期间不计时。如果已经听到声音但计时没有开始，点「已听到声音」。网页无法代替用户操作跨域播放器或保证 iPhone 全程免触摸。

B 站外嵌播放器不提供可靠的播放、暂停或结束通知。连播按片长和前台时间估算，网络检查只能判断播放器地址是否可达。缓冲、拖动进度条、暂停或 B 站返回错误画面都可能使计时偏离实际播放。中途停止请点「停止播放」。设有家长时限时，未确认的预览最多保留 30 秒，倒计时期间不扣时。

## 文件

| 文件 | 作用 |
|---|---|
| `index.html` | 页面、样式和交互 |
| `data/resources.js` | 阶段、分类和资源清单（手工维护） |
| `data/sources.json` | 每条资源选定的 B站视频（BV 号；`official: true` 表示官方账号） |
| `data/media.js` | 由脚本生成：标题、封面、时长、分P和合集选集 |
| `scripts/build-media.mjs` | 根据 `sources.json` 重新生成 `media.js` |
| `scripts/research.mjs`、`research2.mjs`、`pick.mjs`、`find-official.mjs` | 找视频时用的调研脚本 |

## 换视频或新增视频

1. 在 `data/sources.json` 里改或加一行，例如 `"Peppa Pig": { "bvid": "BV1AoJE61ESS" }`。
   - 视频属于 B站合集时，会自动导入整个合集作为选集；不想要合集加 `"useSeason": false`。
2. 运行 `node scripts/build-media.mjs`。
3. 刷新页面。

## 部署

把整个文件夹（`scripts/` 可以不传）上传到任意静态托管即可，例如 GitHub Pages、Cloudflare Pages、Vercel。使用国内服务器需要 ICP 备案。

播放器借鉴了 [KidsTube](https://github.com/dickenson258/kidstube)（MIT）的嵌入方式。
