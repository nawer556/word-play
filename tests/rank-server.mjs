// Exercise the exact D1 SQL using an isolated in-memory SQLite database.
// Siteverify and time are local fixtures. No network calls or production scores.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import worker from '../backend/worker.mjs';
const read = f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const db = new DatabaseSync(':memory:');
for(const f of ['0001_typing_bests','0002_rank_runs']) db.exec(read('backend/migrations/'+f+'.sql'));
const DB = {
  prepare(sql) {
    const query=db.prepare(sql);
    return {bind(...values) {
      return {first:()=>query.get(...values),all:()=>({results:query.all(...values)}),run:()=>({meta:query.run(...values)})};
    }};
  },
  batch(stmts) {
    db.exec('BEGIN');
    try {const out=stmts.map(s=>s.run());db.exec('COMMIT');return out;}
    catch(err){db.exec('ROLLBACK');throw err;}
  }
};
const origin='https://nawer556.github.io';
const env={DB,ALLOWED_ORIGIN:origin,TURNSTILE_SECRET:'test-only'};
let now=Date.now(), proof;
Date.now=()=>now;
const data=read('docs/answers-f67f97221cc7.json');
const {word,article}=JSON.parse(data);
const client=runInNewContext(read('docs/daily-words.js')+'\n'+read('docs/bank.js')+'\nJSON.stringify([[...new Set(words)],[...new Map(passages).values()]])');
assert.equal(client,JSON.stringify([word,article]));
globalThis.fetch=async(url,options)=>{
  if(url===origin+'/word-play/answers-f67f97221cc7.json')return new Response(data);
  if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify' && options.body.get('secret')===env.TURNSTILE_SECRET) return Response.json(proof);
  throw new Error('unexpected request');
};
const call=async(path,body,from=origin)=>{
  const response=await worker.fetch(new Request('https://example.test/api/'+path,{
    method:body?'POST':'GET',headers:{origin:from,'content-type':'application/json'},body:body?JSON.stringify(body):undefined}),env);
  return {status:response.status,...await response.json()};
};
const board=()=>db.prepare('SELECT * FROM typing_bests').all();
const ids=Array.from({length:256},(_,i)=>i);
const opts={mode:'word',name:'玩家甲',minutes:1,ids};
const answers=word.slice(0,20);
const hash=async a=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a)))).toString('hex');
const post={name:'測試',mode:'word',minutes:1,chars:287,duration:60,good:287,errors:0};
assert.equal((await call('ranks',post)).status,405);
assert.equal((await call('ranks',{...post,chars:45,good:45})).status,405);
assert.equal((await call('start',opts,'https://example.test')).status,403);
assert.equal((await call('start',{...opts,chars:45})).status,400);
assert.equal((await call('finish',{id:crypto.randomUUID(),ids,answers})).status,410);
const {id}=await call('start',opts);
assert.ok(id);
const claim={id,token:'fixture'};
assert.equal((await call('claim',claim)).status,409);
const finish={id,ids,answers};
assert.equal((await call('finish',finish)).status,422);
now+=30000;
const mid={id,count:10,digest:await hash(answers.slice(0,10))};
assert.equal((await call('checkpoint',mid)).status,200);
now+=30000;
assert.equal((await call('finish',{...finish,chars:287})).status,400);
assert.equal((await call('finish',{...finish,ids:ids.toReversed()})).status,400);
assert.equal((await call('finish',{...finish,answers:answers.toReversed()})).status,422);
const sealed=await call('finish',finish);
assert.equal(sealed.speed10,answers.join('').length*10);
assert.equal((await call('finish',finish)).status,400);
const ok={hostname:'nawer556.github.io',action:'rank',cdata:id,success:true};
for(const invalid of [{success:false},{hostname:'example.test'},{action:'other'},{cdata:'other'}]){
  proof={...ok,...invalid};
  assert.equal((await call('claim',claim)).status,403);
}
assert.equal(board().length,0);
proof=ok;
const race=await Promise.all([call('claim',claim),call('claim',claim)]);
assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
assert.equal(board().length,1);
assert.equal((await call('ranks?mode=word'))[0].speed,sealed.speed10/10);
assert.equal((await call('claim',claim)).status,409);
console.log('PASS: legacy scores, forgery, timing, checkpoint integrity, Turnstile binding, one-time concurrency and replay');
let many=word.slice(0,256), total=0;
many=many.filter(s=>{if(total>=287)return false;total+=s.length;return true;});
many[many.length-1]=many.at(-1).slice(0,many.at(-1).length-(total-287));
assert.equal(many.join('').length,287);
const fast=(await call('start',opts)).id;
now+=30000;
const count=Math.floor(many.length/2);
await call('checkpoint',{id:fast,count,digest:await hash(many.slice(0,count))});
now+=30000;
assert.equal((await call('finish',{id:fast,ids,answers:many})).error,'speed');
assert.equal(board().length,1);
console.log('PASS: 287 correct characters in a timed 60s session rejected before ranking');
const art={...opts,mode:'article',ids:[0],minutes:0};
const articleId=(await call('start',art)).id;
now+=60000;
const submit={id:articleId,ids:[0],answers:[article[0]]};
assert.equal((await call('finish',{...submit,answers:['短']})).error,'incomplete');
assert.equal((await call('finish',submit)).speed10,article[0].length*10);
proof={...ok,cdata:articleId};
assert.equal((await call('claim',{...claim,id:articleId})).status,200);
const exp=(await call('start',art)).id;
now+=3600001;
assert.equal((await call('finish',{...submit,id:exp})).status,410);
assert.equal(board().length,2);
console.log('PASS: article completion, scoring, expiry and independent boards');
