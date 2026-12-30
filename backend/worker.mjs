const bankHash = '9f17eb81cba1317c0961bb0160fa08e89927064d183a04d8373e7a27d59a4de2';
const bankURL = 'https://nawer556.github.io/word-play/answers-' + bankHash.slice(0,12) + '.json';
const sitekey = '0x4AAAAAAGupsKyJJ9RAkmCO';
const maxCPM = 280;
const json = (body, status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail = (error, status=400) => json({error},status);
const encoder = new TextEncoder();
const validMode = mode => mode === 'word' || mode === 'article';
function exact(obj, keys) {
  const expected=keys.split(' ');
  return Object.keys(obj).length===expected.length && expected.every(k=>Object.hasOwn(obj,k));
}
async function hash(text) {
  const bytes = await crypto.subtle.digest('SHA-256',encoder.encode(text));
  return Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('');
}
let cachedBank;
async function bank() {
  if (cachedBank) return cachedBank;
  const response = await fetch(bankURL, {cf:{cacheEverything:true,cacheTtl:86400}});
  if (!response.ok) throw new Error('bank unavailable');
  const data = await response.text();
  if (await hash(data) !== bankHash) throw new Error('bank version');
  cachedBank = JSON.parse(data);
  return cachedBank;
}
// Mirror practice.js: minimum edit distance, diagonal before deletion on ties.
function compare(target, typed) {
  const a = [...target], b = [...typed], n = a.length, m = b.length;
  const d = Array.from({length:m+1},()=>new Uint16Array(n+1));
  for(let j=0;j<=n;j++) d[0][j]=j;
  for(let i=1;i<=m;i++){
    d[i][0]=i;
    for(let j=1;j<=n;j++) d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(b[i-1]!==a[j-1]));
  }
  let good=0, i=m, j=n;
  while(i && j){
    const same=b[i-1]===a[j-1];
    if (d[i][j]===d[i-1][j-1]+Number(!same)) { good+=Number(same); i--; j--; }
    else if(d[i][j]===d[i][j-1]+1) j--;
    else i--;
  }
  return {good,errors:d[m][n]};
}
function validDeck(mode,minutes,ids){
  const word = mode === 'word';
  return Array.isArray(ids) && ids.length === (word ? 256*minutes : 1)
    && ids.every(x=>Number.isInteger(x)&&x>=0&&(word ? x<20530 : x<300 || (x>=380 && x<490)))
    && new Set(ids).size===ids.length;
}
async function start(db,p,now) {
  if (!exact(p,'ids minutes mode name')) return fail('invalid');
  const {mode,minutes,ids}=p;
  const name = typeof p.name==='string' ? p.name.normalize('NFKC').trim() : '';
  if(!name || [...name].length>20 || /[\u0000-\u001f\u007f-\u009f]/u.test(name) ||
     !validMode(mode) || !(mode==='word'?[1,2,3]:[0]).includes(minutes) || !validDeck(mode,minutes,ids)) return fail('invalid');
  const id=crypto.randomUUID(), deck=await hash(JSON.stringify(ids));
  const expires=now+(minutes ? minutes*60000+15000 : 3600000);
  await db.batch([
    db.prepare('DELETE FROM rank_runs WHERE expires < ?').bind(now),
    db.prepare('INSERT INTO rank_runs (id,name,mode,minutes,deck,started,expires) VALUES (?,?,?,?,?,?,?)')
      .bind(id,name,mode,minutes,deck,now,expires)
  ]);
  return json({id});
}
async function checkpoint(db,p,run,now) {
  if(!exact(p,'count digest id') || run.mode!=='word' || run.phase!=='playing' ||
     !Number.isInteger(p.count) || p.count<0 || p.count>256*run.minutes ||
     typeof p.digest!=='string'|| !/^[0-9a-f]{64}$/.test(p.digest)) return fail('invalid');
  const fraction=(now-run.started)/(run.minutes*60000);
  if(fraction<0.25 || fraction>0.8) return fail('time',422);
  const result=await db.prepare("UPDATE rank_runs SET checkpoint=?,checkpoint_count=?,checkpoint_at=? WHERE id=? AND phase='playing' AND checkpoint IS NULL")
    .bind(p.digest,p.count,now,p.id).run();
  if(!result.meta.changes && (run.checkpoint!==p.digest || run.checkpoint_count!==p.count)) return fail('used',409);
  return json({ok:true});
}
// Samples are untrusted evidence, not an identity proof. Time is in 10 ms units.
// Flags indicate native commit, text key activity and native IME composition.
function assess(samples,cut,run,elapsed,answers) {
  const word=run.mode==='word';
  if(!Array.isArray(samples) || !samples.length || samples.length>2048 ||
    !Number.isInteger(cut) || cut<0 || cut>samples.length || (!word && cut!==0)) return 'evidence';
  let last=-1, inserted=0, noInput=0, unsupported=0, combined=0;
  const gaps=[];
  for (let i=0;i<samples.length;i++) {
    const item=samples[i];
    if(!Array.isArray(item) || item.length!==3 || !item.every(Number.isSafeInteger)) return 'evidence';
    const [t,n,flags]=item;
    if(t<0 || t<last || t*10>elapsed+3000 || n<1 || n>400 || flags<0 || flags>7) return 'evidence';
    if(word && (i<cut ? t*10>run.checkpoint_at-run.started+3000 :
       t*10<run.checkpoint_at-run.started-15000)) return 'evidence';
    if(i) gaps.push(t-last);
    last=t;
    inserted+=n;
    if(!(flags&6)) noInput++;
    if(!flags) unsupported++;
    if(n>1 && !(flags&4)) combined++;
  }
  if(inserted<answers.reduce((n,a)=>n+[...a].length,0) || (word && samples.length<answers.length)) return 'evidence';
  const size=samples.length;
  if(size<12) return null;
  gaps.sort((a,b)=>a-b);
  const median=gaps[Math.floor(gaps.length/2)];
  const regular=median>=4 && gaps.filter(x=>Math.abs(x-median)<=1).length>=0.9*gaps.length;
  const missing=noInput>=0.9*size;
  // Require corroboration. No keyboard alone is common on mobile. A steady
  // typist using a real IME, even with no mistakes, remains eligible.
  if((regular && (missing || combined>=0.9*size || unsupported>=3)) ||
     (unsupported>=0.5*size && missing)) return 'behavior';
  return null;
}
async function finish(db,p,run,now){
  if(!exact(p,'answers id ids samples cut') || run.phase!=='playing') return fail('invalid');
  const {ids,answers}=p;
  const word=run.mode==='word', elapsed=now-run.started, duration=word?run.minutes*60000:elapsed;
  if(!validDeck(run.mode,run.minutes,ids) || await hash(JSON.stringify(ids))!==run.deck ||
     !Array.isArray(answers) || !answers.length || answers.length>ids.length ||
     !answers.every(s=>typeof s==='string' && s.length>0 && s.length<=(word?80:200))) return fail('invalid');
  if(elapsed<1000 || (word && (elapsed<duration-2200 || elapsed>duration+12000))) return fail('time',422);
  const issue=assess(p.samples,p.cut,run,elapsed,answers);
  if(issue) return fail(issue,422);
  if(word && (!run.checkpoint || run.checkpoint_count>answers.length ||
      await hash(JSON.stringify([answers.slice(0,run.checkpoint_count),p.samples.slice(0,p.cut)]))!==run.checkpoint)) return fail('progress',422);
  const items=(await bank())[run.mode];
  let good=0, errors=0, mid=0;
  for (let i=0;i<answers.length;i++) {
    // IDs 300–379 belonged to removed works. Keep 380–399 stable for older clients.
    const target=items[!word && ids[i]>=380 ? ids[i]-80 : ids[i]];
    if(!word && [...answers[i]].length<[...target].length) return fail('incomplete');
    const score=compare(target,word?answers[i].trim():answers[i]);
    good+=score.good;
    errors+=score.errors;
    if(i<run.checkpoint_count) mid+=score.good;
  }
  if(!good || good*60000>maxCPM*duration) return fail('speed',422);
  if(word && (mid>12+(run.checkpoint_at-run.started)*0.006 ||
      good-mid>12+(now-run.checkpoint_at)*0.006)) return fail('progress',422);
  const speed10=Math.round(good*600000/duration);
  const accuracy=Math.round(100*good/(good+errors));
  const result=await db.prepare("UPDATE rank_runs SET phase='sealed',speed10=?,accuracy=?,expires=? WHERE id=? AND phase='playing' AND checkpoint IS ?")
    .bind(speed10,accuracy,now+300000,p.id,run.checkpoint).run();
  if(!result.meta.changes) return fail('used',409);
  return json({speed10,accuracy,sitekey});
}
async function claim(env,p,run,now) {
  if(!exact(p,'id token') || typeof p.token!=='string' || !p.token || p.token.length>2048) return fail('invalid');
  if(run.phase!=='sealed') return fail('used',409);
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:p.token})
  });
  if(!response.ok) return fail('verification-unavailable',503);
  const proof=await response.json();
  if(proof.success!==true || proof.hostname!==new URL(env.ALLOWED_ORIGIN).hostname ||
     proof.action!=='rank' || proof.cdata!==p.id) return fail('verification',403);
  // D1 batches are transactions. Only a sealed, unexpired run can win the race.
  const db=env.DB, t=Math.max(now,Date.now());
  const [,result]=await db.batch([
    db.prepare("INSERT INTO typing_bests (mode,name,speed10,accuracy) SELECT mode,name,speed10,accuracy FROM rank_runs WHERE id=? AND phase='sealed' AND expires>=? ON CONFLICT(mode,name) DO UPDATE SET speed10=excluded.speed10,accuracy=excluded.accuracy WHERE (excluded.speed10,excluded.accuracy)>(typing_bests.speed10,typing_bests.accuracy)").bind(p.id,t),
    db.prepare("UPDATE rank_runs SET phase='claimed' WHERE id=? AND phase='sealed' AND expires>=?").bind(p.id,t)
  ]);
  return result.meta.changes ? json({saved:true}) : fail('used',409);
}
async function handle(req,env,url,now){
  const path=url.pathname, db=env.DB;
  if(path==='/api/ranks'){
    if(req.method!=='GET') return fail('read-only',405);
    const mode=url.searchParams.get('mode');
    if(!validMode(mode)) return fail('mode');
    const rows=await db.prepare('SELECT name,speed10/10.0 AS speed,accuracy FROM typing_bests WHERE mode=? ORDER BY speed10 DESC,accuracy DESC,name LIMIT 10').bind(mode).all();
    return json(rows.results);
  }
  if(!['/api/start','/api/checkpoint','/api/finish','/api/claim'].includes(path)) return fail('not found',404);
  if(req.method!=='POST') return fail('method',405);
  if(req.headers.get('Origin')!==env.ALLOWED_ORIGIN) return fail('origin',403);
  if(!env.TURNSTILE_SECRET) return fail('not configured',503);
  if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return fail('content type',415);
  const limit = path==='/api/finish' ? 65536 : 8192;
  if(!req.body || Number(req.headers.get('content-length'))>limit) return fail('size',413);
  const reader=req.body.getReader(), decoder=new TextDecoder();
  let raw='', size=0;
  while(true) {
    const {done,value}=await reader.read();
    if(done) break;
    if((size+=value.byteLength)>limit) {await reader.cancel();return fail('size',413);}
    raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();
  let p;
  try {p=JSON.parse(raw);}catch{return fail('invalid');}
  if(!p || typeof p!=='object' || Array.isArray(p)) return fail('invalid');
  if(path==='/api/start') return start(db,p,now);
  if(typeof p.id!=='string' || !/^[a-f0-9-]{36}$/.test(p.id)) return fail('invalid');
  const run=await db.prepare('SELECT * FROM rank_runs WHERE id=? AND expires>=?').bind(p.id,now).first();
  if(!run) return fail('expired',410);
  if(path==='/api/checkpoint') return checkpoint(db,p,run,now);
  if(path==='/api/finish') return finish(db,p,run,now);
  return claim(env,p,run,now);
}
export default {
  async fetch(request,env) {
    const origin=request.headers.get('Origin');
    if(origin && origin!==env.ALLOWED_ORIGIN) return fail('origin',403);
    const cors={'X-Zike-Bank':bankHash.slice(0,12),'Access-Control-Expose-Headers':'X-Zike-Bank','Vary':'Origin','Access-Control-Allow-Origin':env.ALLOWED_ORIGIN};
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers:{...cors,
      'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'3600'}});
    let response;
    try {response=await handle(request,env,new URL(request.url),Date.now());}
    catch {response=fail('unavailable',503);}
    for(const [k,v] of Object.entries(cors)) response.headers.set(k,v);
    return response;
  }
};
