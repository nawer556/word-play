const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function fixture(file) {
  let now = 0;
  const nodes = new Map();
  const node = key => {
    if (!nodes.has(key)) nodes.set(key, {value:'', dataset:{}, children:[],
      addEventListener(type, fn) { (this.events[type] ||= []).push(fn); }, events:{},
      append(){}, setAttribute(){}, focus(){}, replaceChildren(...items){this.children=items}});
    return nodes.get(key);
  };
  const ctx = vm.createContext({words:['年夜飯'], passages:[['文章','你好世界']],
    document:{hidden:true,querySelector:node, querySelectorAll:()=>[], createElement:()=>node(Symbol()), addEventListener(){}},
    window:{addEventListener(){}}, performance:{now:()=>now}, localStorage:{getItem(){return null},setItem(){}},
    setupPlayer(){}, clearResult(){}, setInterval(){}, clearInterval(){}, clearTimeout(){}});
  vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
  const run = s => vm.runInContext(s,ctx);
  run('reset()');
  return {run, node, time:t=>now=t,
    event(type,props={}) {for (const fn of node('#entry').events[type]||[]) fn({isTrusted:true,...props});},
    flagged:()=>run('abnormalTyping')};
}
const file = process.argv[2] || __dirname+'/../docs/practice.js';
let total=0;
function test(name,fn){fn(fixture(file)); console.log('PASS '+name);total++;}
test('45 chars/min through IME with an untrusted compatibility event', f=>{
  for(let i=0;i<15;i++){
    f.time(i*4000);f.event('compositionstart');
    f.node('#entry').value='ㄋㄧ';f.event('input',{isComposing:true});
    f.time(i*4000+3000);f.node('#entry').value='年夜飯';f.event('compositionend',{isTrusted:false});
    f.event('input',{isTrusted:false});
    f.node('#wordExercise form').onsubmit({preventDefault(){}});
  }
  assert.equal(f.flagged(),false);assert.equal(f.run('correct'),45);
});
test('late IME commit before final input event',f=>{
  f.event('compositionstart');f.time(3000);f.node('#entry').value='年夜';f.event('compositionend');
  f.node('#entry').value='年夜飯';f.node('#wordExercise form').onsubmit({preventDefault(){}});
  assert.equal(f.flagged(),false);assert.equal(f.run('correct'),3);
  f.event('input');assert.equal(f.flagged(),false);
});
test('long normal composition receives its elapsed-time allowance',f=>{
  f.event('compositionstart');f.time(10000);f.node('#entry').value='字'.repeat(80);f.event('compositionend');
  assert.equal(f.flagged(),false);
});
test('short passage reconciliation and edits',f=>{
  f.run("mode='article';reset()");f.time(3000);
  f.node('#draft').value='你好';f.run('checkUnobservedText(draft)');
  f.time(5000);f.node('#draft').value='您好世界';f.run('checkUnobservedText(draft)');
  assert.equal(f.flagged(),false);
});
test('instant 100-character insertion still fails',f=>{
  f.node('#entry').value='字'.repeat(100);f.event('input',{isTrusted:false});assert.equal(f.flagged(),true);
});
test('unobserved bulk insertion still fails',f=>{
  f.node('#entry').value='字'.repeat(100);f.run('checkUnobservedText(entry)');assert.equal(f.flagged(),true);
});
test('paste is prevented and escaped paste disqualifies',f=>{
  let prevented=false;f.event('paste',{cancelable:true,preventDefault(){prevented=true}});assert.ok(prevented);
  f.node('#entry').value='年夜飯';f.event('input',{inputType:'insertFromPaste'});
  assert.equal(f.node('#entry').value,'');assert.equal(f.run('blockedInputEscaped'),true);
});
test('rank speed cap retained; restart clears flags',f=>{
  assert.equal(f.run('exceedsRankSpeed(45,60)'),false);
  assert.equal(f.run('exceedsRankSpeed(301,60)'),true);
  f.run('abnormalTyping=true;reset()');assert.equal(f.flagged(),false);
});
console.log(total+' regression checks passed');
