// Regenerate the static, data-only answer key when the practice bank changes.
import {readFileSync, writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
const file = name => new URL('../docs/'+name, import.meta.url);
const daily = readFileSync(file('daily-words.js'),'utf8');
const base = readFileSync(file('bank.js'),'utf8');
const questions = runInNewContext(daily+'\n'+base+'\n;[[...new Set(words)],[...new Map(passages).values()]]');
const notices = daily.slice(0,daily.indexOf('const ')) + base.slice(0,base.indexOf('const words'));
const json = JSON.stringify({notices,word:questions[0],article:questions[1]});
const digest = createHash('sha256').update(json).digest('hex');
writeFileSync(file('answers-'+digest.slice(0,12)+'.json'),json);
console.log(digest,questions.map(a=>a.length));
