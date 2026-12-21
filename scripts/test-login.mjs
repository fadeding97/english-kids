// 测试使用临时授权码，独立于实际授权清单。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = mkdtempSync(join(tmpdir(),'jiujiu-login-'));
try {
  mkdirSync(join(root,'scripts'));
  mkdirSync(join(root,'functions'));
  for (const path of ['scripts/access.mjs','functions/_middleware.js']) copyFileSync(path,join(root,path));
  writeFileSync(join(root,'access.json'),'{}');
  const admin = (...args) => execFileSync(process.execPath,['scripts/access.mjs',...args],{cwd:root,encoding:'utf8'}).trim().split(' ');
  const [id,code] = admin('issue','preview'), [,prod] = admin('issue');
  assert.notEqual(code,prod);
  assert.ok(!readFileSync(join(root,'access.json'),'utf8').includes(code));
  let {onRequest} = await import(pathToFileURL(join(root,'functions/_middleware.js')));
  const test = 'https://fix-mobile-bugs.jiujiu-english.pages.dev', live = 'https://jiujiu-english.pages.dev';
  function call(path, {value,cookie='',host=test,origin=host}={}) {
    const request = new Request(host+path, {headers:{cookie,origin},method:value?'POST':'GET',
      body:value ? new URLSearchParams({code:value}) : undefined});
    return onRequest({request,next:()=>new Response('protected')});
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
  admin('revoke',id);
  // 重新载入部署后的清单。
  copyFileSync(join(root,'access.json'),join(root,'revoked.json'));
  const source = readFileSync(join(root,'functions/_middleware.js'),'utf8').replace('../access.json','../revoked.json');
  writeFileSync(join(root,'functions/new.js'),source);
  ({onRequest} = await import(pathToFileURL(join(root,'functions/new.js'))));
  assert.equal((await call('/session',{cookie})).status,401);
  assert.equal((await call('/',{value:code})).status,401);
  console.log('PASS issue, login, preview isolation, cookie, deep link, logout, revoke');
} finally { rmSync(root,{recursive:true,force:true}); }
