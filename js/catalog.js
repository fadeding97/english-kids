// 主题、场景、练习目标、标题中的线索。短标题或纯编号只继承系列属性。
const lessons = [
  ['小动物','看动物','辨认动物和叫声',/\b(animals?|dogs?|pupp(y|ies)|cats?|kittens?|ducks?|bears?|zoo|pets?|monkeys?|birds?)\b|动物|小狗|小猫|棕熊/],
  ['身体部位','做动作','听指令指认身体',/\b(head|eyes?|nose|mouth|toes?|hands?|body|knees?|shoulders?|fingers?)\b|身体|手指/],
  ['吃饭啦','餐桌','食物与请求',/\b(eat|food|breakfast|dinner|lunch|hungry|cake|milk|snack|vegetables?)\b|吃饭|食物/],
  ['找颜色','找物品','颜色词',/\b(colou?rs?|rainbow|red|yellow|blue|green|purple|pink)\b|颜色|彩虹/],
  ['出门去','出行','交通与方向',/\b(bus|cars?|train|traffic|wheels|road|street|bikes?|ride|driving)\b|交通|汽车/],
  ['睡前时光','洗漱睡前','睡前用语',/\b(bath|bed|bedtime|sleep|sleepy|good ?night|lullab(y|ies)|teeth)\b|晚安|睡觉/],
  ['数一数','数玩具','数量词',/\b(count(ing)?|numbers?|one|two|three|four|five|ten)\b|数字|数数/],
  ['你好和再见','见面道别','问候与回应',/\b(hello|bye|goodbye|greetings?|good morning|hi)\b|你好|再见/],
  ['农场的一天','农场','动物与栖息地',/\b(farm(er)?|macdonald|sheep|cows?|lambs?|pigs?|horses?|hens?)\b|农场/],
  ['水果野餐','野餐','水果与分享',/\b(picnic|fruit|apples?|bananas?|oranges?|grapes?|pears?)\b|野餐|水果/],
  ['小球动起来','运动','动作与停走',/\b(balls?|soccer|football|kick|jump(ing)?|bounce|sports?)\b|运动|踢球/],
  ['窗外的世界','户外','天气与自然',/\b(rain(y)?|snow(y)?|sun(ny)?|trees?|garden|weather|park|flowers?|clouds?)\b|天气|花园/],
  ['家人捉迷藏','家庭','家人称呼与位置',/\b(mom(my)?|mum(my)?|dad(dy)?|family|sister|brother|hide|peek ?a ?boo)\b|家人|捉迷藏/]
];
const aliases = {'动物叫声':'小动物','吃饭时间':'吃饭啦','颜色':'找颜色','洗澡和睡觉':'睡前时光','出门玩':'出门去'};
const skills = {
  phonics:['拼读练习','字母与发音'], science:['观察探索','听懂科普词汇'],
  life:['日常生活','情景对话'], reader:['自主阅读','读懂句子'],
  action:['亲子律动','动作指令'], bedtime:['睡前','熟悉语音节奏'],
  fingerplay:['亲子游戏','手指动作'], flap:['亲子共读','预测和指认']
};
const missing = new Set(window.UNAVAILABLE || []);
const usable = e => !!e?.bvid && !missing.has(e.bvid + ':' + (e.page || 1));
function tagCatalog() {
  const byType = {song:['听唱','节奏与语音'],video:['看动画','听懂情境'],book:['亲子阅读','看图理解'],play:['亲子游戏','听懂指令']};
  for (const it of ITEMS) {
    const m = window.MEDIA[it.n], terms = new Set([it.n,it.cn,it.why,it.o,it.lv,...it.tg.map(t=>TAGS[t])]);
    const skill = it.tg.map(t=>skills[t]).find(Boolean) || byType[it.t];
    function tags(title) {
      const hits = lessons.filter(r => r[3].test(title.toLowerCase().replace(/[_-]|^s\d+e\d+/g,' ')));
      const [scene,goal] = hits[0]?.slice(1) || skill;
      const topics = hits.map(r=>r[0]);
      for (const term of [scene,goal,...topics]) terms.add(term);
      return {level:it.lv,scene,goal,topics};
    }
    it.tags = tags(it.t === 'book' || it.tg.includes('bedtime') ? it.n+' '+it.cn : '');
    for (const e of m?.episodes || []) {
      e.tags = tags(e.title.replace(it.n,''));
      if (usable(e)) terms.add(e.title);
      if (!e.tags.topics.length) e.tags = it.tags;
    }
    it.search = [...terms].join(' ').toLowerCase();
  }
}
tagCatalog();
