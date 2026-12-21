/* 改版第二、三批：今天（每天 3 件事 + 打卡）、做任务、打卡完成与分享卡、计划（新版）、打印资料、成长会员（兑换码）、老人模式。
   这个文件在主脚本之前加载，只定义函数；用到的主脚本变量（ITEMS、stage、months、settings…）都在调用时才读取。 */

/* ---------- 本地存储 ---------- */
const pstore = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const DAY = 864e5;
const midnight = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
// 用本地日历翻天，避免夏令时切换时重复或跳过一天。
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return midnight(d); };
const dkey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const todayIso = () => dkey(midnight());
const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

/* ---------- 会员（兑换码） ----------
   兑换码格式：QMY-XXXX-CCCC（年卡）/ QMM-XXXX-CCCC（月卡）。CCCC 是校验位，用 scripts/make-codes.mjs 生成。
   校验在网页里完成，懂技术的人能破解；起步阶段只用来验证有没有人愿意买。 */
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function codeCheck(s) {
  let h = 2166136261;
  for (const c of 'qmkids-2026|' + s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  let out = '';
  for (let i = 0; i < 4; i++) { out += CODE_ABC[h % CODE_ABC.length]; h = (Math.floor(h / CODE_ABC.length) ^ (h << 5)) >>> 0; }
  return out;
}
function parseCode(raw) {
  const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = c.match(/^QM([YM])([A-Z0-9]{4})([A-Z0-9]{4})$/);
  if (!m) return null;
  return codeCheck(m[1] + m[2]) === m[3] ? { type: m[1], code: `QM${m[1]}-${m[2]}-${m[3]}` } : null;
}
const vipInfo = () => pstore.get('vip', { until: '' });
const isVip = () => { if (!MEMBERSHIP) return true; const v = vipInfo(); return !!v.until && v.until >= todayIso(); };
function redeem(raw) {
  const r = parseCode(raw);
  if (!r) return '兑换码不正确，请检查后再试';
  const v = vipInfo();
  const base = isVip() ? new Date(v.until + 'T00:00:00').getTime() : midnight();
  const until = dkey(base + (r.type === 'Y' ? 365 : 31) * DAY);
  pstore.set('vip', { until, code: r.code });
  return '';
}

/* ---------- 每周计划 ---------- */
// 13 个主题按四轮练习。保留原来手编的八周，把其余五周补齐。
const practiceWeeks = [
  ['小动物', 'dog cat duck cow pig sheep', 'What does the dog say?', '模仿小动物的声音'],
  ['身体部位', 'head nose eyes mouth toes hands', 'Touch your nose.', '跟着动作指一指'],
  ['吃饭啦', 'eat milk water apple banana all_done', 'Would you like some milk?', '吃饭时给孩子选择'],
  ['找颜色', 'red blue yellow green ball color', 'Find something red.', '找找家里同色的物品'],
  ['出门去', 'car bus go stop tree sun', 'Here comes the bus!', '散步时指认交通工具'],
  ['睡前时光', 'bath bubbles bed night_night good_night baby', 'Time for bed.', '睡前重复一句晚安'],
  ['数一数', 'one two three more shoes', 'One, two, three!', '摆好玩具一起数'],
  ['你好和再见', 'hello bye-bye mommy daddy baby', 'Hello, baby!', '见面时挥挥手'],
  ['农场的一天', 'cow pig sheep duck bird', 'Where is the sheep?', '在书里找农场动物'],
  ['水果野餐', 'apple banana water eat more', 'An apple, please.', '假装准备野餐'],
  ['小球动起来', 'ball hands go stop more', 'Roll the ball to me.', '面对面滚动小球'],
  ['窗外的世界', 'sun tree bird car blue', 'Look at the bird!', '看看窗外有什么'],
  ['家人捉迷藏', 'mommy daddy baby eyes hello', 'Where is Daddy?', '遮住脸再出现'],
];
const annualPlans = new Map();
function weeksFor(st) {
  if (annualPlans.has(st)) return annualPlans.get(st);
  const base = PLAN_WEEKS[st] || [], s = stageById(st);
  const topics = base.concat(practiceWeeks.slice(base.length).map(([theme, list, line, scene], i) => {
    const words = list.split(' ').map(w => w.replace('_',' '));
    const phrases = Array.from({length:7}, (_,d) => d % 2
      ? [s.phrases[(i*7+d) % s.phrases.length], '生活中试着说']
      : [d ? words[d % words.length] + '!' : line, scene]);
    return {theme, words, phrases, focus:scene, generic:true};
  }));
  const goals = ['听一听，先熟悉声音', '找一找，用动作回应', '一起模仿，轮流回应', '回到生活场景再练一次'];
  const weeks = goals.flatMap((goal, round) => topics.map(w => ({
    ...w, round, en: w.en || goal, focus: goal + '。' + w.focus,
  })));
  annualPlans.set(st, weeks);
  return weeks;
}
/* 家里经常说英语或双语家庭：计划提前用下一个阶段的内容 */
const advanced = () => ['经常说', '双语家庭'].includes(profile.env);
function planStage() { const i = STAGES.findIndex(x => x.id === stage); return advanced() && STAGES[i + 1] ? STAGES[i + 1].id : stage; }


// 计划从哪天开始：第一次打开（或换了月龄阶段）的那天
function planStart() {
  const ps = pstore.get('plan-start', {});
  const st = planStage();
  if (!ps[st]) { ps[st] = midnight(); pstore.set('plan-start', ps); }
  return ps[st];
}
function planPos() {
  const ws = weeksFor(planStage()), start = planStart();
  const today = midnight(), diff = Math.max(0, Math.round((today - start) / DAY));
  // 学完最后一个主题后继续复习，打卡周期和周数仍按实际日期推进。
  const weekN = Math.floor(diff / 7) + 1, d = diff % 7;
  const w = (weekN - 1) % ws.length;
  return { ws, w, weekN, d, dayN: diff + 1, weekStart: addDays(today, -d) };
}
const weekLocked = w => w >= PLAN_FREE_WEEKS && !isVip();

// 集名清理：去掉前面的编号（012. / 0A 1. / 第1季•第12集）和后面的说明（_ Nursery Rhymes、| …）
const cleanEp = t => {
  const s = String(t).replace(/_/g, ' ').split(/\s{2,}/)[0].replace(/^第\d+季/, '').replace(/^.*?S\d+\s*E\d+[.\s]*/i, '').replace(/^第\d+[话集]\s*/, '').replace(/\s+\d+$/, '').replace(/^\d+(\s+|-)(?=[A-Za-z])/, '').replace(/Knees - Toes/i, 'Knees & Toes').replace(/^第\d+季•第\d+集/, '').replace(/^\s*(\d+[A-Z]?\s+)?\d+[.、]\s*/, '').replace(/^.*?Unit\d+\s*/, '').replace(/^\d+-\d+\s+/, '');
  const segs = s.split(/\s+[_|]\s+|\s+-\s+|\s+_\s*$/).map(x => x.split('(')[0].replace(/[-–\s,_]+$/, '').trim()).filter(Boolean);
  const brand = /^(little baby bum|the wiggles( nursery rhymes)?|mother goose club|super simple songs|english rhymes|nursery rhymes)$/i;
  return segs.find(x => !brand.test(x)) || segs[0] || t;
};
// 同一位置只在同类系列中轮换，亲子活动直接使用本周的词和每日一句。
function dailyMix(pos, week) {
  // 今天的完成不参与当天排序。前两天刚做过的降序，间隔七天的优先复习。
  const history = pstore.get('practice-log', {});
  const dates = [1,2,7].map(n => dkey(addDays(midnight(), -n)));
  function choose(pool) {
    const offset = (pos.d + week.round) % pool.length;
    const ordered = pool.slice(offset).concat(pool.slice(0,offset));
    const seen = (x, d) => history[dates[d]]?.some(v => v.stage === planStage() && v.source === JSON.stringify(x));
    const fresh = ordered.filter(x => !seen(x,0) && !seen(x,1));
    return fresh.find(x => seen(x,2)) || fresh[0] || ordered.find(x => !seen(x,0)) || ordered[0];
  }
  const pick = (...names) => names[(pos.dayN - 1) % names.length];
  const dialogue = (...topics) => ({ n: 'Daily Routine English', t: pick(...topics) });
  const word = week.words[pos.d % week.words.length];
  const st = planStage();
  const songs = week.generic ? [] : week.song.filter(x => media(x)?.episodes.some(e => e.title.includes(x.t)));
  if (['动物叫声','吃饭时间'].includes(week.theme)) {
    const more = week.theme === '动物叫声' ? ['Animal Sounds Song', 'Old MacDonald Had A Farm', 'Mary Had A Little Lamb'] : ['Pat-a-Cake'];
    for (const t of more) songs.push({n:'Little Baby Bum', t});
  }
  const song = songs.length ? [choose(songs), '主题儿歌', 5, week.tips.song]
    : [pick('Mother Goose Club', 'Little Baby Bum'), '动作儿歌', 5, '大人跟唱，配上拍手或挥手，宝宝听声音就好。'];
  const game = ['find', st === 's5' ? '单词游戏' : '听音辨物', 5, '', '听一听，找一找'];
  const book = [pick('Elephant & Piggie', 'Biscuit'), '英文共读', 8, '先看图猜故事，再轮流读一句。'];
  if (months < 18 || st === 's0' || st === 's1') {
    const baby = months < 12 || st === 's0';
    const books = week.generic ? ['Goodnight Moon', 'Dear Zoo'] : week.book;
    const plays = week.generic ? ['English Fingerplays', 'Daily Routine English'] : week.play;
    return [
      baby ? [pick('English Lullabies', 'Wee Sing Fingerplays'), '童谣', 3, '屏幕转向大人，轻声哼唱，抱着宝宝轻轻摇。'] : song,
      [choose(books), '绘本指认', baby ? 3 : 4, '大人先听，再用纸书或身边的实物指给宝宝看。' + (week.generic ? '' : week.tips.book)],
      [choose(plays), '亲子互动', 3, '大人先听示范，放下手机和宝宝一起做。' + (week.generic ? '' : week.tips.play)],
    ];
  }
  if (st === 's2') return [song, [pick('Dear Zoo', 'Where’s Spot?'), '启蒙绘本', 5, '翻页前停一下，和宝宝一起找小动物。'], game];
  if (st === 's3') return [song, [pick('Maisy', 'Pocoyo'), '动画', 6, '看完一起模仿主角的动作。'], game];
  if (st === 's4') return [[pick('Daniel Tiger', 'Bing'), '情景动画', 7, '看看主角遇到了什么问题。'], book,
    [dialogue('Getting Ready for School', 'Playing Together', 'Waiting in Line', 'Jumping Rope', 'On the Slide', 'On the Swing', 'In the Park'), '亲子对话', 5, '听完选一句对话，家长和孩子分角色演一遍，再交换角色。']];
  if (months < 60) return [[pick('Alphablocks', 'LeapFrog Letter Factory'), '自然拼读', 7, '一起找相同开头音的单词。'], book, game];
  return [[pick('Curious George', 'Little Bear'), '听力理解', 9, '听一段停下来，猜猜接下来会发生什么。'], book,
    [dialogue('Learning to Skate1', 'Learning to Skate2', 'In the Bookstore1', 'In the Bookstore2', 'Going to the Beach', 'At the Zoo1', 'At the Zoo2'), '复述表达', 8, '用 First、Then、Finally 讲讲刚才发生的事。再试试用今天的词 ' + word + ' 另编一句。']];
}
// 今天每个系列播第几集：第一次打开当天算好并记下来，这一天里不再变
function seriesEp(it, dayN, match = -1) {
  const day = pstore.get('series-day', {});
  if (day.d !== todayIso()) { day.d = todayIso(); day.eps = {}; }
  if (!media(it).episodes[day.eps[it.n]]) {
    const m = media(it), p = progress[it.n];
    let ep = match >= 0 ? match : Math.floor((dayN - 1) / 2);
    if (p) {
      const e = m.episodes[p.ep], left = e && e.duration ? e.duration - p.t : 0;
      ep = left > 20 ? p.ep : match >= 0 && match !== p.ep ? match : p.ep + 1;      // 上次没看完就接着这集，看完了就下一集
    }
    day.eps[it.n] = ep % m.episodes.length;  // 全部看完从头再来
    pstore.set('series-day', day);
  }
  return day.eps[it.n];
}
// 只保存当天手动换过的分集，按年龄方案和任务位置隔离。
function swaps() {
  const saved = pstore.get('daily-swaps', {});
  return saved.date === todayIso() ? saved : {date: todayIso()};
}
const slot = k => [planStage(), months < 12 ? 0 : months < 18 ? 1 : months < 60 ? 2 : 3, k].join('/');
function swapTask(k) {
  const T = todayTasks(), x = T.tasks[k];
  if (!x || doneToday(T).includes(k)) return;
  const saved = swaps(), st = planStage();
  if (x.t === 'game') {
    const i = saved[slot(k)]?.week ?? T.w;
    saved[slot(k)] = {week: (i + T.ws.length - 1) % T.ws.length};
    pstore.set('daily-swaps', saved);
    return render();
  }
  const pool = ITEMS.filter(i => i.t === x.t && i.s.includes(months < 18 ? stageFor(months) : st)
    && !i.warn && media(i)?.episodes.length && (x.label !== '自然拼读' || /Alphablocks|LeapFrog|WordWorld/.test(i.n)));
  const other = pool.length ? pool[(pool.indexOf(x.it) + 1) % pool.length] : x.it;
  const ep = other === x.it ? (x.ep + 1) % media(other).episodes.length : seriesEp(other, T.dayN);
  if (other === x.it && ep === x.ep) return toast('暂时没有其他同类资源');
  saved[slot(k)] = {n: other.n, ep};
  pstore.set('daily-swaps', saved);
  if (view.mode === 'detail') openTask(k, false);
  else render();
  toast('已换成' + other.cn);
}
// 用标题和本周词汇挑选主题分集。保留未听完的集，手工指定的分集优先。
const themeCache = new Map();
function themedEpisode(it, week, pos) {
  const key = it.n + '/' + week.theme;
  if (!themeCache.has(key)) {
    const words = week.words.filter(w => w.length > 2).map(w => w.toLowerCase());
    themeCache.set(key, media(it).episodes.flatMap((e,i) => {
      const title = ' ' + e.title.toLowerCase().replace(/[^a-z]+/g,' ') + ' ';
      return words.some(w => title.includes(' ' + w + ' ') || title.includes(' ' + w + 's ')) ? [i] : [];
    }));
  }
  const hits = themeCache.get(key);
  return hits.length && (hits.length > 2 || pos.d < 2) ? hits[(Math.floor(pos.d/2) + week.round) % hits.length] : -1;
}
function todayTasks() {
  const pos = planPos();
  const locked = weekLocked(pos.w);
  const week = locked ? { ...weeksFor('s2')[0], theme:'自由练习', en:'Free practice', locked:true } : pos.ws[pos.w];
  const choices = swaps();
  const tasks = dailyMix(pos, week).map(([source, label, min, tip, name], k) => {
    if (source === 'find') {
      const other = pos.ws[choices[slot(k)]?.week];
      if (other) name = '找一找 · ' + other.theme;
      const key = JSON.stringify([planStage(), label, name]);
      return { k, key, t: 'game', label, min, tip, name, other, reason: other ? '换组练习' : week.theme };
    }
    const alt = choices[slot(k)];
    const replacement = alt && ITEMS.find(i => i.n === alt.n && media(i)?.episodes[alt.ep]);
    const it = replacement || ITEMS.find(i => i.n === (source.n || source));
    const eps = media(it).episodes;
    const match = source.t ? eps.findIndex(e => e.title.includes(source.t)) : themedEpisode(it, week, pos);
    const ep = replacement ? alt.ep : source.t && match >= 0 ? match : seriesEp(it, pos.dayN, match);
    if (replacement) tip = '一起听一小段，挑一句喜欢的话，轮流模仿。';
    name = eps.length > 1 ? cleanEp(eps[ep].title).trim() : it.cn;
    const bare = !/[A-Za-z一-龥]/.test(name) || /^S\d+\s*E\d+/i.test(name) || name.toLowerCase() === it.n.toLowerCase();
    if (bare) name = it.cn;   // 集名只有编号时，就显示系列名
    const key = JSON.stringify([planStage(), it.n, eps[ep].bvid, eps[ep].page || 1]);
    const prev = progress[it.n];
    const resume = prev?.ep === ep && prev.t > 15 && prev.t < eps[ep].duration - 20;
    const reason = resume ? '继续上次 ' + fmtDur(prev.t) : replacement ? '已替换' : match === ep || (!week.generic && it.t === 'book') ? week.theme : '拓展';
    return { k, key, t: it.t, label, min, it, ep, name, reason, source: JSON.stringify(replacement ? alt : source), from: eps.length > 1 ? `第 ${ep + 1} 集` + (bare ? '' : ' · ' + it.cn) : '', tip };
  });
  return Object.assign({}, pos, { week, locked, tasks });
}

/* ---------- 打卡 ---------- */
const checks = () => pstore.get('checks', {});
// checks 仍保存每天单个阶段的最佳打卡结果，供历史、连续天数和旧版本使用。
// 今天各任务单独按课程标识记录，避免切换阶段或英语环境时把不同课程拼成一次打卡。
function taskChecks(T) {
  const date = todayIso(), saved = pstore.get('task-checks', null);
  if (saved?.date === date) return saved;
  const legacy = checks()[date] || [];
  const state = { date, keys: T.tasks.filter(x => legacy.includes(x.k)).map(x => x.key) };
  // 旧版只有序号，首次打开时绑定到当时的计划，切换计划后不可再次套用。
  if (legacy.length) pstore.set('task-checks', state);
  return state;
}
function doneToday(T = todayTasks(), state = taskChecks(T)) {
  return T.tasks.filter(x => state.keys.includes(x.key)).map(x => x.k);
}
function recordTask(k, T, mode) {
  const state = taskChecks(T), key = T.tasks[k].key, date = state.date;
  const c = checks(), keys = T.tasks.map(x => x.key);
  state.groups ||= {};
  state.modes ||= {};
  if (!Object.keys(state.groups).length && (c[date]?.length || 0) > doneToday(T, state).length)
    state.groups.legacy = state.keys.slice();
  state.groups[slot('plan')] = keys;
  state.keys = state.keys.filter(v => v !== key);
  if (mode) { state.keys.push(key); state.modes[key] = mode; }
  else delete state.modes[key];
  pstore.set('task-checks', state);
  const history = pstore.get('practice-log', {});
  history[date] = (history[date] || []).filter(v => v.key !== key);
  if (mode) history[date].push({key, mode, stage:planStage(), source:T.tasks[k].source});
  for (const d of Object.keys(history)) if (d < dkey(addDays(midnight(), -13))) delete history[d];
  pstore.set('practice-log', history);
  const done = doneToday(T, state);
  c[date] = Object.values(state.groups).map(group => group.flatMap((v,i) => state.keys.includes(v) ? [i] : []))
    .sort((a,b) => b.length - a.length)[0];
  pstore.set('checks', c);
  if (done.length === 3) awardSticker();
  else if (!mode && c[date].length < 3) {
    const s = stickers(); delete s[date]; pstore.set('stickers', s);
  }
  return done.length === 3;
}

/* ---------- 小角色「啾啾」和贴纸 ---------- */
// 原创小黄鸡；pose: 'hi' 平常，'cheer' 举起翅膀欢呼
function chick(pose = 'hi') {
  const cheer = pose === 'cheer';
  const wings = cheer
    ? '<ellipse cx="14" cy="40" rx="9" ry="15" transform="rotate(-35 14 40)" fill="#F7C531"/><ellipse cx="86" cy="40" rx="9" ry="15" transform="rotate(35 86 40)" fill="#F7C531"/>'
    : '<ellipse cx="17" cy="62" rx="9" ry="14" transform="rotate(25 17 62)" fill="#F7C531"/><ellipse cx="83" cy="62" rx="9" ry="14" transform="rotate(-25 83 62)" fill="#F7C531"/>';
  const eyes = cheer
    ? '<path d="M33 51q5-6 10 0M57 51q5-6 10 0" fill="none" stroke="#3A2A1A" stroke-width="3.4" stroke-linecap="round"/>'
    : '<circle cx="38" cy="51" r="4.6" fill="#3A2A1A"/><circle cx="39.6" cy="49.4" r="1.5" fill="#fff"/><circle cx="62" cy="51" r="4.6" fill="#3A2A1A"/><circle cx="63.6" cy="49.4" r="1.5" fill="#fff"/>';
  const beak = cheer ? '<path d="M43 58h14q-2 11-7 11t-7-11z" fill="#FF8A3D"/>' : '<path d="M44.5 58h11L50 65.5z" fill="#FF8A3D" stroke="#FF8A3D" stroke-width="2" stroke-linejoin="round"/>';
  return `<svg class="chick${cheer ? ' cheer' : ''}" viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="95" rx="24" ry="4" fill="#000" opacity=".07"/>${wings}
    <ellipse cx="50" cy="57" rx="36" ry="34" fill="#FFD54A"/><path d="M44 25q4-12 8-2q3-8 6 1" fill="none" stroke="#F2B705" stroke-width="4" stroke-linecap="round"/>${eyes}${beak}
    <ellipse cx="30" cy="62" rx="5.5" ry="3.2" fill="#FF9AA2" opacity=".75"/><ellipse cx="70" cy="62" rx="5.5" ry="3.2" fill="#FF9AA2" opacity=".75"/><path d="M42 90v4M58 90v4" stroke="#FF8A3D" stroke-width="3.5" stroke-linecap="round"/></svg>`;
}
const STK = ['#F2675A', '#4FC3B5', '#4C8DF0', '#9B6FE8', '#F59E2B'];
const stickers = () => pstore.get('stickers', {});
// 3 件事都做完 → 发今天的贴纸：上面写本周单词里的一个（这周在生活里多说的词）
function awardSticker() {
  const s = stickers(), k = todayIso();
  if (!s[k]) {
    const T = todayTasks(), ws = T.week.words || [];
    s[k] = { w: ws.length ? ws[T.d % ws.length] : 'great', c: T.dayN % STK.length };
    pstore.set('stickers', s);
  }
  return s[k];
}
const stk = (x, cls = '') => x ? `<span class="stk ${cls}" style="--s:${STK[x.c % STK.length]}">${ic('i-star')}<b>${esc(String(x.w).toUpperCase())}</b></span>` : `<span class="stk stk-empty ${cls}"></span>`;
function weekStickers(pos) {
  const s = stickers();
  return Array.from({ length: 7 }, (_, i) => s[dkey(addDays(pos.weekStart, i))] || null);
}
const BADGES = [[7, '一周小达人'], [14, '两周不间断'], [30, '一个月'], [100, '一百天']];
function openStickers() {
  const s = stickers(), keys = Object.keys(s).sort().reverse(), n = keys.length;
  const sh = openSheet(`<div class="settings stk-book"><div class="set-head"><h3>贴纸册</h3><button class="btn btn-gray sm" type="button" data-close-stk="1">完成</button></div>
    <div class="stk-hero">${chick()}<div><b>一共集了 ${n} 个贴纸</b><span>每天做完 3 件事，啾啾就送一个</span></div></div>
    <h4 class="stk-h">徽章</h4>
    <div class="stk-badges">${BADGES.map(([need, name], i) => `<div class="${n >= need ? 'on' : ''}"><span style="--s:${STK[i % STK.length]}">${n >= need ? ic('i-star') : need}</span><small>${name}</small></div>`).join('')}</div>
    <h4 class="stk-h">我的贴纸</h4>
    ${n ? `<div class="stk-grid">${keys.map(k => `<div>${stk(s[k])}<small>${Number(k.slice(5, 7))}月${Number(k.slice(8))}日</small></div>`).join('')}</div>`
      : '<p class="stk-none">还没有贴纸。今天做完 3 件事，就能拿到第一个！</p>'}</div>`);
  sh.addEventListener('click', e => { if (e.target.closest('[data-close-stk]')) closeSheet(true); });
}
const dayDone = t => (checks()[dkey(t)] || []).length >= 3;
function streak() {
  let n = 0, t = midnight();
  if (!dayDone(t)) t = addDays(t, -1);
  while (dayDone(t)) { n++; t = addDays(t, -1); }
  return n;
}
// 每天听英语的分钟数（播放器计时，主脚本每 5 秒写一次）
const useHist = () => pstore.get('use-hist', {});
function logUse(sec) { const h = useHist(); h[todayIso()] = sec; pstore.set('use-hist', h); }
function weekStats(pos) {
  const h = useHist(); let sec = 0, days = 0;
  for (let i = 0; i < 7; i++) { const t = addDays(pos.weekStart, i); sec += h[dkey(t)] || 0; if (dayDone(t)) days++; }
  return { min: Math.round(sec / 60), days };
}

/* ---------- 今天（新首页） ---------- */
function refreshDay() {
  if (document.visibilityState !== 'visible' || view.date === todayIso()) return false;
  if (!['home','plan'].includes(view.mode)) return false;
  render();
  return true;
}
window.addEventListener('pageshow', refreshDay);
document.addEventListener('visibilitychange', refreshDay);
function taskTitle(x) {
  const short = x.name.replace(/^[•·\s]*(?:第\d+集|\d+[、. ]*)/, '').replace(/([一-龥])[A-Za-z].*$/, '$1') || x.name;
  return short.length > 20 && x.it ? x.it.cn : short;
}
function todayView() {
  const T = todayTasks(), done = doneToday(T), left = 3 - done.length;
  const s = stageById(stage);
  const ph = T.week.phrases[T.d % T.week.phrases.length] || ['Hello!', ''];
  const now = new Date(), st = streak(), ws = weekStats(T);
  const recent = Object.entries(progress).map(([n, p]) => ({ it: ITEMS.find(i => i.n === n), p }))
    .filter(x => x.it && media(x.it)).sort((a, b) => b.p.at - a.p.at).slice(0, 8);
  // 啾啾说的话：带出下一件没做的事
  const nx = T.tasks.find(x => !done.includes(x.k)), hr = now.getHours();
  const hi = hr < 11 ? '早上好' : hr < 18 ? '下午好' : '晚上好';
  const verb = {song:'唱', video:'看', book:'读', play:'练习', game:'玩'};
  const say = nx ? `${hi}！今天和<b>啾啾</b>一起${verb[nx.t]}<br><b class="mas-hl">${esc(taskTitle(nx))}</b> 吧`
    : `今天的 3 件事都完成啦！<br>明天啾啾还在这里等你`;
  const wk = weekStickers(T).filter(Boolean).length;
  const star = on => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.2 1.3-6.6L2.5 9.3l6.6-.8z"/></svg>`;
  const gw = gameWords(T);
  // 童趣版：天空草地场景 + 啾啾 + 糖果风格任务卡
  return `<section class="sky">
      <span class="sky-sun" aria-hidden="true"></span><span class="sky-cloud c1" aria-hidden="true"></span><span class="sky-cloud c2" aria-hidden="true"></span>
      <svg class="sky-grass" viewBox="0 0 390 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40Q60 10 130 32T260 28T390 30V60H0Z" fill="#B8E986"/><path d="M0 50Q90 30 200 46T390 44V60H0Z" fill="#9BDB6A"/></svg>
      <div class="sky-h"><p class="td-date">${now.getMonth() + 1}月${now.getDate()}日 星期${WEEKDAY[now.getDay()]}</p><h1>今天</h1></div>
      <div class="sky-r"><button class="td-stk" type="button" data-stickers="1" aria-label="贴纸册">${ic('i-star')}<b>本周 ${wk} / 7</b></button>
        <button class="sky-search m-only" type="button" data-ch="search" aria-label="搜索">${ic('i-search')}</button></div>
      <div class="sky-chick">${chick()}</div>
      <p class="mas-say">${say}</p>
    </section>
    <section class="td-card fun">
      <div class="td-top">
        <div><b class="td-title">今天的 3 件事</b><span class="td-sub">第 ${T.dayN} 天 · 建议 ${T.tasks.reduce((n,x) => n + x.min, 0)} 分钟${st ? ` · 连续 ${st} 天` : ''}</span></div>
        <span class="td-stars" aria-label="完成 ${done.length} / 3">${[0, 1, 2].map(i => star(i < done.length)).join('')}</span>
      </div>
      <div class="td-tasks">${T.tasks.map(x => {
        const ok = done.includes(x.k);
        const title = taskTitle(x);
        return `<div class="task-row"><button class="td-task${ok ? ' ok' : ''}" type="button" data-task="${x.k}" style="--k:${(UCOL[x.t] || UCOL.play)[0]}">
          <span class="td-thumb${x.it ? '' : ' gm-thumb'}">${x.it ? art(x.it, '', 120) : pic(gw.words[0])}</span>
          <span class="td-txt"><small>${x.label} · 建议 ${x.min} 分钟</small><b>${esc(title)}</b>
          <small>${ok ? (taskChecks(T).modes?.[x.key] === 'offline' ? '已线下陪练' : '已完成') : esc(x.reason || T.week.theme)}${x.it && media(x.it).episodes[x.ep].duration ? ' · 片长 ' + fmtDur(media(x.it).episodes[x.ep].duration) : ''}</small></span>
          <span class="td-state" aria-label="${ok ? '已完成' : '开始'}">${ok ? ic('i-check') : ic('i-play')}</span></button>
          <button class="task-action" type="button" data-${ok ? 'undo' : 'swap'}="${x.k}" aria-label="${ok ? '撤销打卡' : '换一个'} · ${esc(title)}">${ok ? '撤销' : '换一个'}</button></div>`;
      }).join('')}
</div>
      ${T.locked ? `<button class="td-lock" type="button" data-go-vip="1">第 ${PLAN_FREE_WEEKS + 1} 周起的主题计划是会员内容，现在是自由练习 · 了解会员 ›</button>` : ''}
    </section>
    <section class="td-phrase"><span class="td-tag">💬 今天一句</span><div><b>${esc(ph[0])}</b><span>${esc(ph[1])}</span></div></section>
    <section class="sec">
      <div class="td-sechead"><h2 class="sec-h">本周计划 · 第 ${T.weekN} 周</h2><button type="button" data-ch="plan">全部计划</button></div>
      <button class="td-week" type="button" data-ch="plan"><span><b>主题：${esc(T.week.theme)}</b><small>${(T.week.round || T.weekN > T.ws.length) && !T.locked ? '主题复习' : esc(T.week.en)}</small></span><em>${ws.days} / 7 天</em></button>
    </section>
    ${recent.length ? `<section class="sec">${head('继续观看', { mode: 'me' })}${pagers('recent')}<div class="row sq" id="row-recent">${recent.map(({ it, p }) => {
      const m = media(it), e = m.episodes[p.ep] || m.episodes[0];
      const pct = e.duration ? Math.min(100, Math.round(p.t / e.duration * 100)) : 0;
      return `<button class="tile" type="button" data-id="${it.id}">${art(it, `<span class="a-progress"><i style="width:${pct}%"></i></span>${play}`)}
        <span class="t-name">${esc(it.cn)}</span><span class="t-sub">${m.episodes.length > 1 ? `看到第 ${p.ep + 1} 集` : '看到 ' + fmtDur(p.t)}</span></button>`;
    }).join('')}</div></section>` : ''}`;
}

/* ---------- 做任务：在详情页上方加任务说明，下方加「完成」 ---------- */
function taskPanel(it) {
  if (view.task == null) return '';
  const T = todayTasks(), x = T.tasks[view.task];
  if (!x || x.it !== it || x.key !== view.taskKey) return '';
  const done = doneToday(T), ok = done.includes(x.k), last = done.filter(k => k !== x.k).length >= 2;
  const next = T.tasks.find(v => v.k !== x.k && !done.includes(v.k));
  return `<section class="tk">
      <div class="tk-head"><span>任务 ${x.k + 1} / 3 · ${x.label}${x.from ? '：' + esc(x.name) : ''}</span>${ok ? '<em>已完成</em>' : ''}</div>
      ${x.tip ? `<div class="tk-tip"><b>家长怎么陪</b><span>${esc(x.tip)}</span></div>` : ''}
      ${T.week.words && T.week.words.length ? `<div class="tk-words"><b>这周在生活里多说的词</b><div>${T.week.words.map(w => `<span>${esc(w)}</span>`).join('')}</div></div>` : ''}
      <button class="btn btn-accent tk-done" type="button" data-task-done="${x.k}" data-task-date="${view.date}">${ok ? '已完成，返回首页' : last ? '完成，今天打卡' : '完成，下一项 · ' + next.label}</button>
      <div class="task-tools"><span>建议 ${x.min} 分钟${media(it).episodes[x.ep].duration ? ' · 片长 ' + fmtDur(media(it).episodes[x.ep].duration) : ''}</span>
      ${ok ? '' : `<button type="button" data-swap="${x.k}">换一个</button>`}</div>
      <div class="offline" hidden><span>尚未确认本集播放。如果已在家陪练，可以单独记录。</span>
      <button type="button" data-offline="${x.k}">已线下陪练</button><button type="button" data-dismiss="1">返回</button></div>
    </section>`;
}
function finishTask(k, date, offline = false) {
  const T = todayTasks(), x = T.tasks[k];
  if (date !== todayIso() || !x || x.key !== view.taskKey || view.task !== k) {
    toast('今天的任务已更新，请重新选择');
    return go({ mode: 'home' });
  }
  if (doneToday(T).includes(k)) return go({ mode: 'home' });
  if (x.it && !offline && !(player.item === x.it.id && player.idx === x.ep && player.confirmed && player.t > 0)) {
    const panel = document.querySelector('.offline');
    panel.hidden = false;
    panel.scrollIntoView({block:'center'});
    return;
  }
  const all = recordTask(k, T, offline ? 'offline' : x.it ? 'media' : 'game');
  if (all) { if (player.item != null) stopPlayer(); navStack = []; return go({ mode: 'done' }, { dir: 'fwd' }); }
  const done = doneToday(T);
  const next = [0, 1, 2].find(i => !done.includes(i));
  navStack = [{ view: { mode: 'home' }, y: 0, rows: {} }];
  openTask(next, false);
}
function openTask(k, push = true) {
  const x = todayTasks().tasks[k];
  if (!x) return;
  const game = x.t === 'game';
  if (!x.it && player.item != null) stopPlayer();
  if (game) { newFind(); say(askText(G.order[0])); }
  go({ mode: game ? 'game' : 'detail', value: game ? 'find' : x.it?.id,
    task: k, taskKey: x.key, date: todayIso(), ep: x.ep }, { push, dir: 'fwd' });
}

/* ---------- 打卡完成 + 分享卡 ---------- */
function doneView() {
  const T = todayTasks(), st = streak(), sec = (useHist()[todayIso()] || 0);
  const today = doneToday(T).length >= 3 ? awardSticker() : null, wk = weekStickers(T), got = wk.filter(Boolean).length;
  const confetti = Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 5) * .18}s;--c:${STK[i % STK.length]};--r:${(i * 47) % 180}deg"></i>`).join('');
  return `<div class="dn">
    <div class="dn-confetti" aria-hidden="true">${confetti}</div>
    ${chick('cheer')}
    <h1>太棒啦！3 件事都完成了</h1>
    <p>${today ? '啾啾送你今天的贴纸' : '今天的贴纸已经收好啦'} · 已连续 ${st} 天</p>
    ${stk(today || stickers()[todayIso()], 'big')}
    ${today ? `<p class="dn-word">今天的词：<b>${esc(today.w)}</b>，在生活里多说几遍</p>` : ''}
    <div class="dn-week">
      <div class="dn-row"><b>本周贴纸</b><span>${got >= 7 ? '集满啦！' : `再集 ${7 - got} 个，这周就集满了`}</span></div>
      <div class="dn-dots">${wk.map(x => stk(x, 'stk-sm')).join('')}</div>
    </div>
    <div class="dn-acts">
      <button class="btn btn-accent" type="button" data-ch="home">收下贴纸</button>
      <button class="btn btn-gray" type="button" data-share="1">生成分享卡</button>
    </div>
  </div>`;
}
// 把分享卡画成图片：能用系统分享就分享，否则弹出图片让用户长按保存
async function shareCard() {
  const T = todayTasks(), st = streak(), sec = (useHist()[todayIso()] || 0);
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), F = '"PingFang SC","Microsoft YaHei",sans-serif';
  const rr = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  rr(0, 0, W, H, 0, '#FFFFFF');
  rr(60, 60, W - 120, H - 120, 56, '#FFF6E5');
  g.fillStyle = '#4A3200'; g.font = `800 64px ${F}`; g.fillText(`${profile.name || '宝宝'}的英语时间`, 120, 210);
  g.fillStyle = '#8A4B00'; g.font = `700 40px ${F}`; g.fillText(`第 ${T.dayN} 天 · 连续打卡 ${st} 天`, 120, 280);
  const stats = [[Math.round(sec / 60), '今天（分钟）'], [st, '连续打卡'], [T.weekN, '计划第几周']];
  stats.forEach(([v, l], i) => { const x = 120 + i * 290; rr(x, 350, 260, 240, 32, '#FFFFFF'); g.fillStyle = '#1D1D1F'; g.font = `800 96px ${F}`; g.textAlign = 'center'; g.fillText(String(v), x + 130, 480); g.fillStyle = '#6E6E73'; g.font = `500 32px ${F}`; g.fillText(l, x + 130, 545); g.textAlign = 'left'; });
  g.fillStyle = '#4A3200'; g.font = `700 44px ${F}`; g.fillText(`本周主题：${T.week.theme}`, 120, 700);
  g.font = `500 40px ${F}`; g.fillStyle = '#6E5A2E'; g.fillText((T.week.words || []).slice(0, 5).join(' · '), 120, 770);
  const ph = T.week.phrases[T.d % T.week.phrases.length] || ['', ''];
  rr(120, 840, W - 240, 220, 32, '#FFFFFF'); g.fillStyle = '#6E6E73'; g.font = `600 32px ${F}`; g.fillText('今天一句', 160, 905);
  g.fillStyle = '#1D1D1F'; g.font = `800 60px ${F}`; g.fillText(ph[0], 160, 990);
  g.strokeStyle = '#E8CF9E'; g.setLineDash([12, 12]); g.lineWidth = 3; g.beginPath(); g.moveTo(120, 1130); g.lineTo(W - 120, 1130); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#4A3200'; g.font = `800 40px ${F}`; g.fillText('啾啾英语', 120, 1205);
  g.fillStyle = '#6E5A2E'; g.font = `500 32px ${F}`; g.fillText('jiujiu-english.pages.dev', 120, 1255);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], 'english-time.png', { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: '宝宝的英语时间' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob);
  openSheet(`<div class="settings"><div class="set-head"><h3>长按图片保存</h3><button class="btn btn-gray sm" type="button" data-close-share="1">完成</button></div>
    <img class="share-img" src="${url}" alt="宝宝的英语时间分享卡">
    <a class="btn btn-gray share-dl" href="${url}" download="english-time.png">下载图片</a></div>`)
    .querySelector('[data-close-share]').addEventListener('click', () => closeSheet(true));
}

/* ---------- 计划（新版） ---------- */
function planView2() {
  const pos = todayTasks(), ws = pos.ws, stt = weekStats(pos), s = stageById(stage);
  const pct = Math.min(100, months / 72 * 100), vip = isVip(), wk = ws[pos.w];
  const dots = Array.from({ length: 7 }, (_, i) => {
    const t = addDays(pos.weekStart, i), isToday = t === midnight(), ok = dayDone(t);
    const lab = isToday ? '今天' : WEEKDAY[new Date(t).getDay()];
    return `<div class="pw-day${isToday ? ' now' : ''}"><span>${lab}</span><i class="${ok ? 'ok' : isToday ? 'cur' : ''}">${ok ? ic('i-check') : isToday ? `${doneToday(pos).length}/3` : ''}</i></div>`;
  }).join('');
  // 每周的卡通图：这周单词里第一个有图的；没有就用星星
  const wkPic = w => { const x = (w.words || []).find(v => WORD_PIC[v]); return x ? pic(x) : pic('⭐'); };
  const history = pstore.get('practice-log', {});
  const sessions = Array.from({length:7}, (_,i) => history[dkey(addDays(pos.weekStart,i))] || []).flat();
  const covers = Array.from({length:8}, (_,offset) => {
    const number = pos.weekN + offset + 1, i = (number - 1) % ws.length, w = ws[i];
    const lk = weekLocked(i), [bg, deep] = GPAL[i % GPAL.length];
    return `<button class="pc2${lk ? ' lk' : ''}" type="button" ${lk ? 'data-go-vip="1"' : 'data-ch="plan"'} style="--bg:${bg};--deep:${deep};--rot:${[-2, 1.5, -1, 2][i % 4]}deg">
      <span class="pc2-cv"><span class="pc2-pic">${wkPic(w)}</span>${lk ? `<span class="pc-lock">${ic('i-lock')}会员</span>` : ''}</span>
      <small>第 ${number} 周</small><b>${esc(w.theme)}</b></button>`;
  }).join('');
  // 成长小路：6 个阶段一路排开，啾啾站在当前阶段
  const si = STAGES.findIndex(x => x.id === stage), ys = [64, 50, 58, 40, 50, 34];
  const road = STAGES.map((x, i) => `<span class="rd-stone${i < si ? ' past' : i === si ? ' now' : ''}" style="left:${3 + i * 17.4}%;top:${ys[i]}px" title="${esc(x.age)}"></span>`).join('');
  const [tbg, tdeep] = GPAL[1];
  return `<header class="page-h pl-h"><div><p class="td-date">按月龄的启蒙路线</p><h1>计划</h1></div><span class="pl-age">宝宝 ${fmtAge(months)}</span></header>
  <section class="road">
    <svg class="rd-path" viewBox="0 0 100 96" preserveAspectRatio="none" aria-hidden="true"><path d="M4 76 C 20 40, 30 86, 50 62 S 80 36, 98 48" vector-effect="non-scaling-stroke"/></svg>
    ${road}
    <span class="rd-chick" style="left:calc(${3 + si * 17.4}% - 12px);top:${ys[si] - 44}px">${chick()}</span>
    <button class="rd-say" type="button" data-guide="1" style="${si > 3 ? 'right:12px' : `left:calc(${3 + si * 17.4}% + 44px)`}"><b>${s.age}</b>${esc(s.title)} ›</button>
  </section>
  ${advanced() && planStage() !== stage ? `<p class="pl-adv">英语环境是「${esc(profile.env)}」，计划提前用 ${stageById(planStage()).age} 的内容。可在「我的 → 英语环境」修改。</p>` : ''}
  <section class="pw">
    <div class="pw-top"><b>本周打卡 ${stt.days} 天</b><span>听了 ${stt.min} 分钟${wk.words && wk.words.length ? ` · ${wk.words.length} 个新词` : ''}</span></div>
    <div class="pw-days">${dots}</div>
    <div class="task-tools"><span>本周练习</span>${[['media','音视频'],['game','游戏'],['offline','线下']].map(([mode,label]) => `<span>${label} ${sessions.filter(x=>x.mode === mode).length} 次</span>`).join('')}</span></div>
  </section>
  <section class="pt2" style="--bg:${tbg};--deep:${tdeep}">
    <div class="pt2-h"><span class="pt2-pic">${wkPic(wk)}</span><div><small>第 ${pos.weekN} 周 · ${wk.round || pos.weekN > ws.length ? '主题复习' : '本周主题'}</small><b>${esc(wk.theme)}</b></div></div>
    ${wk.words && wk.words.length ? `<div class="pt2-words">${wk.words.map(w => `<span style="background:${(WORD_PIC[w] ? gpal(w) : GPAL[0])[1]}">${esc(w)}</span>`).join('')}</div>` : ''}
    <p>家长重点：${esc(wk.focus)}</p>
    <div class="pt2-acts"><button type="button" data-ch="home">今天的 3 件事 ›</button>${wk.words && wk.words.some(v => WORD_PIC[v]) ? '<button type="button" data-go-game="listen">玩单词卡 ›</button>' : ''}</div>
  </section>
  ${covers ? `<section class="sec"><div class="td-sechead"><h2 class="sec-h">接下来</h2><span class="pc-count">共 ${ws.length} 周${ws[0].generic ? ' · 主题轮换' : ''}</span></div><div class="pcs">${covers}</div></section>` : ''}
  <button class="pl-lib" type="button" data-ch="lib"><span>${ic('i-download')}</span><div><b>打印资料</b><small>单词卡、亲子游戏卡、家长指南</small></div><em>›</em></button>
  ${!MEMBERSHIP ? '' : vip ? `<p class="pl-vip">已是成长会员，全部 ${ws.length} 周计划已解锁（到 ${vipInfo().until}）</p>`
    : `<button class="pl-unlock" type="button" data-go-vip="1"><b>解锁全部 ${ws.length} 周计划</b><small>前 ${PLAN_FREE_WEEKS} 周免费体验</small></button>`}`;
}
function openGuide() {
  const s = stageById(stage);
  openSheet(`<div class="settings"><div class="set-head"><h3>本阶段怎么做</h3><button class="btn btn-gray sm" type="button" data-close-guide="1">完成</button></div>
    <div class="guide guide-sheet"><div><h3>${esc(s.title)}</h3><p class="goal">${esc(s.goal)}</p><p class="screen">${ic('i-clock')}<span>${esc(s.screen)}</span></p></div>
    <div><div class="steps">${s.how.map((h, i) => `<div class="step"><em>${i + 1}</em><span>${esc(h)}</span></div>`).join('')}</div>
    <div class="phr">${s.phrases.map(p => `<span>${esc(p)}</span>`).join('')}</div></div></div></div>`)
    .querySelector('[data-close-guide]').addEventListener('click', () => closeSheet(true));
}

/* ---------- 打印资料 ---------- */
const LIB = [
  { kind: 'card', title: '身体部位单词卡', sub: '12 张', cover: 'Head', bg: '#FDE8EC', fg: '#B8203F', free: true, href: 'print/body-cards.html' },
  { kind: 'guide', title: '睡前英语 10 句', sub: '家长指南', cover: 'Night night', bg: '#FFF1DD', fg: '#8A4B00', free: true, href: 'print/bedtime-10.html' },
  { kind: 'card', title: '动物叫声单词卡', sub: '12 张', cover: 'Moo!', bg: '#E8F0FD', fg: '#2952B3', free: false, href: 'print/animal-cards.html' },
  { kind: 'game', title: '亲子英语游戏卡', sub: '12 张', cover: 'Play!', bg: '#E3F5E8', fg: '#1E7A3E', free: false, href: 'print/play-cards.html' },
];
function libView() {
  const f = view.value || 'all', vip = isVip();
  const kinds = [['all', '全部'], ['card', '单词卡'], ['game', '游戏卡'], ['guide', '家长指南']];
  const list = LIB.filter(x => f === 'all' || x.kind === f);
  return `${pageHead('打印资料', '打印出来，离开屏幕也能玩')}
  <div class="rseg" role="radiogroup" aria-label="资料类型">${kinds.map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === f}" data-lib="${k}">${l}</button>`).join('')}</div>
  <div class="lib">${list.map(x => {
    const open = x.free || vip;
    return `<${open ? `a href="${x.href}" target="_blank" rel="noopener"` : 'button type="button" data-go-vip="1"'} class="lb">
      <span class="lb-cv" style="background:${x.bg};color:${x.fg}">${esc(x.cover)}</span>
      <b>${esc(x.title)} · ${esc(x.sub)}</b>
      <small class="${open ? 'ok' : ''}">${x.free || !MEMBERSHIP ? '免费下载' : vip ? '会员 · 已解锁' : '会员'}</small></${open ? 'a' : 'button'}>`;
  }).join('')}</div>
  ${vip ? '' : `<button class="pl-unlock" type="button" data-go-vip="1"><b>会员可下载全部资料</b><small>单词卡、游戏卡、家长指南</small></button>`}`;
}

/* ---------- 成长会员 ---------- */
function vipView() {
  const v = vipInfo(), on = isVip();
  const perks = [['i-cal', '全部每周计划', '每天 3 件事，跟着月龄自动更新'], ['i-download', '全部打印资料', '单词卡、亲子游戏卡、家长指南'], ['i-star', '后续新功能', '每周成长报告等，开通后自动解锁']];
  return `${pageHead('成长会员', '视频永远免费。会员解锁的是计划和资料。')}
  <div class="vp">
    ${on ? `<div class="vp-on">${ic('i-check')}<div><b>已开通成长会员</b><span>有效期到 ${v.until}</span></div></div>` : ''}
    <div class="vp-perks">${perks.map(([i, t, d]) => `<div><span>${ic(i)}</span><p><b>${t}</b><small>${d}</small></p></div>`).join('')}</div>
    <div class="vp-prices"><div class="rec"><em>推荐</em><span>年卡</span><b>¥68</b></div><div><span>月卡</span><b>¥9.9</b></div></div>
    <p class="vp-how">怎么开通：向我购买兑换码，在下面输入即可。[你的联系方式，待填写]</p>
    <div class="vp-code">
      <label for="vipCode">输入兑换码</label>
      <div><input id="vipCode" type="text" autocomplete="off" autocapitalize="characters" placeholder="QMY-XXXX-XXXX"><button class="btn btn-accent" type="button" data-redeem="1">兑换</button></div>
      <p class="vp-err" id="vipErr" role="alert"></p>
    </div>
    <p class="vp-note">不自动续费 · 兑换码只保存在这台设备上</p>
  </div>`;
}

/* ---------- 老人模式 ---------- */
function elderView() {
  const T = todayTasks(), done = doneToday(T);
  const next = [0, 1, 2].find(i => !done.includes(i));
  const min = Math.round(((useHist()[todayIso()]) || 0) / 60), lim = settings.limit || 0;
  return `<div class="el">
    <div class="el-h"><h1>宝宝的英语时间</h1><button type="button" data-elder-exit="1">${ic('i-lock')}家长</button></div>
    <button class="el-go" type="button" data-task="${next == null ? 0 : next}">
      <span>${ic('i-play')}</span><b>${next == null ? '今天都完成啦，再听一遍' : '开始今天的英语'}</b><small>按一下开始，做完一件接下一件</small></button>
    <div class="el-two">
      <button type="button" data-task="0">${ic('i-music')}<b>${T.tasks[0].label}</b></button>
      <button type="button" data-task="1">${ic('i-book')}<b>${T.tasks[1].label}</b></button>
    </div>
    <div class="el-prog"><div><b>今天已听 ${min} 分钟</b>${lim ? `<span>共 ${lim} 分钟</span>` : ''}</div>
      <i><em style="width:${lim ? Math.min(100, min / lim * 100) : Math.min(100, done.length / 3 * 100)}%"></em></i></div>
    <p class="el-note">内容是爸爸妈妈提前设好的${lim ? '，到时间会自动停' : ''}</p>
  </div>`;
}
async function exitElder() {
  if (!(await askPin('输入家长密码', '退出老人模式'))) return;
  settings.elder = false; saveJSON('settings', settings);
  toast('已退出老人模式'); navStack = []; go({ mode: 'me' });
}

/* ---------- 点击 ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.closest('.td-card,.el,.pt2,.td-week') && refreshDay()) return toast('新的一天，计划已更新');
  if (t.dataset.dismiss) { t.closest('.offline').hidden = true; return; }
  if (t.dataset.offline != null) return finishTask(Number(t.dataset.offline), view.date, true);
  if (t.dataset.swap != null) {
    if (view.date !== todayIso()) return go({mode:'home'});
    return swapTask(Number(t.dataset.swap));
  }
  if (t.dataset.undo != null) {
    recordTask(Number(t.dataset.undo), todayTasks(), null);
    render(); return toast('已撤销本项打卡');
  }
  if (t.dataset.task != null) return openTask(Number(t.dataset.task));
  if (t.dataset.taskDone != null) return finishTask(Number(t.dataset.taskDone), t.dataset.taskDate);
  if (t.dataset.share) return shareCard();
  if (t.dataset.stickers) return openStickers();
  if (t.dataset.goVip) { if (!MEMBERSHIP) return; navStack = []; return go({ mode: 'vip' }); }
  if (t.dataset.guide) return openGuide();
  if (t.dataset.lib) { view = { mode: 'lib', value: t.dataset.lib }; return render(); }
  if (t.dataset.elderExit) return exitElder();
  if (t.dataset.elderToggle) {
    settings.elder = !settings.elder; saveJSON('settings', settings);
    if (settings.elder) { toast('已进入老人模式'); navStack = []; return go({ mode: 'home' }); }
    return render();
  }
  if (t.dataset.redeem) {
    const err = redeem(document.getElementById('vipCode').value);
    if (err) { document.getElementById('vipErr').textContent = err; return; }
    toast('兑换成功，成长会员已开通'); return render();
  }
});
