// Node 22.13+。本地 SQLite 模拟 D1，拦截所有外发邮件。
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('scripts/accounts.sql','utf8'));
const DB = {
  prepare(sql) {
    const stmt=db.prepare(sql);
    return {all:()=>({results:stmt.all()}),bind(...args) { return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})}; }};
  },
  batch(queries) {
    db.exec('BEGIN');
    try {const result=queries.map(q=>q.run());db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
};
const origin='https://fix-mobile-bugs.jiujiu-english.pages.dev';
const digest=s=>createHash('sha256').update(s).digest('hex');
const code='A'.repeat(25), dir=mkdtempSync(join(tmpdir(),'family-'));
const source=readFileSync('_worker.js','utf8').replace('const grants = {','const grants = { "fixture":{"preview":true,"digest":"'+digest(digest(code))+'"},');
const ownerKey=digest(crypto.randomUUID());
writeFileSync(join(dir,'test.mjs'),source+'\ngrants.owner.digest="'+digest(ownerKey)+'";');
const worker=(await import(pathToFileURL(join(dir,'test.mjs')))).default;
rmSync(dir,{recursive:true,force:true});
const inbox=new Map();
const env={DB,EMAIL_AUTH:'1',OTP_SECRET:crypto.randomUUID(),RESEND_API_KEY:'fake',MAIL_FROM:'no-reply@example.invalid',
  ASSETS:{fetch(req) {
    const path=new URL(req.url).pathname.slice(1)||'index.html';
    const type={'.html':'text/html','.js':'text/javascript','.mp3':'audio/mpeg','.svg':'image/svg+xml'}[extname(path)];
    try {return new Response(readFileSync(path),{headers:{'Content-Type':type||'application/octet-stream'}});}
    catch {return new Response(null,{status:404});}
  }}
};
globalThis.fetch=async (url,{body})=>{
  assert.equal(url,'https://api.resend.com/emails');
  const msg=JSON.parse(body);
  inbox.set(msg.to[0],msg.text.match(/[0-9]{6}/)[0]);
  return new Response('{}');
};
function call(path,body,cookie='',extra={}) {
  return worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{origin,cookie,...extra},
    body:body && (typeof body==='string'?body:new URLSearchParams(body))}),env);
}
const cookie=r=>r.headers.get('set-cookie').split(';')[0];
const pass='test-only-password';
async function signIn(email) {
  inbox.delete(email);
  const result=await call('/',{email,pass,auth:'login'});
  assert.equal(result.status,303);
  assert.ok(!inbox.has(email));
  const key=cookie(result);
  return {key,h:{'X-Family':(await call('/session',null,key)).headers.get('X-Family')}};
}
async function register(email) {
  await call('/',{email});
  const otp=inbox.get(email);
  assert.ok(otp);
  const result=await call('/',{email,pass,otp});
  assert.equal(result.status,303);
  assert.equal((await call('/',{email,pass,otp})).status,401);
  const key=cookie(result);
  const session=await call('/session',null,key);
  return {key,h:{'X-Family':session.headers.get('X-Family')}};
}
const a=await register('a@example.invalid'), b=await register('b@example.invalid');
const adjust = (email,days)=>db.prepare('UPDATE plan_trials SET started=? WHERE family=(SELECT id FROM families WHERE email=?)').run(Math.floor((Date.now()+28800000)/86400000)-days,email);
const access=async (key,day,trial,annual)=>{
  assert.equal((await call('/session',null,key)).headers.get('X-Plan'),day);
  assert.equal((await call('/data/plan.js',null,key)).status,trial);
  assert.equal((await call('/data/annual.js',null,key)).status,annual);
};
await access(a.key,'1',200,204);
adjust('a@example.invalid',6);
await access(a.key,'7',200,204);
adjust('a@example.invalid',7);
await access(a.key,'8',204,204);
await access((await signIn('a@example.invalid')).key,'8',204,204);
await access(b.key,'1',200,204);
assert.notEqual(a.h['X-Family'],b.h['X-Family']);
assert.equal((await call('/',{code})).status,401);
assert.equal((await call('/print/animal-cards.html',null,a.key)).status,403);
assert.equal((await call('/bind',{code},a.key,b.h)).status,401);
assert.equal((await call('/bind',{code:'bad'},a.key,a.h)).status,400);
assert.equal((await call('/bind',{code},a.key,a.h)).status,204);
await access(a.key,'full',200,200);
assert.equal((await call('/bind',{code},b.key,b.h)).status,409);
assert.equal((await call('/print/animal-cards.html',null,a.key)).status,200);
for(const bad of ['{',JSON.stringify({settings:'{"pin":"1234"}'})])
  assert.equal((await call('/sync',bad,a.key,{...a.h,'X-Revision':'0'})).status,400);
const sync=(key,h)=>call('/sync',JSON.stringify({'kid-months':'24'}),key,{...h,'X-Revision':'0'});
assert.equal((await sync(a.key,a.h)).status,200);
const stale=await sync(a.key,a.h);
assert.equal(stale.status,409);
assert.deepEqual(await stale.json(),{revision:1,data:{'kid-months':'24'}});
assert.equal((await sync(b.key,a.h)).status,401);
assert.equal((await call('/logout',{},a.key)).status,303);
assert.equal((await call('/session',null,a.key)).status,401);
const again=await signIn('a@example.invalid');
assert.deepEqual(again.h,a.h);
assert.match(await (await call('/',null,again.key)).text(),/"kid-months":"24"/);
const generate=async()=> (await (await call('/issue',{id:''},'__Host-jiujiu='+ownerKey)).json()).code;
const short=await generate();
assert.match(short,/^([A-HJ-NP-Z2-9]{5}-){4}[A-HJ-NP-Z2-9]{5}$/);
const spare=await generate();
assert.notEqual(short,spare);
assert.equal((await call('/issue',{id:''},b.key)).status,403);
const compact=short.toLowerCase().replaceAll('-','');
assert.equal((await call('/bind',{code:'Z'.repeat(25)},b.key,b.h)).status,400);
assert.equal((await call('/bind',{code:compact},b.key,b.h)).status,204);
assert.equal((await call('/bind',{code:short},b.key,b.h)).status,204);
const third=await register('third@example.invalid');
assert.equal((await call('/bind',{code:short},third.key,third.h)).status,409);
await access(b.key,'full',200,200);
const codes=data=>call('/codes',data,'__Host-jiujiu='+ownerKey);
assert.equal((await call('/codes',{},b.key)).status,403);
const records=await (await codes({})).json();
assert.equal(records.length,2);
const bound=records.find(r=>r.account), free=records.find(r=>!r.account);
assert.equal(bound.account,'b***@example.invalid');
assert.equal(bound.tail,short.slice(-5));
assert.equal((await codes({id:free.id,paused:1})).status,204);
assert.equal((await call("/bind",{code:spare},third.key,third.h)).status,400);
assert.equal((await codes({id:free.id,paused:0})).status,204);
assert.equal((await call('/codes',{id:bound.id,paused:1},b.key)).status,403);
assert.equal((await codes({id:'missing',paused:1})).status,404);
assert.equal((await codes({id:bound.id,paused:1})).status,204);
await access(b.key,'1',200,204);
assert.equal((await call('/bind',{code:short},b.key,b.h)).status,400);
assert.equal((await codes({id:bound.id,paused:0})).status,204);
await access(b.key,'full',200,200);
assert.equal((await call('/bind',{code:short},third.key,third.h)).status,409);
console.log('PASS admin code list, masked email, suspend and restore');
console.log('PASS short code format, admin-only issue, binding, normalization, reuse denial');
const email='bad@example.invalid';
await call('/',{email});
for(let i=0;i<5;i++) assert.equal((await call('/',{email,pass,otp:'wrong'})).status,401);
assert.equal((await call('/',{email,pass,otp:inbox.get(email)})).status,401);
db.exec("UPDATE challenges SET created=0");
assert.equal((await call('/',{email,pass,otp:inbox.get(email)})).status,401);
{
  const email='a@example.invalid', auth='reset', next='new-test-password';
  assert.match(await (await call('/',null,'__Host-registered=1')).text(),/name="pass"/);
  await call('/',{email});
  assert.equal((await call('/',{email,otp:inbox.get(email),pass:next})).status,401);
  await signIn(email);
  await call('/',{email,auth});
  const otp=inbox.get(email);
  assert.equal((await call('/',{email,auth,otp,pass:'short'})).status,401);
  const reset=await call('/',{email,auth,otp,pass:next});
  assert.equal(reset.status,303);
  assert.equal((await call('/session',null,again.key)).status,401);
  assert.equal((await call('/',{email,pass,auth:'login'})).status,401);
  assert.equal((await call('/',{email,pass:next,auth:'login'})).status,303);
  assert.match(await (await call('/',null,cookie(reset))).text(),/"kid-months":"24"/);
  db.prepare('DELETE FROM family_passwords WHERE family=(SELECT id FROM families WHERE email=?)').run(email);
  await call('/',{email,auth});
  assert.equal((await call('/',{email,auth,otp:inbox.get(email),pass})).status,303);
  assert.deepEqual((await signIn(email)).h,a.h);
}
{
  const email='device@example.invalid', first=await register(email), other=await signIn(email);
  const api=(user,body)=>call('/security',body,user.key,user.h);
  const list=async user=>(await api(user)).json();
  assert.equal((await call('/security')).status,401);
  assert.equal((await call('/security',null,first.key,b.h)).status,401);
  const {devices}=await list(first);
  assert.equal(devices.length,2);
  assert.ok(devices[0].current);
  assert.ok(!JSON.stringify(devices).includes('token'));
  assert.equal((await api(b,{revoke:devices[1].id})).status,404);
  assert.equal((await api(first,{revoke:devices[0].id})).status,404);
  assert.equal((await api(first,{revoke:devices[1].id})).status,204);
  assert.equal((await api(other)).status,401);
  assert.equal((await list(first)).history.length,2);
  const next='long-test-password-2', second=await signIn(email);
  assert.equal((await api(first,{current:'not-correct',next})).status,403);
  assert.equal((await api(first,{current:pass,next})).status,204);
  assert.equal((await api(second)).status,401);
  assert.equal((await api(first)).status,200);
  assert.equal((await call('/',{auth:'login',email,pass})).status,401);
  const result=await call('/',{auth:'login',email,pass:next,remember:1});
  assert.equal(result.status,303);
  const saved=result.headers.getSetCookie().find(c=>c.startsWith('__Host-emails=')).split(';')[0];
  assert.match(await (await call('/?auth=login&pick=0',null,saved)).text(),/value="device@example.invalid"/);
  assert.equal((await api(first,{revoke:'others'})).status,204);
  assert.equal((await call('/session',null,cookie(result))).status,401);
  assert.equal((await api(b)).status,200);
  db.exec('DELETE FROM login_events');
  assert.equal((await list(first)).devices[0].device,null);
  console.log('PASS password change, device list, session isolation, logout, saved email and legacy sessions');
}
console.log('PASS email, OTP, sessions, single-account binding, data isolation, stale write, restore');

if(process.argv.includes('--mobile')) {
 const {chromium,webkit,devices}=createRequire(import.meta.url)('playwright');
 const {createServer}=await import('node:https');
 const {execFileSync}=await import('node:child_process');
 const pem=execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=localhost','-keyout','-','-out','-'],{stdio:['ignore','pipe','ignore']});
 const server=createServer({key:pem,cert:pem},async(req,res)=>{
   const chunks=[];
   for await(const chunk of req) chunks.push(chunk);
   const headers={...req.headers};
   if(headers.origin===base) headers.origin=origin;
   const r=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined}),env);
   const outHeaders=Object.fromEntries(r.headers);
   if (outHeaders['set-cookie']) outHeaders['set-cookie']=r.headers.getSetCookie();
   res.writeHead(r.status,outHeaders);
   res.end(Buffer.from(await r.arrayBuffer()));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='https://127.0.0.1:'+server.address().port;
 try { for(const engine of [webkit,chromium]){
  const browser=await engine.launch({executablePath:process.env[engine.name().toUpperCase()+'_PATH']});
  const email=engine.name()+'@example.invalid';
  db.exec("DELETE FROM mail_limits");
  db.prepare('UPDATE families SET grant_id=NULL').run();
  async function login(old=false) {
    const p=await browser.newPage({...devices['iPhone 14'],ignoreHTTPSErrors:true,locale:'zh-CN',reducedMotion:'reduce'});
    p.setDefaultTimeout(40000);
    p.on('pageerror',e=>{console.error(e.message);process.exitCode=1;});
    p.on('dialog',d=>d.accept());
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);
    if(old) await p.evaluate(()=>Object.assign(localStorage,{'kid-months':'26',profile:'{"name":"小米","env":"","likes":[]}',settings:'{"pin":"1234","limit":15}',checks:'{"2025-02-01":[0,1,2]}'}));
    if(!old) await p.tap('a[href="/?auth=login"]');
    await p.fill('[name=email]',email);
    if(old) {
      await p.tap('section button');
      await p.waitForSelector('[name=otp]');
      await p.fill('[name=otp]',inbox.get(email));
    }
    if (!old) await p.check('[name=remember]');
    await p.fill('[name=pass]',pass);
    await p.tap('section button');
    await p.waitForSelector('.tab[data-ch="me"]');
    await p.tap('.tab[data-ch="me"]');
    await p.waitForSelector('#sync-status');
    return p;
  }
  try {
    const admin=await browser.newPage({...devices['iPhone 14'],ignoreHTTPSErrors:true,locale:'zh-CN',reducedMotion:'reduce'});
    await admin.context().addCookies([{name:'__Host-jiujiu',value:ownerKey,url:base+'/',secure:true}]);
    await admin.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    admin.on('dialog',d=>d.accept());
    admin.on('pageerror',e=>console.error(e.message));
    await admin.goto(base);
    await admin.tap('.tab[data-ch="me"]');
    await admin.tap('[data-codes]');
    await admin.waitForSelector('[data-toggle]');
    if(process.env.SHOT) await admin.screenshot({path:"../scratch/codes.png"});
    await admin.fill('.code-list input',free.tail);
    await admin.tap('[data-toggle]');
    await admin.waitForSelector('[data-toggle]:has-text("恢复")');
    await admin.tap('[data-filter="3"]');
    await admin.tap('[data-toggle]');
    await admin.waitForSelector('[data-toggle]',{state:'detached'});
    await admin.close();
    const p=await login(true);
    assert.equal(await p.locator('[data-codes]').count(),0);
    assert.match(await p.innerText('.me-txt'),/小米/);
    assert.deepEqual(await p.locator('.me-stats b').allTextContents(),['1','3','0']);
    await p.tap('.me-gold [data-bind]');
    await p.waitForSelector('#bind-code');
    await p.tap('[data-dismiss]');
    await p.waitForSelector('.sheet-wrap',{state:'detached'});
    await p.waitForFunction(()=>document.querySelector('#sync-status')?.textContent==='已同步');
    await p.tap('.tab[data-ch="home"]');
    await p.waitForSelector('.td-task');
    assert.equal(await p.locator('.td-task').count(),3);
    await p.tap('.tab[data-ch="plan"]');
    await p.waitForSelector('.pt2');
    assert.equal(await p.locator('[data-week]').count(),0);
    adjust(email,7);
    await p.reload();
    await p.waitForSelector('.td-card [data-bind]');
    assert.equal(await p.locator('.td-task').count(),0);
    assert.equal(await p.evaluate(()=>gameWords().words.length>0),true);
    await p.tap('.tab[data-ch="plan"]');
    await p.waitForSelector('.pw');
    assert.equal(await p.locator('.pt2').count(),0);
    await p.tap('.td-card [data-bind]');
    await p.fill('#bind-code input',code);
    await p.tap('#bind-code button');
    await p.waitForSelector('.td-card');
    await p.waitForSelector('.td-task');
    assert.equal(await p.evaluate(()=>planPos().ws.length),52);
    assert.equal(await p.evaluate(()=>planPos().weekN),2);
    await p.evaluate(async()=>{
      settings.kid=true;
      saveJSON('settings',settings);
      await store.flush();
    });
    await p.reload();
    await p.waitForSelector('[data-kid-exit]');
    const q=await login();
    assert.equal(await q.evaluate(()=>settings.kid || settings.elder),false);
    assert.match(await q.innerText('.me'),/全部服务可用/);
    assert.deepEqual(await q.evaluate(()=>[months,profile.name,settings.limit,settings.pin,checks()['2025-02-01']]),[26,'小米',15,'',[0,1,2]]);
    assert.ok(await p.evaluate(()=>{
      store.set('profile',JSON.stringify({...profile,name:'云端昵称'}));
      store.set('kid-months','27');
      return store.flush();
    }));
    assert.equal(await q.evaluate(()=>{
      store.set('profile',JSON.stringify({...profile,name:'本机昵称'}));
      saveJSON('settings',{...settings,limit:30});
      return store.flush();
    }),false);
    await q.reload();
    await q.tap('.tab[data-ch="me"]');
    await q.tap('#sync-status');
    await q.waitForSelector('.sync-review');
    assert.match(await q.innerText('.sync-review'),/云端昵称/);
    assert.match(await q.innerText('.sync-review'),/本机昵称/);
    assert.equal(await q.locator('.sync-review fieldset').count(),1);
    await q.check('.sync-review input[value="0"]');
    await p.evaluate(()=>{store.set('kid-months','28');return store.flush();});
    await q.tap('.sync-review button');
    await q.waitForSelector('.sheet-wrap:not(.closing) .sync-review input:not(:checked)[value="0"]');
    await q.check('.sheet-wrap:not(.closing) .sync-review input[value="0"]');
    await q.route('**/sync',r=>r.abort());
    await q.tap('.sheet-wrap:not(.closing) .sync-review button');
    await q.waitForSelector('.sync-review [role=status]:has-text("未能确认保存")');
    assert.ok(await q.isChecked('.sync-review input[value="0"]'));
    await q.unroute('**/sync');
    await Promise.all([q.waitForEvent('load'),q.tap('.sheet-wrap:not(.closing) .sync-review button')]);
    assert.deepEqual(await q.evaluate(()=>[profile.name,months,settings.limit]),['本机昵称',28,30]);
    await q.tap('.tab[data-ch="me"]');
    console.log(engine.name(),'PASS resolve conflict, preserve edits across reload and reject stale resolution');
    await q.tap('[data-preferences]');
    const dismiss=async()=>{await q.tap('.sheet-wrap:not(.closing) [data-dismiss]');await q.waitForSelector('.sheet-wrap',{state:'detached'});};
    await q.tap('[data-account]');
    await q.tap('[data-devices]');
    await q.waitForSelector('[data-revoke="others"]');
    await q.waitForTimeout(450);
    if (process.env.SHOT) await q.screenshot({path:'../scratch/devices.png'});
    await q.tap('[data-revoke="others"]');
    await q.waitForSelector('[data-revoke]',{state:'detached'});
    await q.waitForSelector('.session-time');
    await dismiss();
    await q.tap('[data-account]');
    await q.tap('[data-password]');
    await q.fill('[name=current]',pass);
    await q.fill('[name=next]','better-test-pass');
    await q.fill('[name=repeat]','better-test-pass');
    await q.tap('.pw-change button');
    await q.waitForSelector('.sheet-wrap',{state:'detached'});
    await q.tap('[data-privacy]');
    await q.waitForSelector('[data-sync]');
    await q.tap('[data-dismiss]');
    await q.waitForSelector('.sheet-wrap',{state:'detached'});
    await q.tap('[data-leave="logout"]');
    await q.tap('[data-dismiss]');
    await q.waitForSelector('.sheet-wrap',{state:'detached'});
    await q.route('**/sync',r=>r.abort());
    await q.evaluate(()=>store.set('profile',JSON.stringify({...profile,name:'小米测试'})));
    await q.tap('[data-leave="switch"]');
    await q.tap('form[action="/logout?next=switch"] button');
    await q.waitForSelector('.sheet [role="status"]:not(:empty)');
    assert.match(await q.innerText('.sheet [role="status"]'),/尚未完成同步/);
    await q.unroute('**/sync');
    await q.tap('form[action="/logout?next=switch"] button');
    await q.waitForURL('**/?auth=login');
    await q.tap('.saved a');
    await q.waitForURL('**/?auth=login&pick=0');
    assert.equal(await q.inputValue('[name=email]'),email);
    assert.equal(await q.inputValue('[name=pass]'),'');
    await q.tap('.forget');
    await q.waitForURL('**/?auth=login');
    assert.equal(await q.locator('.saved a').count(),0);
    await q.fill('[name=email]','b@example.invalid');
    await q.fill('[name=pass]',pass);
    await q.tap('section button');
    await q.waitForSelector('.tab[data-ch="me"]');
    assert.ok(!['小米','小米测试'].includes(await q.evaluate(()=>profile.name)));
    console.log(engine.name(),'PASS switching, migration, bind, second device, local PIN');
  } finally {await browser.close();}
 }
 } finally { server.close(); }
}
