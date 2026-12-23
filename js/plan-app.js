/* 改版第二、三批：今天（每天 3 件事 + 打卡）、做任务、打卡完成与分享卡、计划（新版）、打印资料、老人模式。
   这个文件在主脚本之前加载，只定义函数；用到的主脚本变量（ITEMS、stage、months、settings…）都在调用时才读取。 */

/* ---------- 本地存储 ---------- */
const pstore = {
  get(k, d) { try { const v = store.get(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { store.set(k, JSON.stringify(v)); } catch (e) {} },
};
const DAY = 864e5;
const midnight = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
// 用本地日历翻天，避免夏令时切换时重复或跳过一天。
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return midnight(d); };
const dkey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const todayIso = () => dkey(midnight());
const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

const fullAccess = !family || !!family.full;
const chinaDay = () => Math.floor((Date.now()+8*3600000)/DAY);
const openedDay = chinaDay();
const trialNumber = () => family.day + Math.max(0,chinaDay()-openedDay);
const trialOver = () => !fullAccess && trialNumber()>7;
function planNotice() {
  if (!trialOver()) return `<button type="button" class="btn btn-gray" data-bind="1">免费体验 · 第 ${trialNumber()} / 7 天　填写授权码 ›</button>`;
  return `<section class="td-card"><b>7 天体验已结束</b>
    <p>视频和游戏一直免费。填写家庭授权码后，可使用全年计划、错词复习和完整成长报告。</p>
    <button class="btn btn-accent" data-bind="1">去「我的」填写授权码</button>
    <button class="btn btn-gray" data-ch="res">去乐园自由练习</button></section>`;
}

/* ---------- 每周计划 ---------- */
// 13 个主题按四轮练习。保留原来手编的八周，把其余五周补齐。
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
  const goals = [
    ['听熟声音','跟随节奏','听声看物','在日常作息中重复'],
    ['听词看图','指认实物','模仿动作','用动作回应问候'],
    ['听懂名词','模仿动词','执行一步指令','听指令找东西'],
    ['跟唱关键词','说出物品名','组合两个词','用短语提出请求'],
    ['听懂情景','回答简单问题','分角色对话','用短句讲故事'],
    ['辨认开头音','拼读短词','跟读短句','独立读图并复述']
  ][STAGES.indexOf(s)];
  const weeks = (fullAccess ? goals : goals.slice(0,1)).flatMap((goal, round) => topics.map(w => ({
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
  const ws = trialOver() ? [] : weeksFor(planStage());
  const start = fullAccess ? planStart() : addDays(midnight(),1-trialNumber());
  const today = midnight(), diff = Math.max(0, Math.round((today - start) / DAY));
  // 学完最后一个主题后继续复习，打卡周期和周数仍按实际日期推进。
  const weekN = Math.floor(diff / 7) + 1, d = diff % 7;
  const w = ws.length ? (weekN - 1) % ws.length : 0;
  return { ws, w, weekN, d, dayN: diff + 1, weekStart: addDays(today, -d) };
}


// 集名清理：去掉前面的编号（012. / 0A 1. / 第1季•第12集）和后面的说明（_ Nursery Rhymes、| …）
const cleanEp = t => {
  const s = String(t).replace(/_/g, ' ').split(/\s{2,}/)[0].replace(/^第\d+季/, '').replace(/^.*?S\d+\s*E\d+[.\s]*/i, '').replace(/^第\d+[话集]\s*/, '').replace(/\s+\d+$/, '').replace(/^\d+(\s+|-)(?=[A-Za-z])/, '').replace(/Knees - Toes/i, 'Knees & Toes').replace(/^第\d+季•第\d+集/, '').replace(/^\s*(\d+[A-Z]?\s+)?\d+[.、]\s*/, '').replace(/^.*?Unit\d+\s*/, '').replace(/^\d+-\d+\s+/, '');
  const segs = s.split(/\s+[_|]\s+|\s+-\s+|\s+_\s*$/).map(x => x.split('(')[0].replace(/[-–\s,_]+$/, '').trim()).filter(Boolean);
  const brand = /^(little baby bum|the wiggles( nursery rhymes)?|mother goose club|super simple songs|english rhymes|nursery rhymes)$/i;
  return segs.find(x => !brand.test(x)) || segs[0] || t;
};
// 手编课、主题推荐和复习共用同一份合龄短片库。
function fitsAge(it) {
  if (!it.s.includes(stageFor(months))) return false;
  const [lo,hi] = it.age.split('–').map(n => parseFloat(n) * (it.age.endsWith('个月') ? 1 : 12));
  return months >= lo && months < hi;
}
const pools = new Map();
function candidates(type, min, phonics) {
  const id = [months,planStage(),type,min,phonics].join('/');
  if (!pools.has(id)) {
    const list = [];
    for (const it of ITEMS) {
      if (it.warn || it.t !== type || !fitsAge(it) || (phonics && it.n !== 'Alphablocks')) continue;
      media(it)?.episodes.forEach((e,ep) => {
        if (usable(e) && e.duration >= 20 && e.duration <= min * 60) list.push({it,ep,e,key:JSON.stringify([planStage(),it.n,e.bvid,e.page || 1])});
      });
    }
    pools.set(id,list);
  }
  return pools.get(id);
}
function todayTasks() {
  const pos = planPos(), locked = trialOver();
  if (locked) return {...pos, locked, tasks:[], week:{words:[], phrases:[], theme:'自由练习'}};
  const week = pos.ws[pos.w];
  const theme = aliases[week.theme] || week.theme;
  const personal = fullAccess ? personalize(pos,week) : null;
  const word = personal?.retry || week.words[pos.d % week.words.length];
  const game = (months >= 18 && months < 36) || (months >= 48 && months < 60);
  const phonics = months >= 48 && months < 60;
  const slots = [
    months < 36 ? ['song','主题儿歌',months < 12 ? 3 : 5] : ['video',phonics ? '自然拼读' : months < 48 ? '情景动画' : '听力理解',months < 60 ? 7 : 9],
    months >= 24 && months < 36 ? ['video','动画',6] : ['book',months < 24 ? '绘本指认' : '英文共读',months < 12 ? 3 : months < 24 ? 5 : 8],
    game ? ['game',months < 48 ? '听音辨物' : '单词游戏',5] : ['play',months >= 60 ? '复述表达' : months >= 36 ? '亲子对话' : '亲子互动',months < 12 ? 3 : 5]
  ];
  const tasks = slots.map(([t,label,min],k) => {
    const tip = [months < 12 ? '大人听后轻声哼唱，宝宝不用看屏幕。' : phonics ? '找一找相同的开头音。' : '听一段，停下来模仿声音。',
      months < 18 ? '大人先听，再指给宝宝看。' : '看图猜猜下一步会发生什么。',
      months < 36 ? '大人示范，等宝宝用动作回应。' : months < 60 ? '轮流提问和回答，再交换角色。' : '用 First、Then、Finally 复述故事。'][k] + '今天试着说 “' + word + '”。';
    const base = {k,t,label,min,tip,reason:week.theme};
    const local = name => ({...base,name,key:JSON.stringify([planStage(),label,week.theme,word,pos.d])});
    if (game && k === 2) return local('听一听，找一找');
    const fixed = week[t] || [];
    const list = candidates(t,min,phonics && !k);
    let choices = [], score = -Infinity;
    for (const {it,ep,e,key} of list) {
      const rank = fixed.findIndex(x => x === it.n || (x.n === it.n && e.title.includes(x.t)));
      const hit = e.tags.topics.includes(theme);
      const priority = (rank >= 0 ? 100 - (rank + fixed.length - pos.d % fixed.length) % fixed.length : 0)
        + (hit ? 30 : 0) + (personal ? personal.score(it,e,key) : 0);
      if (priority > score) { score = priority; choices = []; }
      if (priority === score) choices.push({it,ep,key,hit,rank});
    }
    const best = choices[(pos.dayN - 1) % choices.length];
    // 只有一本合适的绘本时，隔天换成站内点读。
    const alternate = t === 'book' && !fixed.length && choices.length === 1 && pos.d % 2;
    if (!best || alternate || (!best.hit && best.rank < 0 && (t === 'play' || t === 'book'))) {
      const name = (k === 2 ? '轮流说' : '看图读') + ' · ' + week.theme;
      return {...local(name), label:k === 2 ? label : '点读故事', min:3};
    }
    const {it,ep,key,hit,rank} = best;
    const eps = media(it).episodes;
    let name = eps.length > 1 ? cleanEp(eps[ep].title).trim() : it.cn;
    const bare = !/[A-Za-z一-龥]/.test(name) || /^S\d+\s*E\d+/i.test(name) || name.toLowerCase() === it.n.toLowerCase();
    if (bare) name = it.cn;   // 集名只有编号时，就显示系列名
    const reason = hit || (rank >= 0 && fixed[rank].t) ? week.theme : '拓展 · ' + eps[ep].tags.goal;
    return {...base, it, ep, key, name, reason, from:eps.length > 1};
  });
  return Object.assign({}, pos, { week, word, locked, tasks });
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
  if (legacy.length && !T.locked) pstore.set('task-checks', state);
  return state;
}
function doneToday(T = todayTasks(), state = taskChecks(T)) {
  return T.tasks.filter(x => state.keys.includes(x.key)).map(x => x.k);
}
function recordTask(k, T, mode) {
  const state = taskChecks(T), key = T.tasks[k].key, date = state.date;
  const c = checks();
  if (!state.keys.includes(key)) state.keys.push(key);
  pstore.set('task-checks', state);
  const history = pstore.get('practice-log', {});
  history[date] = (history[date] || []).filter(v => v.key !== key);
  history[date].push({key, mode, likes:history[date][0]?.likes || profile.likes || [], stage:planStage(), word:T.word, series:mode === 'media' ? T.tasks[k].it.n : undefined,
    ...(mode === "game" ? {words:G.order, misses:G.misses} : {})});
  for (const d of Object.keys(history)) if (d < dkey(addDays(midnight(), -59))) delete history[d];
  pstore.set('practice-log', history);
  const done = doneToday(T, state);
  if (done.length > (c[date] || []).length) {
    c[date] = done;
    pstore.set('checks', c);
  }
  if (done.length === 3) awardSticker();
  return done.length === 3;
}

/* ---------- 小角色「YOYO」和贴纸 ---------- */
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
// 3 件事都做完 → 发今天的贴纸：上面写本周单词里的一个（今天练习的词）
function awardSticker() {
  const s = stickers(), k = todayIso();
  if (!s[k]) {
    const T = todayTasks();
    s[k] = { w: T.word || 'great', c: T.dayN % STK.length };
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
    <div class="stk-hero">${chick()}<div><b>一共集了 ${n} 个贴纸</b><span>每天做完 3 件事，YOYO就送一个</span></div></div>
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
  // YOYO说的话：带出下一件没做的事
  const nx = T.tasks.find(x => !done.includes(x.k)), hr = now.getHours();
  const hi = hr < 11 ? '早上好' : hr < 18 ? '下午好' : '晚上好';
  const verb = {song:'唱', video:'看', book:'读', play:'练习', game:'玩'};
  const say = T.locked ? '去乐园挑一首儿歌或一个故事吧！' : nx ? `${hi}！今天和<b>YOYO</b>一起${verb[nx.t]}<br><b class="mas-hl">${esc(taskTitle(nx))}</b> 吧`
    : `今天的 3 件事都完成啦！<br>明天YOYO还在这里等你`;
  const wk = weekStickers(T).filter(Boolean).length;
  const star = on => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.2 1.3-6.6L2.5 9.3l6.6-.8z"/></svg>`;
  const gw = gameWords(T);
  // 童趣版：天空草地场景 + YOYO + 糖果风格任务卡
  return `<section class="sky">
      <span class="sky-sun" aria-hidden="true"></span><span class="sky-cloud c1" aria-hidden="true"></span><span class="sky-cloud c2" aria-hidden="true"></span>
      <svg class="sky-grass" viewBox="0 0 390 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40Q60 10 130 32T260 28T390 30V60H0Z" fill="#B8E986"/><path d="M0 50Q90 30 200 46T390 44V60H0Z" fill="#9BDB6A"/></svg>
      <div class="sky-h"><p class="td-date">${now.getMonth() + 1}月${now.getDate()}日 星期${WEEKDAY[now.getDay()]}</p><h1>今天</h1></div>
      <div class="sky-r"><button class="td-stk" type="button" data-stickers="1" aria-label="贴纸册">${ic('i-star')}<b>本周 ${wk} / 7</b></button>
        <button class="sky-search m-only" type="button" data-ch="search" aria-label="搜索">${ic('i-search')}</button></div>
      <div class="sky-chick">${chick()}</div>
      <p class="mas-say">${say}</p>
    </section>
    ${fullAccess ? '' : planNotice()}
    ${T.locked ? '' : `<section class="td-card fun">
      <div class="td-top">
        <div><h2 class="sec-h td-title">今天的 3 件事</h2><span class="td-sub">第 ${T.dayN} 天 · 建议 ${T.tasks.reduce((n,x) => n + x.min, 0)} 分钟${st ? ` · 连续 ${st} 天` : ''}</span></div>
        <span class="td-stars" aria-label="完成 ${done.length} / 3">${[0, 1, 2].map(i => star(i < done.length)).join('')}</span>
      </div>
      <div class="td-tasks">${T.tasks.map(x => {
        const ok = done.includes(x.k);
        const title = taskTitle(x);
        return `<button class="td-task${ok ? ' ok' : ''}" type="button" data-task="${x.k}" style="--k:${(UCOL[x.t] || UCOL.play)[0]}">
          <span class="td-thumb${x.it ? '' : ' gm-thumb'}">${x.it ? art(x.it, '', 120) : pic(WORD_PIC[T.word] ? T.word : gw.words[0])}</span>
          <span class="td-txt"><small>${x.label} · 建议 ${x.min} 分钟</small><b>${esc(title)}</b>
          <small>${ok ? '已完成' : esc(x.reason || T.week.theme)}${x.it && media(x.it).episodes[x.ep].duration ? ' · 片长 ' + fmtDur(media(x.it).episodes[x.ep].duration) : ''}</small></span>
          <span class="td-state" aria-label="${ok ? '已完成' : '开始'}">${ok ? ic('i-check') : ic('i-play')}</span></button>`;
      }).join('')}
</div>
    </section>
    <button class="td-phrase" type="button" data-story="${esc(ph[0])}"><span class="td-tag">今天一句</span><strong><b>${esc(ph[0])}</b><span>${esc(ph[1])}</span></strong>🔊</button>
    <section class="sec">
      <div class="td-sechead"><h2 class="sec-h">本周计划 · 第 ${T.weekN} 周</h2><button type="button" data-ch="plan">全部计划</button></div>
      <button class="td-week" type="button" data-ch="plan"><span><b>主题：${esc(T.week.theme)}</b><small>${(T.week.round || T.weekN > T.ws.length) && !T.locked ? '主题复习' : esc(T.week.en)}</small></span><em>${ws.days} / 7 天</em></button>
    </section>
    `}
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
  if (!x || (x.it !== it && !view.practice) || x.key !== view.taskKey) return '';
  const done = doneToday(T), ok = done.includes(x.k);
  const tip = view.practice ? '先听一遍，再指一指身边的实物。孩子用动作回应也很好。' : x.tip;
  const next = T.tasks.find(v => v.k !== x.k && !done.includes(v.k));
  return `<section class="tk">
      <div class="tk-head"><span>任务 ${x.k + 1} / 3 · ${x.label}${view.practice ? ' · 图卡练习' : x.from ? '：' + esc(taskTitle(x)) : ''}</span>${ok ? '<em>已完成</em>' : ''}</div>
      ${it && !ok ? '<button hidden type="button" class="btn btn-gray" data-practice="1">播放不顺？用本周图卡练习</button>' : ''}
      <div class="tk-tip"><b>家长怎么陪</b><span>${esc(tip)}</span></div>
      ${T.week.words && T.week.words.length ? `<div class="tk-words"><b>今天练习 · ${esc(T.word)}</b><div>${T.week.words.map(w => `<span>${esc(w)}</span>`).join('')}</div></div>` : ''}
      ${ok ? '' : `<button class="btn btn-accent tk-done" type="button" data-task-done="${x.k}" data-task-date="${view.date}">${next ? '完成，下一项 · ' + next.label : '完成，今天打卡'}</button>`}
      <div class="task-tools"><span>建议 ${x.min} 分钟${it && media(it).episodes[x.ep].duration ? ' · 片长 ' + fmtDur(media(it).episodes[x.ep].duration) : ''}</span>
      </div>
    </section>`;
}
function finishTask(k, date) {
  const T = todayTasks(), x = T.tasks[k];
  if (date !== todayIso() || !x || x.key !== view.taskKey || view.task !== k) {
    toast('今天的任务已更新，请重新选择');
    return go({ mode: 'home' });
  }
  if (doneToday(T).includes(k)) return;
  const all = recordTask(k, T, x.t === 'game' ? 'game' : x.it && !view.practice ? 'media' : 'cards');
  if (all) { if (player.item != null) stopPlayer(); navStack = []; return go({ mode: 'done' }, { dir: 'fwd' }); }
  const done = doneToday(T);
  const next = [0, 1, 2].find(i => !done.includes(i));
  navStack = [{ view: { mode: 'home' }, y: 0, rows: {} }];
  openTask(next, false);
}
function openTask(k, push = true) {
  const T = todayTasks(), x = T.tasks[k];
  if (!x) return;
  const game = x.t === 'game';
  if (!x.it && player.item != null) stopPlayer();
  if (game) { newFind(T.word); say(askText(G.order[0])); }
  go({ mode: game ? 'game' : x.it ? 'detail' : 'lesson', value: game ? 'find' : x.it?.id,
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
    <p>${today ? 'YOYO送你今天的贴纸' : '今天的贴纸已经收好啦'} · 已连续 ${st} 天</p>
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
  g.fillStyle = '#4A3200'; g.font = `800 40px ${F}`; g.fillText('YOYO英语', 120, 1205);
  g.fillStyle = '#6E5A2E'; g.font = `500 32px ${F}`; g.fillText(location.hostname.replace(/^www\./, ''), 120, 1255);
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
function wordButtons(words) {
  return words.map(w => `<button type="button" class="btn btn-gray" data-${WORD_PIC[w] ? 'say' : 'story'}="${esc(w)}">${esc(w)}</button>`).join('');
}
function planView2() {
  const pos = todayTasks(), ws = pos.ws, stt = weekStats(pos), s = stageById(stage);
  const wk = pos.week;
  const dots = Array.from({ length: 7 }, (_, i) => {
    const t = addDays(pos.weekStart, i), isToday = t === midnight(), ok = dayDone(t);
    const lab = isToday ? '今天' : WEEKDAY[new Date(t).getDay()];
    return `<div class="pw-day${isToday ? ' now' : ''}"><span>${lab}</span><i class="${ok ? 'ok' : isToday ? 'cur' : ''}">${ok ? ic('i-check') : isToday ? `${doneToday(pos).length}/3` : ''}</i></div>`;
  }).join('');
  // 每周的卡通图：这周单词里第一个有图的；没有就用星星
  const wkPic = w => { const x = (w.words || []).find(v => WORD_PIC[v]); return x ? pic(x) : pic('⭐'); };
  const history = pstore.get('practice-log', {});
  const sessions = Array.from({length:7}, (_,i) => history[dkey(addDays(pos.weekStart,i))] || []).flat();
  const covers = !fullAccess ? '' : Array.from({length:8}, (_,offset) => {
    const number = pos.weekN + offset + 1, i = (number - 1) % ws.length, w = ws[i];
    const [bg, deep] = GPAL[i % GPAL.length];
    return `<button class="pc2" type="button" data-week="${number}"  style="--bg:${bg};--deep:${deep};--rot:${[-2, 1.5, -1, 2][i % 4]}deg">
      <span class="pc2-cv"><span class="pc2-pic">${wkPic(w)}</span></span>
      <small>第 ${number} 周</small><b>${esc(w.theme)}</b></button>`;
  }).join('');
  // 成长小路：6 个阶段一路排开，YOYO站在当前阶段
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
    <div class="pw-top"><b>本周打卡 ${stt.days} 天</b><span>听了 ${stt.min} 分钟${wk.words && wk.words.length ? ` · ${wk.words.length} 个主题词` : ''}</span></div>
    <div class="pw-days">${dots}</div>
    <div class="task-tools"><span>本周练习</span>${[['media','音视频'],['game','游戏'],['cards','点读']].map(([mode,label]) => `<span>${label} ${sessions.filter(x=>x.mode === mode).length} 次</span>`).join('')}</div>
  </section>
  ${fullAccess ? '' : planNotice()}
  ${pos.locked ? '' : `<section class="pt2" style="--bg:${tbg};--deep:${tdeep}">
    <div class="pt2-h"><span class="pt2-pic">${wkPic(wk)}</span><div><small>第 ${pos.weekN} 周 · ${wk.round || pos.weekN > ws.length ? '主题复习' : '本周主题'}</small><b>${esc(wk.theme)}</b></div></div>
    ${wk.words && wk.words.length ? `<div class="pt2-words">${wk.words.map(w => `<span style="background:${(WORD_PIC[w] ? gpal(w) : GPAL[0])[1]}">${esc(w)}</span>`).join('')}</div>` : ''}
    <p>家长重点：${esc(wk.focus)}</p>
    <div class="pt2-acts"><button type="button" data-ch="home">今天的 3 件事 ›</button>${wk.words && wk.words.some(v => WORD_PIC[v]) ? '<button type="button" data-go-game="listen">玩单词卡 ›</button>' : ''}</div>
  </section>
  `}
  <details class="pw" ${view.report ? 'open' : ''}>
    <summary><b>成长报告 · ${fullAccess ? '周报与月报' : '本周概览'}</b></summary>
    <div class="tk"><b>年度目标 · ${esc(s.age)}</b><p>${esc(s.goal)}</p>
      ${fullAccess ? growthReport(history,7)+growthReport(history,30) : '<button class="btn btn-gray" data-bind="1">填写授权码查看月报和错词</button>'}
      ${fullAccess ? '<small>练习词汇按每日目标词和游戏题目去重，代表接触过的词。</small>' : `<p>本周完成 ${sessions.length} 项练习，打卡 ${stt.days} 天</p>`}
    </div>
  </details>
  ${covers ? `<section class="sec"><div class="td-sechead"><h2 class="sec-h">接下来</h2><span class="pc-count">共 ${ws.length} 周${ws[0].generic ? ' · 主题轮换' : ''}</span></div><div class="pcs">${covers}</div></section>` : ''}
  <button class="pl-lib" type="button" data-ch="lib"><span>${ic('i-download')}</span><div><b>打印资料</b><small>单词卡、亲子游戏卡、家长指南</small></div><em>›</em></button>
`;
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
  const f = view.value || 'all';
  const kinds = [['all', '全部'], ['card', '单词卡'], ['game', '游戏卡'], ['guide', '家长指南']];
  const list = LIB.filter(x => f === 'all' || x.kind === f);
  return `${pageHead('打印资料', '打印出来，离开屏幕也能玩')}
  <div class="rseg" role="radiogroup" aria-label="资料类型">${kinds.map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === f}" data-lib="${k}">${l}</button>`).join('')}</div>
  <div class="lib">${list.map(x => {
    const open = x.free || fullAccess;
    return `<${open ? `a href="${x.href}" target="_blank" rel="noopener"` : 'button type="button" data-bind="1"'} class="lb">
      <span class="lb-cv" style="background:${x.bg};color:${x.fg}">${esc(x.cover)}</span>
      <b>${esc(x.title)} · ${esc(x.sub)}</b>
      <small class="${open ? 'ok' : ''}">${open ? '下载资料' : '需要授权码'}</small></${open ? 'a' : 'button'}>`;
  }).join('')}</div>
`;
}

/* ---------- 老人模式 ---------- */
function elderView() {
  const T = todayTasks(), done = doneToday(T);
  const next = [0, 1, 2].find(i => !done.includes(i));
  const min = Math.round(((useHist()[todayIso()]) || 0) / 60), lim = settings.limit || 0;
  return `<div class="el">
    <div class="el-h"><h1>宝宝的英语时间</h1><button type="button" data-elder-exit="1">${ic('i-lock')}家长</button></div>
    ${T.locked ? '<button class="el-go" data-elder-exit="1">体验已结束，点此返回家长模式</button>' : `<button class="el-go"  type="button" data-task="${next == null ? 0 : next}">
      <span>${ic('i-play')}</span><b>${next == null ? '今天都完成啦，再听一遍' : '开始今天的英语'}</b><small>按一下开始，做完一件接下一件</small></button>
    <div class="el-two">
      <button type="button" data-task="0">${ic('i-music')}<b>${T.tasks[0].label}</b></button>
      <button type="button" data-task="1">${ic('i-book')}<b>${T.tasks[1].label}</b></button>
    </div>
    `}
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
  if (t.dataset.week) {
    if (!fullAccess) return go({mode:'me'});
    const n = Number(t.dataset.week), ws = weeksFor(planStage()), w = ws[(n-1)%ws.length];
    openSheet(`<div class="settings"><div class="set-head"><h3>第 ${n} 周 · ${esc(w.theme)}</h3>
      <button class="btn btn-gray sm" type="button" data-week-close>完成</button></div>
      <section class="tk"><p>${esc(w.focus)}</p><b>点词听发音</b>
      <div class="word-actions">${wordButtons(w.words)}</div>
      <small>提前试听不会更改今天的计划。</small></section></div>`);
    return;
  }
  if (t.hasAttribute('data-week-close')) return closeSheet();
  if (t.dataset.task != null) return openTask(Number(t.dataset.task));
  if (t.dataset.taskDone != null) return finishTask(Number(t.dataset.taskDone), t.dataset.taskDate);
  if (t.dataset.practice) {
    stopPlayer();
    return go({...view,mode:'lesson',practice:true});
  }
  if (t.dataset.share) return shareCard();
  if (t.dataset.stickers) return openStickers();
  if (t.dataset.bind) return go({mode:'me'});
  if (t.dataset.guide) return openGuide();
  if (t.dataset.lib) { view = { mode: 'lib', value: t.dataset.lib }; return render(); }
  if (t.dataset.elderExit) return exitElder();
  if (t.dataset.elderToggle) {
    settings.elder = !settings.elder; saveJSON('settings', settings);
    if (settings.elder) { toast('已进入老人模式'); navStack = []; return go({ mode: 'home' }); }
    return render();
  }

});
