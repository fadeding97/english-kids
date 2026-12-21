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
  const test = 'https://fix-mobile-bugs.jiujiu-english.pages.dev', live = 'https://jiujiu-english.pages.dev';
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
  assert.equal((await call('/admin',{value:account,host:live})).status,401);
  assert.equal((await call('/admin',{value:{id:'P01'},cookie})).status,401);
  const ownerLogin = await call('/admin',{value:account});
  const ownerCookie = ownerLogin.headers.get('Set-Cookie').split(';')[0];
  const panel = await call('/admin',{cookie:ownerCookie,value:{id:'P01'}});
  const family = (await panel.text()).match(/readonly value="([^"]+)"/)[1];
  assert.equal((await call('/',{value:family})).status,303);
  admin('revoke',id);
  // 重新载入部署后的清单。
  worker = (await import(pathToFileURL(join(root,'_worker.js'))+'?revoked')).default;
  assert.equal((await call('/session',{cookie})).status,401);
  assert.equal((await call('/',{value:code})).status,401);
  console.log('PASS issue, login, preview isolation, cookie, deep link, logout, revoke');
} finally { rmSync(root,{recursive:true,force:true}); }
