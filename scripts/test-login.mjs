// 测试使用临时授权码，独立于实际授权清单。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = mkdtempSync(join(tmpdir(),'jiujiu-login-'));
try {
  mkdirSync(join(root,'scripts'));
  for (const path of ['scripts/access.mjs','_worker.js']) copyFileSync(path,join(root,path));
  const admin = (...args) => execFileSync(process.execPath,['scripts/access.mjs',...args],{cwd:root,encoding:'utf8'}).trim().split(' ');
  admin('revoke','owner');
  const [password] = admin('owner','preview');
  const [id,code] = admin('issue','preview'), [,prod] = admin('issue');
  assert.notEqual(code,prod);
  assert.ok(!readFileSync(join(root,'_worker.js'),'utf8').includes(code));
  let {default:worker} = await import(pathToFileURL(join(root,'_worker.js')));
  const test = 'https://fix-mobile-bugs.jiujiu-english.pages.dev', live = 'https://yokids.cn';
  function call(path, {value,cookie='',host=test,origin=host}={}) {
    const request = new Request(host+path, {headers:{cookie,origin},method:value?'POST':'GET',
      body:value ? new URLSearchParams(typeof value === 'string' ? {code:value} : value) : undefined});
    return worker.fetch(request,{ASSETS:{fetch:()=>new Response('protected')}});
  }
  assert.match(await (await call('/')).text(),/家庭授权码/);
  assert.equal((await call('/data/plan.js')).status,401);
  assert.equal((await call('/',{value:'wrong'})).status,401);
  assert.equal((await call('/',{value:prod})).status,401);
  assert.equal((await call('/',{value:code,host:live})).status,401);
  assert.equal((await call('/',{value:prod,host:live})).status,303);
  for (const host of ['https://jiujiu-english.pages.dev','https://www.yokids.cn']) {
    const path = '/index.html?auth=login&next=%2F';
    const response = await call(path,{host});
    assert.equal(response.status,301);
    assert.equal(response.headers.get('Location'),live+path);
  }
  assert.equal((await call('/',{host:'https://other.yokids.cn'})).status,403);
  assert.equal((await call('/',{value:code,origin:'https://example.org'})).status,403);
  const result = await call('/?album=abc',{value:code.toLowerCase().replaceAll('-',' ')});
  assert.equal(result.status,303);
  assert.equal(result.headers.get('Location'),test+'/?album=abc');
  const header = result.headers.get('Set-Cookie'), cookie = header.split(';')[0];
  assert.match(header,/HttpOnly; Secure; SameSite=Lax; Max-Age=2592000/);
  assert.ok(!cookie.includes(code));
  assert.equal(await (await call('/data/plan.js',{cookie})).text(),'protected');
  assert.equal((await call('/session',{cookie})).status,204);
  assert.match((await call('/logout',{cookie,value:'logout'})).headers.get('Set-Cookie'),/Max-Age=0/);
  const account = {username:'admin',password};
  assert.equal((await call('/admin')).headers.get('Location'),'/');
  const liveLogin = await call('/',{value:account,host:live});
  assert.equal(liveLogin.status,303);
  const liveOwner = liveLogin.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await call('/session',{host:live,cookie:liveOwner})).headers.get('X-Role'),'admin');
  assert.equal((await call('/',{value:account,host:'https://other.example'})).status,403);
  const issueLive = async id => (await (await call('/issue',{host:live,cookie:liveOwner,value:{id}})).json()).code;
  const liveCode = await issueLive('');
  const liveFamily = await call('/',{host:live,value:liveCode});
  assert.equal(liveFamily.status,303);
  const liveGuest = liveFamily.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await call('/session',{cookie:liveGuest,host:live})).headers.get('X-Role'),'family');
  assert.equal((await call('/issue',{host:live,cookie:liveGuest,value:{id:''}})).status,403);
  assert.equal((await call('/',{value:liveCode})).status,401);
  for(let i=1;i<=20;i++) {
    const legacy = await issueLive('P'+String(i).padStart(2,'0'));
    assert.equal((await call('/',{host:live,value:legacy})).status,303);
  }
  assert.equal((await call('/issue',{value:{id:''},cookie})).status,403);
  const ownerLogin = await call('/',{value:account});
  const ownerCookie = ownerLogin.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await call('/session',{cookie:ownerCookie})).headers.get('X-Role'),'admin');
  const generate = async (id='') => (await (await call('/issue',{cookie:ownerCookie,value:{id}})).json()).code;
  const family = await generate();
  assert.notEqual(family,await generate());
  assert.equal((await call('/',{value:await generate('P01')})).status,303);
  const signIn = await call('/',{value:family});
  assert.equal(signIn.status,303);
  const guest = signIn.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await call('/session',{cookie:guest})).headers.get('X-Role'),'family');
  assert.equal((await call('/issue',{value:{id:'P01'},cookie:guest})).status,403);
  assert.equal((await call('/',{value:family,host:live})).status,401);
  assert.equal((await call('/',{value:family.slice(0,-5)+'!!!!!'})).status,401);
  admin('revoke',id);
  // 重新载入部署后的清单。
  worker = (await import(pathToFileURL(join(root,'_worker.js'))+'?revoked')).default;
  assert.equal((await call('/session',{cookie})).status,401);
  assert.equal((await call('/',{value:code})).status,401);
  console.log('PASS issue, login, preview isolation, cookie, deep link, logout, revoke');
} finally { rmSync(root,{recursive:true,force:true}); }
