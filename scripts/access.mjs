// node scripts/access.mjs issue [preview] 或 node scripts/access.mjs revoke 编号
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../_worker.js',import.meta.url);
const source = readFileSync(file,'utf8');
const record = /^const grants = (\{[\s\S]*?\});/;
const grants = JSON.parse(source.match(record)[1]);
const hash = s => createHash('sha256').update(s).digest('hex');
const [op,arg] = process.argv.slice(2);
if (op === 'issue' && (!arg || arg === 'preview')) {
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
