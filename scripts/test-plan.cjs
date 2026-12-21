// node scripts/test-plan.cjs — 全月龄、两种语言环境、52 周
const fs = require('node:fs'), assert = require('node:assert/strict');
global.window = global;
require('../data/media.js');
const app = ['data/resources.js','data/unavailable.js','js/catalog.js','data/plan.js','js/plan-app.js']
  .map(f => fs.readFileSync(f,'utf8')).join('\n');
const storage = new Map();
const localStorage = {getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v)};
eval(app.split('function refreshDay()')[0] + app.slice(app.indexOf('function growthReport'),app.indexOf('function planView2')) + `
const stageById = id => STAGES.find(s => s.id === id);
const stageFor = m => (STAGES.find(s => m >= s.from && m < s.to) || STAGES.at(-1)).id;
const media = i => MEDIA[i.n], profile = {};
let months, stage, plans = 0, themed = 0, total = 0, minimum = 364;
for (profile.env of ['', '双语家庭']) for (months=0; months<=84; months++) {
  stage = stageFor(months);
  const ws = weeksFor(planStage());
  let hits = 0;
  for (let day=0; day<364; day++) {
    planPos = () => ({ws,w:Math.floor(day/7),d:day%7,dayN:day+1});
    const {tasks,week,word} = todayTasks();
    assert.equal(new Set(tasks.map(x=>x.t)).size,3);
    assert.equal(new Set(tasks.map(x=>x.name)).size,3);
    if (tasks.filter(x=>x.reason === week.theme).length >= 2) hits++;
    for (const x of tasks) if (x.it) {
      const e = media(x.it).episodes[x.ep];
      const [lo,hi] = x.it.age.match(/[0-9.]+/g).map(Number);
      const age = x.it.age.includes('个月') ? months : months/12;
      assert.ok(x.it.s.includes(stage) && age >= lo && age < hi && !x.it.warn);
      assert.ok(usable(e) && e.duration > 0 && e.duration <= x.min*60);
      assert.ok(x.tip.includes(word));
      if (x.reason === week.theme) {
        assert.ok(e.tags.topics.includes(aliases[week.theme] || week.theme) ||
          week[x.t]?.some(v=>v.n === x.it.n && e.title.includes(v.t)));
        themed++;
      }
      total++;
    }
    plans++;
  }
  minimum = Math.min(minimum,hits);
  assert.ok(hits >= 364*.9, [profile.env,months,hits].join('/'));
}
console.log({plans,minimum,themed,total});
// 四周家庭记录，每天一轮游戏，每轮错一个词。
months = 20;
stage = 's2';
profile.env = '';
const esc = String, G = {};
let time = midnight();
const Clock = Date;
global.Date = class extends Clock { constructor(...args) { super(...(args.length ? args : [time])); } };
for (let day=0;day<28;day++) {
  if (day) time = addDays(time,1);
  planPos = () => ({ws:weeksFor(stage),w:Math.floor(day/7),d:day%7,dayN:day+1});
  const T = todayTasks();
  if (day===1) assert.equal(T.word,'duck');
  G.order = T.week.words;
  G.misses = [G.order[2]];
  for (const x of T.tasks) recordTask(x.k,T,x.t === 'game' ? 'game' : x.it ? 'media' : 'cards');
  assert.equal(doneToday().length,3);
}
const history = pstore.get('practice-log');
assert.match(growthReport(history,7), /完成 21 项/);
assert.match(growthReport(history,30), /完成 84 项/);
assert.match(growthReport(history,30), /练习词汇 24 个/);
assert.match(growthReport(history,30), new RegExp('首次答对 140 / 168'));
assert.equal(Object.keys(stickers()).length,28);
console.log('28 days passed');`);
