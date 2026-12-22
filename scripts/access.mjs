// node scripts/access.mjs issue [preview] 或 node scripts/access.mjs revoke 编号
import { randomBytes, createHash, createHmac, pbkdf2Sync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../_worker.js',import.meta.url);
const source = readFileSync(file,'utf8');
const record = /^const grants = (\{[\s\S]*?\});/;
const grants = JSON.parse(source.match(record)[1]);
const hash = s => createHash('sha256').update(s).digest('hex');
const [op,arg] = process.argv.slice(2);
async function enableIssuing(token) {
  const pair = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const iv = randomBytes(12);
  const key = await crypto.subtle.importKey('raw',Buffer.from(token,'hex'),'AES-GCM',false,['wrapKey']);
  const box = await crypto.subtle.wrapKey('pkcs8',pair.privateKey,key,{name:'AES-GCM',iv});
  grants.owner.issuer = {iv:iv.toString('base64'),box:Buffer.from(box).toString('base64'),
    publicKey:await crypto.subtle.exportKey('jwk',pair.publicKey)};
}
if (op === 'enable-issuing') {
  if (!grants.owner || grants.owner.issuer) throw Error('需要未配置签发功能的管理员账号');
  const token = pbkdf2Sync(readFileSync(0,'utf8').trim(),grants.owner.salt,100000,32,'sha256').toString('hex');
  if (hash(token) !== grants.owner.digest) throw Error('密码错误');
  await enableIssuing(token);
  save();
} else if (op === 'owner' && arg === 'preview') {
  if (grants.owner) throw Error('管理员已存在');
  const password = randomBytes(18).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const token = pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
  grants.owner = {digest:hash(token),preview:true,salt};
  await enableIssuing(token);
  for (let i=1; i<=20; i++) {
    const id = 'P'+String(i).padStart(2,'0');
    const code = createHmac('sha256',token).update(id).digest('hex').slice(0,32).toUpperCase();
    grants[id] = {digest:hash(hash(code)),preview:true};
  }
  save();
  console.log(password);
} else if (op === 'issue' && (!arg || arg === 'preview')) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from(randomBytes(25), b => alphabet[b % 32]).join('');
  const id = randomBytes(8).toString('hex');
  grants[id] = { digest:hash(hash(code)), preview:arg === 'preview' };
  save();
  console.log(id,code.match(/.{5}/g).join('-'));
} else if (op === 'revoke' && Object.hasOwn(grants,arg)) {
  delete grants[arg];
  save();
} else throw Error('请使用 issue、issue preview 或 revoke 有效编号');
function save() {
  writeFileSync(file,source.replace(record,'const grants = '+JSON.stringify(grants,null,2)+';'));
}
