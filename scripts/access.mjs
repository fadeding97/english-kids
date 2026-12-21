// node scripts/access.mjs issue [preview] 或 node scripts/access.mjs revoke 编号
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../access.json',import.meta.url);
const grants = JSON.parse(readFileSync(file));
const hash = s => createHash('sha256').update(s).digest('hex');
const [op,arg] = process.argv.slice(2);
if (op === 'issue' && (!arg || arg === 'preview')) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from(randomBytes(25), b => alphabet[b % 32]).join('');
  const id = randomBytes(8).toString('hex');
  grants[id] = { digest:hash(hash(code)), preview:arg === 'preview' };
  writeFileSync(file,JSON.stringify(grants,null,2)+'\n');
  console.log(id,code.match(/.{5}/g).join('-'));
} else if (op === 'revoke' && Object.hasOwn(grants,arg)) {
  delete grants[arg];
  writeFileSync(file,JSON.stringify(grants,null,2)+'\n');
} else throw Error('请使用 issue、issue preview 或 revoke 有效编号');
