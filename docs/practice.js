'use strict';
const $ = selector => document.querySelector(selector);
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const entry = $('#entry');
const draft = $('#draft');
const wordBank = [...new Set(words)];
const articles = new Map(passages);
const listeningBook = new Map(passages);
const sets = typeof lessons === 'undefined' ? {} : lessons;
const dailySet = typeof everydaySet === 'undefined' ? new Set(words) : everydaySet;
const picker = $('#collection');
const grade = $('#grade');
const schoolTitles = Object.values(sets).flat().map(([title])=>title);
const articleId = title => {
  const i = [...articles.keys()].indexOf(title);
  return i >= 300 ? i + 80 : i;
};
const memory = new Map();
$('#bankInfo').textContent = '共 ' + wordBank.length.toLocaleString('zh-TW') + ' 個詞語、' +
  articles.size.toLocaleString('zh-TW') + ' 篇白話短文、' + listeningBook.size + ' 篇聽寫（共用篇目）。';

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? memory.get(key); }
  catch { return memory.get(key); }
}
function save(key, value) {
  memory.set(key, value);
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// Draw unseen items throughout a cycle. Keep the preceding half-bank out
// of early draws when a new cycle begins, including after page reloads.
function draw(kind, pool) {
  const key = 'zike.deck.' + kind;
  const saved = read(key) || {};
  const seen = new Set(Array.isArray(saved.seen) ? saved.seen : []);
  const recent = Array.isArray(saved.recent) ? saved.recent : [];
  let choices = pool.filter(item => !seen.has(item));
  if (!choices.length) {
    seen.clear();
    choices = pool;
  }
  const recentSet = new Set(recent);
  const older = choices.filter(item => !recentSet.has(item));
  const eligible = older.length ? older : choices;
  const item = eligible[Math.floor(Math.random() * eligible.length)];
  seen.add(item);
  save(key, { seen: [...seen], recent: [...recent, item].slice(-Math.floor(pool.length / 2)) });
  return item;
}

// Align the draft to the nearest reference prefix during typing. On submission
// align to the whole passage so omitted, extra and replaced characters count.
function compare(target, typed, complete) {
  const n = target.length, m = typed.length;
  const distance = Array.from({length: m + 1}, () => new Uint16Array(n + 1));
  for (let j = 0; j <= n; j++) distance[0][j] = j;
  for (let i = 1; i <= m; i++) {
    distance[i][0] = i;
    for (let j = 1; j <= n; j++) {
      distance[i][j] = Math.min(distance[i-1][j]+1, distance[i][j-1]+1,
        distance[i-1][j-1] + Number(typed[i-1] !== target[j-1]));
    }
  }
  let last = n;
  if (!complete) {
    last = Math.min(m,n);
    for (let j = 0; j <= n; j++) {
      if (distance[m][j] < distance[m][last]) last = j;
    }
  }
  const marks = Array(n).fill('');
  const steps = [];
  let i = m, j = last, good = 0;
  while (i || j) {
    const same = i && j && typed[i-1] === target[j-1];
    if (i && j && distance[i][j] === distance[i-1][j-1] + Number(!same)) {
      steps.push({index:i-1, matched:Boolean(same)});
      marks[--j] = same ? 'matched' : 'missed';
      if (same) good++;
      i--;
    } else if (j && distance[i][j] === distance[i][j-1]+1) {
      steps.push({index:i, matched:false});
      marks[--j] = 'missed';
    } else { steps.push({index:--i, matched:false}); }
  }
  if (!complete && last < n) marks[last] = 'cursor';
  return {good, errors: distance[m][last], marks, steps:steps.reverse()};
}


let spoken = null;
function stopReading() {
  if (!spoken) return;
  spoken = null;
  window.speechSynthesis.cancel();
}
function playReading() {
  stopReading();
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) {
    $('#audioState').textContent = '這個瀏覽器無法朗讀，請使用支援中文朗讀的瀏覽器。';
    return;
  }
  const text = listeningBook.get($('#articleTitle').textContent);
  const lines = text.match(/[^。！？；]+[。！？；]?/gu) || [text];
  const voices = synth.getVoices();
  const voice = voices.find(v=>/^zh[-_]TW/i.test(v.lang)) || voices.find(v=>/^(zh|cmn)/i.test(v.lang) && !/HK|yue/i.test(v.lang));
  function readLine(i) {
    const line = new SpeechSynthesisUtterance(lines[i]);
    spoken = line;
    if (voice) line.voice = voice;
    line.lang = voice?.lang || 'zh-TW';
    line.rate = 0.86;
    line.onend = () => {
      if (spoken !== line) return;
      if (i+1 < lines.length) readLine(i+1);
      else {spoken=null; $('#audioState').textContent='播放完畢，可以再聽一次。';}
    };
    line.onerror = () => {
      if (spoken !== line) return;
      spoken=null;
      $('#audioState').textContent='朗讀失敗，請確認裝置已安裝中文語音，再重新播放。';
    };
    synth.speak(line);
  }
  $('#audioState').textContent='正在朗讀…';
  readLine(0);
}
const listenChars = value => [...value.replace(/[\p{P}\s]/gu,'')];
$('#playReading').onclick = playReading;
$('#stopReading').onclick = ()=>{ stopReading(); $('#audioState').textContent='已停止，可從頭重播。'; };
window.addEventListener('pagehide',stopReading);

let mode = ['article','listen'].includes(read('zike.mode')) ? read('zike.mode') : 'word';
let minutes = 1, question, reference, startTime, timer, correct, wrong, chars, finished, composing;
let answered, streak, lastDraft;
let blockedInputEscaped = false;
let abnormalTyping = false;
let unverifiedInput = false;
let trustedComposition, lastInputAction, unsupportedChanges, confirmedChanges;
const practiceOnly = '無法確認為手動輸入，本輪可繼續練習，成績不列入排行榜。';
function resetAnswerEvidence() {
  trustedComposition = false;
  lastInputAction = -Infinity;
  unsupportedChanges = confirmedChanges = 0;
}
// A native IME can finish via a compatibility event, then adjust the final
// text again before submit. Keep the evidence local to this answer.
function checkInputSource(event) {
  const now = performance.now();
  if (event?.isTrusted || trustedComposition || now - lastInputAction < 1000) {
    confirmedChanges++;
  } else {
    unsupportedChanges++;
  }
  lastInputAction = -Infinity;
}
function verifyAnswer(field) {
  checkUnobservedText(field);
  if (mode === 'listen') return;
  // Tolerate an isolated compatibility edit alongside real typing.
  if (!confirmedChanges || unsupportedChanges >= 2) unverifiedInput = true;
}
// One sample per committed insertion, never the physical key or IME draft.
let rhythm, pendingKey, pendingIME;
let typingBudget, observedText, compositionStartedAt;
function addedCharacters(previous,current){
  const a=[...previous],b=[...current];
  let left=0,right=0;
  while(left<a.length&&left<b.length&&a[left]===b[left]) left++;
  while(right<a.length-left&&right<b.length-left&&a[a.length-1-right]===b[b.length-1-right]) right++;
  return b.length-left-right;
}
function consumeTypingBudget(state, count, now, compositionMs=0){
  const rate=10, capacity=32;
  const dt=Math.max(0,now-state.at)/1000;
  const extra=Math.max(0,compositionMs/1000*rate-capacity);
  const available=Math.min(capacity,state.tokens+rate*dt)+extra;
  return {at:now,tokens:Math.min(capacity,Math.max(0,available-count)),flagged:count>available+1e-6};
}
function exceedsRankSpeed(chars,duration){
  return !Number.isFinite(duration)||duration<=0||chars*60>280*duration;
}
function observeCommittedText(field, event, compositionMs=0) {
  if (finished || mode === 'listen' || field !== (mode === 'word' ? entry : draft)) return;
  const count = addedCharacters(observedText, field.value);
  observedText = field.value;
  if (!count) return;
  typingBudget = consumeTypingBudget(typingBudget, count, performance.now(), compositionMs);
  const source = (event?.isTrusted ? 1 : 0) | (pendingKey ? 2 : 0) |
    (trustedComposition || pendingIME ? 4 : 0);
  if (startTime!==null && rhythm.length<2048) {
    rhythm.push([Math.round(elapsed()/10),count,source]);
  }
  pendingKey = pendingIME = false;
  checkInputSource(event);
  if (typingBudget.flagged) {
    abnormalTyping = true;
    $('#status').textContent = '偵測到異常輸入，本輪仍可練習，但不列入排行榜。';
  }
}
function checkUnobservedText(field) {
  // An IME may update the committed value after compositionend, before its
  // final input event. Reconcile that text through the same speed budget;
  // do not disqualify an entire round solely for an event-order mismatch.
  if (field.value !== observedText && !composing) observeCommittedText(field);
}
let engineContext;
let engineBuffers;
let rewardLevel = 0;
// Each tier may sound only on its first activation in a round.
const soundedLevels = new Set();
let passVersion = 0;
let passAnimation;
let passSound;
let replayTimer;
const passDuration = 3000;
const engineDuration = 1500;
const engineVolume = 0.5;
const replayDelay = 5000;
function prepareEngineAudio() {
  const EngineContext = window.AudioContext || window.webkitAudioContext;
  if (!EngineContext) return;
  try {
    engineContext ??= new EngineContext();
    engineBuffers ??= [1,2,3].map(level => {
      const encoded = document.getElementById('engine-'+level).src.split(',')[1];
      const bytes = Uint8Array.from(atob(encoded), ch=>ch.charCodeAt(0));
      return engineContext.decodeAudioData(bytes.buffer).catch(()=>null);
    });
    if (engineContext.state === 'suspended') engineContext.resume().catch(()=>{});
  } catch {}
}
for (const gesture of ['pointerdown','keydown']) {
  document.addEventListener(gesture, prepareEngineAudio, {capture:true, passive:true});
}
function stopPass() {
  passVersion++;
  clearTimeout(replayTimer);
  passAnimation?.cancel();
  passAnimation = null;
  // Also cancel a sound scheduled for later in the current pass.
  if (passSound) {
    try { passSound.stop(); } catch {}
    passSound = null;
  }
  for (const photo of $('.raceway').children) photo.hidden = true;
}

function startEngine(buffer, delayMs = 0) {
  if (!buffer || engineContext?.state !== 'running') return;
  const source = engineContext.createBufferSource();
  const gain = engineContext.createGain();
  // The embedded recordings are loudness-matched offline (~-12 LUFS).
  gain.gain.value = engineVolume;
  source.buffer = buffer;
  source.connect(gain).connect(engineContext.destination);
  source.onended = () => {
    if (passSound === source) passSound = null;
    source.disconnect();
    gain.disconnect();
  };
  source.start(engineContext.currentTime + Math.max(0, delayMs) / 1000, 0,
    Math.min(buffer.duration, engineDuration / 1000));
  passSound = source;
}

async function runPass(withSound = false) {
  const version = passVersion;
  if (!rewardLevel || document.hidden) return;
  const level = rewardLevel;
  const photo = $('.reward-photo[data-level="' + level + '"]');
  const [buffer] = await Promise.all([
    withSound ? engineBuffers?.[level - 1] : null,
    photo.decode().catch(() => {})
  ]);
  requestAnimationFrame(() => {
    if (version !== passVersion || document.hidden) return;
    const frames = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? [{left:'50%', transform:'translate(-50%, -50%)'}, {left:'50%', transform:'translate(-50%, -50%)'}]
      : [{left:'100%', transform:'translate(0, -50%)'}, {left:'0%', transform:'translate(-100%, -50%)'}];
    photo.hidden = false;
    passAnimation = photo.animate(frames, {duration:passDuration, fill:'both'});
    passAnimation.startTime = document.timeline.currentTime;
    // Start the engine with the first visible animation frame.
    startEngine(buffer);
    passAnimation.onfinish = () => {
      if (version !== passVersion) return;
      photo.hidden = true;
      passAnimation.cancel();
      passAnimation = null;
      replayTimer = setTimeout(runPass, replayDelay);
    };
  });
}

function displayReward(level) {
  if (level === rewardLevel) {
    $('#practice').dataset.tier = String(level);
    return;
  }
  // One current tier controls the vehicle, input, button and flames.
  // Stop the moving photo, replay timer and pending/playing audio immediately.
  stopPass();
  rewardLevel = level;
  $('#practice').dataset.tier = String(level);
  if (level) {
    const first = !soundedLevels.has(level);
    soundedLevels.add(level);
    runPass(first);
  }
}
document.addEventListener('visibilitychange', () => {
  stopPass();
  if (!document.hidden && rewardLevel) runPass();
});
window.addEventListener('pagehide', stopPass);
function countStreak(steps) {
  for (const step of steps) {
    if (step.matched) streak++;
    else {
      streak = 0;
      displayReward(0);
    }
  }
  // Only the CURRENT consecutive correct count matters, never a round's peak.
  displayReward(Math.min(3, Math.floor(streak / 10)));
}
const timeButtons = [1,2,3].map(n => {
  const button = document.createElement('button');
  button.textContent = n+' 分鐘';
  button.onclick = () => { minutes = n; reset(); entry.focus(); };
  $('.times').append(button);
  return button;
});
const elapsed = () => startTime === null ? 0 : Math.max(0, performance.now()-startTime);
function updateStats(good, bad) {
  $('#good').textContent = good;
  $('#bad').textContent = bad;
  $('#rate').textContent = good+bad ? Math.round(good*100/(good+bad))+'%' : '—';
}
// Commit to the local random deck on the first keystroke. Only count
// questions actually shown towards the player's cross-round history.
let wordPlan;
function refreshBankHint(){
  if (mode==='listen') return;
  if (mode==='word' && !dailyOnly()) {
    // Keep the displayed first question, but fill the rest from the expanded bank.
    const plan=planWords(), first=wordPlan.ids[0];
    wordPlan.ids=[first,...plan.ids.filter(id=>id!==first)].slice(0,minutes*256);
  }
  if ($('#status').textContent.startsWith('新題庫尚未')) {
    $('#status').textContent=mode==='word'?'開始輸入時計時，按 Enter 送出。':'從第一個字開始計時。1 小時內輸入整篇並交卷可參加短文榜，超時仍可練習。';
  }
  syncPicker();
}
const dailyOnly = () => picker.value === 'daily';
function selectTitles() {
  if (grade.value === 'school') return schoolTitles;
  if (Object.hasOwn(sets,grade.value)) return sets[grade.value].map(([title])=>title);
  return [...articles.keys()];
}
const deckKey=()=>dailyOnly()?'zike.deck.daily':'zike.deck.word';
picker.onchange=grade.onchange=()=>{
  save('zike.collection.'+mode, mode==='word'?picker.value:grade.value);
  reset();
  focusEntry();
};
function syncPicker() {
  picker.hidden=mode!=='word';
  grade.hidden=mode==='word';
  const choice=mode==='word'?picker:grade;
  choice.value=read('zike.collection.'+mode)||'all';
  if(!choice.value) choice.value='all';
  $('#collectionSize').textContent=mode==='word' ? (dailyOnly()?dailySet.size:(typeof expandedRanks!=='undefined'&&!expandedRanks?20000:wordBank.length)).toLocaleString('zh-TW')+' 個詞語' : selectTitles().length+' 篇';
}
function planWords() {
  const {seen=[],recent=[]}=read(deckKey())||{};
  const used=new Set(Array.isArray(seen)?seen:[]);
  const last=new Set(Array.isArray(recent)?recent:[]);
  const groups=[[],[],[],[]];
  const daily=dailyOnly();
  const expanded=typeof expandedRanks==='undefined'||expandedRanks;
  wordBank.forEach((word,i)=>{
    if (daily ? !dailySet.has(word) : (!expanded && i>=20000)) return;
    groups[(used.has(word)?2:0)+(last.has(word)?1:0)].push(i);
  });
  const ids=[];
  for (const group of groups) {
    while (group.length && ids.length<minutes*256) {
      const i=Math.floor(Math.random()*group.length);
      ids.push(group[i]);
      group[i]=group.at(-1);
      group.pop();
    }
  }
  return {ids,used,recent:Array.isArray(recent)?recent:[]};
}
function nextQuestion() {
  if (!answered || answered>=wordPlan.ids.length) wordPlan=planWords();
  const {ids,used,recent}=wordPlan;
  question=wordBank[ids[answered%ids.length]];
  if(used.has(question)) used.clear();
  used.add(question);
  recent.push(question);
  if(recent.length>(dailyOnly()?dailySet.size:(typeof expandedRanks!=='undefined'&&!expandedRanks?20000:wordBank.length))/2) recent.shift();
  save(deckKey(),{seen:[...used],recent});
  $('#word').textContent = question;
  $('#counter').textContent = '第 '+(answered+1)+' 題';
}
function renderArticle(complete = false) {
  const listening = mode === 'listen';
  const typed = listening ? listenChars(draft.value) : [...draft.value];
  const score = compare(reference, typed, complete);
  const committed = typed.join('');
  if (!complete && committed !== lastDraft) {
    const old = [...lastDraft];
    let prefix = 0;
    while (prefix < old.length && old[prefix] === typed[prefix]) prefix++;
    if (prefix < old.length) {
      streak = 0;
      displayReward(0);
    }
    let end = typed.length, oldEnd = old.length;
    while (end > prefix && oldEnd > prefix && typed[end-1] === old[oldEnd-1]) {end--; oldEnd--;}
    countStreak(score.steps.filter(step=>step.index>=prefix && step.index<end));
    lastDraft = committed;
  }
  if (!listening) score.marks.forEach((mark,i) => { $('#reference').children[i].className = mark; });
  $('#progress').textContent = '已輸入 '+typed.length+'／'+reference.length+' 字元';
  $('#submitArticle').disabled = composing || !typed.length;
  updateStats(score.good, score.errors);
  return score;
}
function newArticle() {
  const listening = mode === 'listen';
  const book = listening ? listeningBook : articles;
  const title = draw(grade.value==='all'?mode:mode+'.'+grade.value, selectTitles());
  reference = listening ? listenChars(book.get(title)) : [...book.get(title)];
  $('#articleTitle').textContent = title;
  $('#length').textContent = reference.length+(listening ? ' 字（不計標點）' : ' 字（含標點）');
  $('#reference').replaceChildren(...(listening ? [] : reference).map(c => {
    const span = document.createElement('span');
    span.textContent = c;
    return span;
  }));
  draft.maxLength = reference.length*2;
  renderArticle();
}
function finish() {
  if (finished) return;
  finished = true;
  stopCheckpoint();
  displayReward(0);
  clearInterval(timer);
  const article = mode !== 'word';
  const duration = article ? Math.max(1,elapsed()/1000) : minutes*60;
  let good = correct, errors = wrong;
  if (article) {
    const score = renderArticle(true);
    chars = good = score.good;
    errors = score.errors;
    $('#summary').textContent = '〈'+$('#articleTitle').textContent+'〉共 '+reference.length+
      ' 字元，正確 '+chars+'，錯、漏或多打 '+score.errors+'（含標點）。';
  } else {
    $('#summary').textContent = '共作答 '+answered+' 題，正確輸入 '+chars+' 個字。';
  }
  if (mode === 'listen') {
    stopReading();
    $('#summary').textContent='聽寫正確 '+good+' 字，錯、漏或多打 '+errors+' 字。';
    $('#answerReview').hidden=false;
    $('#answerText').textContent=listeningBook.get($('#articleTitle').textContent);
    $('#yourText').textContent=draft.value;
  } else if (blockedInputEscaped) {
    clearResult();
    $('#scoreState').textContent = '本輪偵測到貼上或拖入文字，成績不列入排行榜。';
  } else if (unverifiedInput) {
    clearResult();
    $('#scoreState').textContent = '無法確認為手動輸入，本輪成績未登錄。請重新開始練習。';
  } else if (exceedsRankSpeed(chars,duration)) {
    clearResult();
    $('#scoreState').textContent = '本輪超過排行榜每分鐘 280 字的上限，僅顯示練習結果。';
  } else if (abnormalTyping) {
    clearResult();
    $('#scoreState').textContent = '本輪輸入速度或輸入行為異常，成績不列入排行榜。可重新練習。';
  } else recordResult({mode, chars, good, errors, duration, minutes}, !article || [...draft.value].length >= reference.length);
  $('#speed').textContent = (Math.round(chars*600/duration)/10)+' 字／分鐘';
  $('#wordExercise').hidden = $('#articleExercise').hidden = true;
  $('.result').hidden = false;
  $('#restart').hidden = true;
  $('#again').textContent = article ? '練習下一篇' : '再練一次';
  $('#status').textContent = '本次練習已結束';
  timeButtons.forEach(b => b.disabled = false);
}
function tick() {
  const article = mode !== 'word';
  const sec = article ? Math.floor(elapsed()/1000) : Math.max(0, Math.ceil(minutes*60-elapsed()/1000));
  $('#clock').textContent = [Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':');
  if (!article && sec === 0) finish();
}
function start() {
  if (startTime !== null || finished) return;
  startTime = performance.now();
  timer = setInterval(tick,160);
  if (mode!=='listen') beginRank(mode,minutes,mode==='word' ? wordPlan.ids :
    [articleId($('#articleTitle').textContent)]);
  if (mode === 'word') {
    timeButtons.forEach(b=>b.disabled=true);
    $('#status').textContent = '選字完成後，按 Enter 送出。';
  }
}
function reset() {
  syncPicker();
  cancelRank();
  stopReading();
  clearResult();
  clearInterval(timer);
  startTime = null;
  answered = correct = wrong = chars = streak = 0;
  lastDraft = '';
  soundedLevels.clear();
  displayReward(0);
  composing = finished = false;
  blockedInputEscaped = false;
  abnormalTyping = false;
  unverifiedInput = false;
  resetAnswerEvidence();
  rhythm = [];
  pendingKey = pendingIME = false;
  typingBudget = {at:performance.now(),tokens:32};
  observedText = '';
  compositionStartedAt = null;
  entry.value = draft.value = '';
  const article = mode !== 'word';
  const labels = article ? ['已用時間','正確字元','錯誤字元'] : ['剩餘時間','正確字數','錯誤字數'];
  document.querySelectorAll('.stat label').forEach((el,i)=>{if (i<labels.length) el.textContent=labels[i];});
  modeButtons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
  timeButtons.forEach((b,i)=>{b.disabled=false;b.setAttribute('aria-pressed',minutes===i+1);});
  $('.times').hidden = article;
  $('#wordExercise').hidden = article;
  $('#articleExercise').hidden = !article;
  $('.result').hidden = true;
  $('#restart').hidden = false;
  $('#restart').textContent = article ? '換一篇' : '↻ 重新開始';
  $('#status').textContent = article ? '從第一個字開始計時。1 小時內輸入整篇並交卷可參加短文榜，超時仍可練習。' : '開始輸入時計時，按 Enter 送出。';
  const listening = mode === 'listen';
  $('#listenControls').hidden = !listening;
  $('#reference').hidden = listening;
  $('#answerReview').hidden = true;
  $('#viewRanks').hidden = listening;
  $('label[for="draft"]').textContent = listening ? '輸入聽到的內容' : '輸入短文（含標點）';
  draft.placeholder = listening ? '聽完後打出你聽到的內容。' : '照著上方短文輸入，完成後按「交卷」。';
  $('#audioState').textContent = '';
  if (listening) $('#status').textContent='可重複播放，交卷後核對原文。標點和空格不計分。';
  updateStats(0,0);
  if (article) newArticle(); else nextQuestion();
  if (mode!=='listen' && typeof expandedRanks!=='undefined' && !expandedRanks &&
      (article ? articleId($('#articleTitle').textContent)>=400 : dailyOnly())) {
    $('#status').textContent='新題庫尚未連上排名驗證，本輪可練習並查看分數。';
  }
  tick();
}
function focusEntry() { (mode!=='word' ? draft : entry).focus(); }
modeButtons.forEach(b=>b.onclick=()=>{
  if (mode === b.dataset.mode) return;
  mode = b.dataset.mode;
  save('zike.mode',mode);
  reset();
  if (mode !== 'listen') loadBoard(mode);
});
// Block insertion routes, not ordinary IME composition or multi-character commits.
function isBlockedInput(event) {
  return /^insertFrom(?:Paste|Drop|Yank)/i.test(event.inputType || '');
}
function rejectTransfer(event) {
  if (event.cancelable) event.preventDefault();
  $('#status').textContent = '練習區禁止貼上或拖入文字，請使用鍵盤輸入。';
}
for (const field of [entry,draft]) {
  field.addEventListener('paste', rejectTransfer);
  field.addEventListener('drop', rejectTransfer);
  field.addEventListener('dragover', event => {
    if (event.cancelable) event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
  });
  field.addEventListener('keydown', event => {
    if (event.isTrusted && !event.ctrlKey && !event.metaKey &&
        (event.key?.length === 1 || event.key === 'Process' || event.isComposing)) {
      pendingKey = true;
      lastInputAction = performance.now();
    }
  });
  field.addEventListener('beforeinput', event => {
    if (isBlockedInput(event)) return rejectTransfer(event);
    if (event.isTrusted && event.inputType?.startsWith('insert')) lastInputAction = performance.now();
  });
  field.addEventListener('compositionstart',event=>{
    trustedComposition = event.isTrusted;
    composing=true;
    compositionStartedAt=performance.now();
    start();
  });
  field.addEventListener('compositionend',event=>{
    const spent = compositionStartedAt === null ? 0 : Math.max(0,performance.now()-compositionStartedAt);
    compositionStartedAt=null;
    composing=false;
    pendingIME=trustedComposition;
    observeCommittedText(field,event,spent);
    if (trustedComposition || event.isTrusted) lastInputAction = performance.now();
    trustedComposition = false;
    if (field===draft && !finished) renderArticle();
  });
  field.addEventListener('input',event=>{
    // Some browsers expose insertion only as a non-cancelable input event.
    // Clear that insertion and disqualify this round rather than counting it.
    if (isBlockedInput(event)) {
      blockedInputEscaped = true;
      field.value = '';
      observedText = '';
      streak = 0;
      displayReward(0);
      if (field === draft && !finished) renderArticle();
      $('#status').textContent = '偵測到貼上或拖入文字，本輪不列入排行榜；可重新開始。';
      return;
    }
    if (field.value) start();
    if (!event.isComposing && !composing) observeCommittedText(field,event);
    if (field===draft && !event.isComposing && !composing && !finished) renderArticle();
  });
}
$('#wordExercise form').onsubmit = e=>{
  e.preventDefault();
  if (mode!=='word' || composing || finished || !entry.value.trim()) return;
  start(); tick();
  if (finished) return;
  verifyAnswer(entry);
  const score = compare([...question], [...entry.value.trim()], true);
  trackWord(entry.value.trim());
  pendingKey = pendingIME = false;
  answered++;
  correct += score.good;
  chars = correct;
  wrong += score.errors;
  countStreak(score.steps);
  $('#status').textContent = unverifiedInput ? practiceOnly : '「'+question+'」得 '+score.good+' 分。';
  entry.value='';
  observedText='';
  resetAnswerEvidence();
  updateStats(correct,wrong);
  nextQuestion();
  entry.focus();
};
$('#submitArticle').onclick=()=>{if (mode!=='word' && draft.value && !composing) {verifyAnswer(draft);tick();finish();}};
$('#restart').onclick=$('#again').onclick=()=>{reset();focusEntry();};
setupPlayer();
