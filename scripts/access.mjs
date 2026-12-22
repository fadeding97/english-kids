// node scripts/access.mjs issue [preview] 或 node scripts/access.mjs revoke 编号
import { randomBytes, createHash, createHmac, pbkdf2Sync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../_worker.js',import.meta.url);
const source = readFileSync(file,'utf8');
const record = /^const grants = (\{[\s\S]*?\});/;
const grants = JSON.parse(source.match(record)[1]);
const hash = s => createHash('sha256').update(s).digest('hex');
const [op,arg] = process.argv.slice(2);
if (op === 'owner' && arg === 'preview') {
  if (grants.owner) throw Error('管理员已存在');
  const password = randomBytes(18).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const token = pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
  grants.owner = {digest:hash(token),preview:true,salt};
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
