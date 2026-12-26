// 仅在服务端确认邮箱会话后加载账号数据。未启用时沿用原有本地存储。
const family = JSON.parse(document.getElementById('family-data')?.textContent || 'null');
const local = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k,v) { try { localStorage.setItem(k,v); } catch {} }
};
const store = family ? familyStore(family) : local;

function syncLabel(text) {
  return text.includes('点此') ? '同步待处理' : text.split('，')[0];
}
function familyStore(account) {
  const key = 'family-'+account.id;
  let {revision,data} = account;
  let pending;
  try { pending = JSON.parse(local.get(key)); } catch {}
  let timer, saving, conflict = false, status = '已同步';
  if (pending && pending.rev === revision) data = pending.data;
  else if (pending && JSON.stringify(data) === JSON.stringify(pending.data)) { pending = null; local.set(key,'null'); }
  else if (pending) conflict = true;

  function show(text) {
    status = text;
    document.querySelectorAll('#sync-status,[data-sync-status]').forEach(el=>el.textContent=el.id ? syncLabel(status) : status);
  }
  function schedule() {
    if (conflict) return show('另一台设备有更新，点此处理');
    pending = {rev:revision,data};
    local.set(key,JSON.stringify(pending));
    show('等待同步');
    clearTimeout(timer);
    timer = setTimeout(flush,800);
  }
  async function flush() {
    if (saving) return saving;
    if (!pending || conflict) return !conflict;
    const body = JSON.stringify(data);
    show('同步中…');
    saving = fetch('/sync',{method:'POST',body,keepalive:body.length<20000,
      headers:{'X-Family':account.id,'X-Revision':String(revision)}}).then(async r=>{
      if (r.status===409) { conflict=true; show('另一台设备有更新，点此处理'); return false; }
      if (r.status===401) { show('登录已失效，请重新登录'); return false; }
      if (!r.ok) throw Error();
      revision = (await r.json()).revision;
      if (body!==JSON.stringify(data)) { schedule(); return false; }
      pending = null;
      local.set(key,'null');
      show('已同步');
      return true;
    }).catch(()=>{show('未同步，点此重试');return false;}).finally(()=>{saving=null;});
    return saving;
  }
  function set(k,v) {
    if (k==='settings') {
      const settings = JSON.parse(v);
      local.set(key+'-pin',settings.pin || '');
      local.set(key+'-mode',settings.kid?'kid':settings.elder?'elder':'parent');
      delete settings.pin;
      delete settings.kid;
      delete settings.elder;
      v = JSON.stringify(settings);
    }
    if (data[k]!==v) { data[k]=v; schedule(); }
  }
  function get(k) {
    if (k==='settings') {
      const prefs=JSON.parse(data[k]||'{}'), pin=local.get(key+'-pin')||'';
      // 升级时保留设过本机密码的受限模式，其他设备默认家长模式。
      const mode=local.get(key+'-mode') || (pin && prefs.kid?'kid':pin && prefs.elder?'elder':'parent');
      local.set(key+'-mode',mode);
      return JSON.stringify({...prefs,pin,kid:mode==='kid',elder:mode==='elder'});
    }
    return data[k] ?? null;
  }
  // 旧版数据无账号归属，只在空账号首次使用时由家长确认。
  if (!revision && !pending && !local.get('family-imported') && ['profile','kid-months','checks','progress','stickers'].some(k=>local.get(k) && local.get(k)!=='{}')) {
    if (confirm('本机有旧版学习记录。确认属于 '+account.email+' 并导入云端吗？共用设备请先核对。')) {
      for (const k of 'profile kid-months lv-pick res-type stage-pick progress usage checks task-checks practice-log plan-start stickers use-hist catalog-links-1 series-day settings'.split(' ')) {
        if (local.get(k)!==null) set(k,local.get(k));
      }
      local.set('family-imported',account.id);
    }
  }
  if (pending) schedule();
  window.addEventListener('online',flush);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) flush();});
  async function sync() {
    if (!conflict) {
      if (await flush()) location.reload();
      return;
    }
    if (confirm('加载最新云端记录？本机尚未上传的修改将被放弃。')) {
      local.set(key,'null');
      location.reload();
    }
  }
  return {get,set,flush,sync,status:()=>status};
}

function leaveAccount(action) {
  const switching = action==='switch', reset = action==='reset';
  const title = switching ? '切换账号' : reset ? '重设登录密码' : '退出账号';
  const note = switching ? '将退出当前账号，请用另一个账号重新登录。' : reset ? '将退出当前账号，请用原邮箱接收验证码并设置新密码。' : '确定退出当前账号吗？此操作不会删除学习记录。';
  const sheet = meSheet(title, `<p class="cell2">${note}</p>
    <form action="/logout?next=${action}" method="post">
      <button class="btn btn-accent" style="width:100%">确认${title}</button>
      <p class="group-f" role="status"></p>
    </form>`);
  sheet.querySelector('[data-dismiss]').textContent='取消';
  sheet.querySelector('form').onsubmit = async e=>{
    e.preventDefault();
    const form=e.currentTarget, button=form.querySelector('button');
    button.disabled=true;
    if (family && !await store.flush()) {
      form.querySelector('p').textContent='尚未完成同步，请在「个人信息与权限」检查云端记录后重试。';
      button.disabled=false;
      return;
    }
    if (form.isConnected && !form.closest('.closing')) form.submit();
  };
}
function accountPanel() {
  if (!family) return '';
  return `<p class="group-h">数据同步</p><div class="group">
    <button class="cell2" type="button" data-sync><span>云端保存</span><b data-sync-status>${store.status()}</b></button>
  </div>`;
}

function openBind() {
  if (family?.paused) return toast('授权已停用，请联系管理员恢复，无需重新填码');
  if (!family || family.full) return;
  meSheet('输入授权码',`<div class="group"><div class="cell2" style="overflow-wrap:anywhere">${esc(family.email)}</div>
      <form id="bind-code"  style="padding:16px">
        <label>家庭授权码<input name="code" required maxlength="160" autocomplete="off" placeholder="粘贴授权码或输入 5 组短码" style="width:100%;margin:10px 0;padding:12px;color:inherit;background:var(--fill-2);border-radius:12px"></label>
        <button class="btn btn-accent" style="width:100%;min-height:44px">绑定并使用全部服务</button>
        <small role="status">短码不分大小写，可省略横线。每个码只能绑定一个邮箱。</small>
      </form></div>`);
}

if (family) {
  document.addEventListener('click',e=>{ if(e.target.closest('[data-sync]')) store.sync(); });
  document.addEventListener('submit',async e=>{
    if (e.target.id!=='bind-code') return;
    e.preventDefault();
    const form=e.target, button=form.querySelector('button'), note=form.querySelector('small');
    button.disabled=true;
    try {
      if (!await store.flush()) { note.textContent='请先完成云端同步';return; }
      const r=await fetch('/bind',{method:'POST',headers:{'X-Family':family.id},body:new URLSearchParams(new FormData(form))});
      if (r.ok) {
        // 保留旧计划进度。已体验过的天数最多抵第一周，等待授权期间不跳课。
        const starts = pstore.get('plan-start',{});
        if (!starts[planStage()]) {
          starts[planStage()] = addDays(midnight(),-Math.min(7,trialNumber()-1));
          pstore.set('plan-start',starts);
          await store.flush();
        }
        return location.reload();
      }
      note.textContent=r.status===409?'授权码已绑定其他账号':r.status===401?'请重新登录':'授权码无效或已停用，请联系管理员';
    } catch { note.textContent='网络异常，请重试'; }
    finally { button.disabled=false; }
  });
}

// 家庭账号安全。服务端只返回公开的登录编号，浏览器无需读取会话凭据。
function securityRequest(body) {
  return fetch('/security',{method:body?'POST':'GET',headers:{'X-Family':family.id},
    body:body?new URLSearchParams(body):undefined,cache:'no-store'});
}
function changeLoginPassword() {
  const sheet=meSheet('修改登录密码',`<form class="pw-change" method="post">
    <input type="hidden" autocomplete="username" value="${esc(family.email)}">
    <label>当前密码<input type="password" name="current" autocomplete="current-password" required maxlength="128"></label>
    <label>新密码<input type="password" name="next" placeholder="10 至 128 位" autocomplete="new-password" required minlength="10" maxlength="128"></label>
    <label>确认新密码<input type="password" name="repeat" autocomplete="new-password" required maxlength="128"></label>
    <p class="group-f" role="status">修改成功后其他设备会退出，当前设备保持登录。</p>
    <button class="btn btn-accent">保存新密码</button>
  </form>`);
  const form=sheet.querySelector('form'), note=form.querySelector('p'), button=form.querySelector('button');
  form.onsubmit=async e=>{
    e.preventDefault();
    const data=new FormData(form), next=data.get('next'), current=data.get('current');
    if (next!==data.get('repeat')) return note.textContent='两次新密码不一致';
    if (next===current) return note.textContent='请使用与当前密码不同的新密码';
    button.disabled=true;
    const r=await securityRequest({current,next}).catch(()=>null);
    button.disabled=false;
    if (!sheet.isConnected) return;
    if (r?.ok) { closeSheet(true); toast('密码已修改，其他设备已退出'); return; }
    note.textContent=({401:'请重新登录',403:'当前密码不正确',429:'尝试次数过多，请稍后再试'})[r?.status] || '未能确认修改结果，请检查网络后重试';
  };
}
async function showDevices() {
  const sheet=meSheet('登录设备','<p class="group-f" role="status">正在获取登录记录…</p>');
  const area=sheet.querySelector('.settings');
  try {
    const r=await securityRequest();
    if (!r.ok) throw Error();
    const {devices,history}=await r.json();
    const row=(d,active)=>`<div class="cell2"><span>${esc(d.device||'早期登录 · 设备未知')}<small class="session-time">${new Date(d.started*1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})} 登录</small></span>
      ${d.current?'<b>当前设备</b>':active?`<button class="btn btn-gray sm" data-revoke="${esc(d.id)}">退出</button>`:`<small>${d.active?'登录中':'已退出'}</small>`}</div>`;
    area.querySelector('p').remove();
    area.insertAdjacentHTML('beforeend',`<div class="group">${devices.map(d=>row(d,true)).join('')}</div>
      <p class="group-f">每次登录单独列出，同一设备的不同浏览器会分开显示。退出后该次登录无法再访问云端。</p>
      ${devices.length>1?'<button class="btn btn-gray danger" data-revoke="others">退出其他设备</button>':''}
      <details class="group"><summary class="cell2">最近登录记录 · 30 天内最多 10 条</summary>${history.map(d=>row(d,false)).join('')}</details>`);
    area.onclick=async e=>{
      const button=e.target.closest('[data-revoke]');
      if (!button || !confirm(button.dataset.revoke==='others'?'退出除当前登录外的所有设备？':'确认退出这次登录？')) return;
      button.disabled=true;
      const result=await securityRequest({revoke:button.dataset.revoke}).catch(()=>null);
      button.disabled=false;
      if(!sheet.isConnected || sheet.closest('.closing')) return;
      if (result?.ok || result?.status===404) return showDevices();
      toast('退出失败，请刷新后重试');
    };
  } catch { area.querySelector('[role=status]').textContent='获取失败，请检查网络或重新登录。'; }
}
