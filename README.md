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

在允许有声连播的浏览器里，后续集数自动出声。iPhone 上视频默认静音接播，点播放器右下角的喇叭开声音。若控制条已隐藏，先轻点画面。打开「我的 → 播放 → 无法自动出声时等我点播放」，或选择「只听声音」后，Safari 上的新一集会等待用户点播放器，等待时不计时。若已出声但网页还没开始计时，可点「已听到声音」。

安装 FFmpeg（含 libx264 和 AAC 编码器）后，可另跑 `node scripts/test-autoplay.cjs`。脚本临时生成带音轨的测试片，模拟 B 站的跨域跳转。首集确认后不再触屏，通过浏览器原生视频的 `timeupdate` 事件验证三集的播放进度及静音状态。线上 B 站资源可用性与 iPhone 真机声音仍需单独核实。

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

1. 在 `data/sources.json` 里改或加一行，例如 `"Mother Goose Club": { "bvid": "BV1T7411D79o" }`。
   - 视频属于 B站合集时，会自动导入整个合集作为选集；不想要合集加 `"useSeason": false`。
2. 运行 `node scripts/build-media.mjs`。
3. 刷新页面。

## 主题与可用性

`js/catalog.js` 按标题匹配主题。难度沿用系列级别，没有明确线索时沿用系列场景和练习目标。手编课程见 `data/plan.js`。

`node scripts/check-media.cjs` 按 BV 号核对公开分集目录，只更新 `data/unavailable.js`。超时和限流保留原状态。检查不覆盖地区限制、登录要求或实际音视频播放。

工作流合入默认分支后，GitHub Actions 每天北京时间 03:17 检查一次。仅在状态变化时提交清单，需允许工作流写入该分支。

## 部署

把整个文件夹（`scripts/` 可以不传）上传到任意静态托管即可，例如 GitHub Pages、Cloudflare Pages、Vercel。使用国内服务器需要 ICP 备案。

播放器借鉴了 [KidsTube](https://github.com/dickenson258/kidstube)（MIT）的嵌入方式。

## 家庭授权登录

Cloudflare Pages 使用 `_worker.js` 校验全站请求。管理员在仓库根目录用 Node 22.12+ 操作。登录码与原有会员兑换码互不通用。

- `node scripts/access.mjs issue preview` 生成供此项目 Pages 预览子域使用的码。
- `node scripts/access.mjs issue` 生成正式站用码。也可在正式站「我的」直接生成。
- 输出为管理编号和随机授权码。只向对应家庭私下发送授权码，妥善保管编号。明文不能从清单恢复。
- `node scripts/access.mjs revoke 管理编号` 撤销授权。每次签发、撤销后将更新的 _worker.js 提交到对应分支并部署。部署生效后已撤销的码及其旧 Cookie 均无法请求该版本。历史预览部署保留自己的旧清单，停用旧链接需要在 Pages 删除旧部署。

授权码可重复登录。浏览器 Cookie 保存 30 天，退出会清除当前浏览器的登录状态。学习记录仍在本机，授权码不提供用户数据隔离或云同步。

用 `node scripts/test-login.mjs` 检查登录和撤销，`node scripts/test-plan.cjs` 验证全年计划。本地静态服务器、GitHub Pages 和旧静态部署均不运行访问控制，不要把它们当成受保护站点。发布付费内容前应关闭公开镜像并检查仓库可见性。

正式站和验收站首页均可展开「管理员登录」。管理员进入「我的 → 生成授权码」可签发新的随机家庭码，原 P01 至 P20 仍可按编号查看。新码使用 Web Crypto 签名，只在签发时显示，需自行保存。目前没有在线发放记录和单码停用界面，命令行 revoke 只适用于清单内的旧码。P01 至 P20 在两个站点通用，随机签发的新码仅适用于签发站点。
