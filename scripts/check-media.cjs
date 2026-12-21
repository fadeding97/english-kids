// node scripts/check-media.cjs  每个 BV 查一次。限流、超时及未知状态保留上次结果。
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
global.window = global;
require('../data/media.js');
require('../data/unavailable.js');
const file = require.resolve('../data/unavailable.js');
const bad = new Set(window.UNAVAILABLE);
const videos = new Map();
for (const {episodes} of Object.values(MEDIA)) for (const {bvid,page=1} of episodes) {
  if (!videos.has(bvid)) videos.set(bvid,new Set());
  videos.get(bvid).add(page);
}
(async () => {
  let unknown = 0;
  for (const [id,pages] of videos) {
    await new Promise(r=>setTimeout(r,550));
    try {
      const {code,data} = JSON.parse(execFileSync('curl',['-fsSL','--max-time','12',
        'https://api.bilibili.com/x/web-interface/view?bvid='+id],{maxBuffer:5000000}));
      const removed = code === -404 || code === 62002;
      if (!removed && (code !== 0 || data?.bvid !== id || !data.pages?.length)) throw Error('code '+code);
      for (const p of pages) {
        const key = id+':'+p;
        if (removed || !data.pages.some(x=>x.page===p)) bad.add(key);
        else bad.delete(key);
      }
    } catch(e) { unknown++; console.warn(id, e.message.slice(0,60)); }
  }
  console.log({videos:videos.size,unknown,unavailable:bad.size});
  if (unknown === videos.size) process.exit(1);
  fs.writeFileSync(file,'window.UNAVAILABLE = '+JSON.stringify([...bad].sort())+';\n');
})();
