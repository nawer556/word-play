'use strict';
let playerName = '', boardMode = 'word', boardRequest = 0, submission = null;

const boardNames = {word:'詞語', article:'短文'};
const boardScope = '線上共用';
let boardLoading = false;

async function api(path, options) {
  if (!RANK_API_ORIGIN) throw new Error('rank service not configured');
  const response = await fetch(new URL(path, RANK_API_ORIGIN), {cache:'no-store', signal:AbortSignal.timeout(12000), ...options});
  if (!response.ok) throw new Error('request failed');
  return response.json();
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
function clearResult() {
  submission = null;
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
  submission = {...score, name: playerName};
  sendResult(submission);
}
async function sendResult(result) {
  $('#retry').hidden = true;
  $('#scoreState').textContent = '正在登錄成績…';
  try {
    if (!RANK_API_ORIGIN) {
      if (result === submission) $('#scoreState').textContent = '共用排行榜尚未啟用，本次成績未登錄。';
      return;
    }
    const saved = await api('/api/ranks', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(result)});
    if (saved?.saved !== true) throw new Error('score not saved');
    if (result !== submission) return;
    const name = boardNames[result.mode];
    $('#scoreState').textContent = name + '成績已登錄。';
    if (boardMode !== result.mode) return;
    const rows = await loadBoard(result.mode);
    if (result !== submission || !rows) return;
    const place = rows.findIndex(row => row.name === result.name) + 1;
    $('#scoreState').textContent = place
      ? '你的最佳成績目前排在' + name + '榜第 ' + place + ' 名。'
      : '成績已登錄，目前未進入' + name + '前十名。';
  } catch {
    if (result !== submission) return;
    $('#scoreState').textContent = '成績還沒送出，請重試。';
    $('#retry').hidden = false;
  }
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
