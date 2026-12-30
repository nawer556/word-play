'use strict';
let playerName = '', boardMode = 'word', boardRequest = 0, submission = null;

const boardNames = {word:'詞語', article:'短文'};
const boardScope = '線上共用';
// Old Workers still accept the original IDs while the answer key is being deployed.
let expandedRanks = false;
let boardLoading = false;

async function api(path, options) {
  if (!RANK_API_ORIGIN) throw new Error('rank service not configured');
  const response = await fetch(new URL(path, RANK_API_ORIGIN), {cache:'no-store', signal:AbortSignal.timeout(12000), ...options});
  if (!response.ok) {
    const err = await response.json().catch(()=>({}));
    throw Object.assign(new Error(err.error || 'unavailable'), {status:response.status});
  }
  if (!expandedRanks && response.headers.get('X-Zike-Bank')==='9f17eb81cba1') {
    expandedRanks=true;
    if (playerName && !finished && startTime===null && typeof refreshBankHint==='function') refreshBankHint();
  }
  return response.json();
}
function postRank(path, data) {
  return api('/api/'+path, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
}

// Start the server clock without delaying the first keystroke. Retain only
// submitted answers, never raw keyboard events, IME drafts or corrections.
let rankRun;
function beginRank(mode,minutes,ids) {
  if (!RANK_API_ORIGIN) return;
  if(!expandedRanks && ids.some(i=>i>=(mode==='word'?20000:400))) return;
  const run = rankRun = {mode,ids,name:playerName,answers:[]};
  run.ready = postRank('start',{name:run.name,mode,ids,minutes:mode==='word'?minutes:0})
    .then(data=>data.id).catch(()=>null);
  if (mode==='word') {
    run.timer = setTimeout(()=>{
      run.cut = rhythm.length;
      run.progress = sendCheckpoint(run,run.answers.slice(),rhythm.slice()).catch(()=>false);
    },minutes*30000);
  }
}
async function sendCheckpoint(run,answers,samples) {
  const id = await run.ready;
  if (!id || run!==rankRun) return false;
  const bytes = new TextEncoder().encode(JSON.stringify([answers,samples]));
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  const digest = Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('');
  const body = {id,count:answers.length,digest};
  try { return (await postRank('checkpoint',body)).ok; }
  catch (err) {
    if (run!==rankRun || err.status<500) return false;
    return (await postRank('checkpoint',body)).ok;
  }
}
function trackWord(answer) { rankRun?.answers.push(answer); }
function stopCheckpoint() { clearTimeout(rankRun?.timer); }
function cancelRank() {
  stopCheckpoint();
  rankRun = null;
}
async function loadBoard(selected, quiet = false) {
  boardMode = selected;
  $('#rankingTitle').textContent = boardScope + ' · ' + boardNames[selected] + '前十名';
  const request = ++boardRequest;
  const table = $('.ranking table');
  boardLoading = true;
  if (!quiet) {
    table.hidden = true;
    $('#boardState').textContent = '載入共用排名中…';
  }
  $('#reloadBoard').hidden = false;
  document.querySelectorAll('[data-board]').forEach(b => b.setAttribute('aria-pressed', b.dataset.board === selected));
  try {
    if (!RANK_API_ORIGIN) {
      table.hidden = true;
      $('#ranks').replaceChildren();
      $('#boardState').textContent = '共用排行榜尚未啟用。請網站管理者設定排名服務；不會顯示本機排名。';
      return;
    }
    const rows = await api('/api/ranks?mode=' + selected);
    if (!Array.isArray(rows)) throw new Error('invalid ranking response');
    if (request !== boardRequest) return;
    const lines = rows.map((row, index) => {
      const tr = document.createElement('tr');
      if (row.name === playerName) tr.className = 'mine';
      for (const value of [index + 1, row.name, row.speed.toFixed(1), row.accuracy + '%']) {
        const td = tr.insertCell();
        td.textContent = value;
      }
      return tr;
    });
    $('#ranks').replaceChildren(...lines);
    table.hidden = !rows.length;
    $('#boardState').textContent = rows.length ? '' : '目前還沒有成績，完成一次練習就有機會上榜。';
    return rows;
  } catch {
    if (request !== boardRequest) return;
    table.hidden = true;
    $('#ranks').replaceChildren();
    $('#boardState').textContent = '共用排行榜暫時無法連線，請重新載入。';
  } finally {
    if (request === boardRequest) boardLoading = false;
  }
}
let verificationScript;
function loadVerification() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!verificationScript) {
    verificationScript = new Promise((resolve,reject)=>{
      const script = document.createElement('script');
      const fail = ()=>{
        clearTimeout(timeout);
        script.remove();
        reject(new Error('widget'));
      };
      const timeout = setTimeout(fail,15000);
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onerror = fail;
      script.onload = ()=>window.turnstile?.ready(()=>{
        clearTimeout(timeout);
        resolve(window.turnstile);
      });
      document.head.append(script);
    }).catch(err=>{verificationScript=null; throw err;});
  }
  return verificationScript;
}
function removeVerification(result) {
  if (result?.widget != null) {
    const id = result.widget;
    result.widget = null;
    window.turnstile?.remove(id);
  }
}
function clearResult() {
  const last = submission;
  submission = null;
  removeVerification(last);
  $('#scoreState').textContent = '';
  $('#retry').hidden = true;
}
function recordResult(score, completed) {
  clearResult();
  $('#viewRanks').textContent = '查看' + boardNames[score.mode] + '前十名';
  if (boardMode !== score.mode) loadBoard(score.mode);
  if (!completed || !score.chars) {
    $('#scoreState').textContent = completed ? '本次沒有正確字數，未列入排行榜。' : '輸入整篇短文後交卷，即可參與排名。';
    return;
  }
  if (!rankRun || rankRun.mode!==score.mode) {
    $('#scoreState').textContent = '未連上排行榜，本次只保留練習結果。';
    return;
  }
  submission = {samples:rhythm.slice(),run:rankRun, mode:score.mode, name:rankRun.name,
    answers:score.mode==='word'?rankRun.answers.slice():[draft.value]};
  sendResult(submission);
}
function submissionError(result,err) {
  if (result!==submission) return;
  removeVerification(result);
  const messages = {
    behavior:'這一輪的輸入節奏與操作紀錄有多項異常，僅保留練習結果。可重新練習。',
    evidence:'本輪輸入紀錄不完整，請重新整理網頁後再練習。',
    speed:'本輪超過排行榜每分鐘 280 字的上限，僅顯示練習結果。',
    time:'練習時間與伺服器紀錄不符，本輪未登錄。請重新練習。',
    expired:'本輪驗證時間已過，請重新練習。',
    progress:'無法核對練習進度，本輪未登錄。請確認網路連線後重新練習。',
    start:'開始練習時未連上排行榜，本輪未登錄。請確認網路連線後重新練習。',
    used:'這一輪已處理過，請查看排行榜。',
    invalid:'本輪資料無法核對，請重新整理網頁後再練習。',
    incomplete:'輸入整篇短文後交卷，即可參與排名。'
  };
  const retry = !Object.hasOwn(messages,err.message);
  $('#scoreState').textContent = retry ? (result.seal
    ? '人機驗證或連線未完成，請在交卷後 5 分鐘內重試。'
    : '暫時無法核對成績，請立即重試。') : messages[err.message];
  $('#retry').hidden = !retry;
}
async function sendResult(result) {
  $('#retry').hidden = true;
  $('#scoreState').textContent = '正在核對答案和練習時間…';
  try {
    const run = result.run;
    const id = await run.ready;
    if (!id) throw new Error('start');
    if (run.mode==='word' && !await run.progress) throw new Error('progress');
    if (result!==submission) return;
    if (!result.seal) {
      result.seal = await postRank('finish',{id,ids:run.ids,answers:result.answers,samples:result.samples,cut:run.cut??0});
      if (result!==submission) return;
      $('#speed').textContent = (result.seal.speed10/10)+' 字／分鐘';
    }
    $('#scoreState').textContent = '正在進行人機驗證，完成後會自動登錄成績。';
    const verifier = await loadVerification();
    if (result!==submission) return;
    let settled = false;
    const fail = ()=>{
      if (!settled) {
        settled = true;
        submissionError(result,new Error('widget'));
      }
      return true;
    };
    result.widget = verifier.render($('#rankCheck'),{
      sitekey:result.seal.sitekey, action:'rank', cData:id, size:'flexible',
      retry:'never', 'error-callback':fail, 'expired-callback':fail, 'timeout-callback':fail,
      callback:token=>{
        if (settled || result!==submission) return;
        settled = true;
        claimResult(result,id,token);
      }
    });
  } catch (err) { submissionError(result,err); }
}
async function claimResult(result,id,token) {
  $('#scoreState').textContent = '正在登錄成績…';
  try {
    const saved = await postRank('claim',{id,token});
    if (saved?.saved !== true) throw new Error('score not saved');
    if (result !== submission) return;
    removeVerification(result);
    const name = boardNames[result.mode];
    $('#scoreState').textContent = name + '成績已登錄。';
    if (boardMode !== result.mode) return;
    const rows = await loadBoard(result.mode);
    if (result !== submission || !rows) return;
    const place = rows.findIndex(row => row.name === result.name) + 1;
    $('#scoreState').textContent = place
      ? '你的最佳成績目前排在' + name + '榜第 ' + place + ' 名。'
      : '成績已登錄，目前未進入' + name + '前十名。';
  } catch (err) { submissionError(result,err); }
}
function enterAs(name) {
  playerName = name;
  save('zike.player', name);
  $('#player').textContent = name;
  $('.identity').hidden = $('.stats').hidden = $('#practice').hidden = !name;
  $('.login').hidden = Boolean(name);
  if (name) reset();
  loadBoard(mode === 'listen' ? boardMode : mode);
}
function setupPlayer() {
  $('#loginForm').onsubmit = event => {
    event.preventDefault();
    const field = $('#nickname');
    const name = field.value.normalize('NFKC').trim();
    if (!name || [...name].length > 20 || /[\u0000-\u001f\u007f-\u009f]/u.test(name)) {
      field.setCustomValidity('請輸入 1 到 20 個可顯示的字元。');
      field.reportValidity();
      return;
    }
    enterAs(name);
    focusEntry();
  };
  $('#nickname').oninput = () => $('#nickname').setCustomValidity('');
  $('#switchName').onclick = () => {
    cancelRank();
    stopReading();
    clearInterval(timer);
    finished = true;
    displayReward(0);
    clearResult();
    $('#nickname').value = '';
    enterAs('');
    $('#nickname').focus();
  };
  $('#retry').onclick = () => { if (submission) sendResult(submission); };
  $('#viewRanks').onclick = () => {
    if (boardMode !== mode) loadBoard(mode);
    $('#rankingTitle').focus();
  };
  $('#reloadBoard').onclick = () => loadBoard(boardMode);
  document.querySelectorAll('[data-board]').forEach(b => b.onclick = () => loadBoard(b.dataset.board));
  const stored = read('zike.player');
  enterAs(typeof stored === 'string' ? stored : '');
  const refresh = () => { if (RANK_API_ORIGIN && !document.hidden && !boardLoading) loadBoard(boardMode, true); };
  setInterval(refresh, 30000);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
}
