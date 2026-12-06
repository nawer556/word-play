'use strict';
let playerName = '', boardMode = 'word', boardRequest = 0, submission = null;

const boardNames = {word:'詞語', article:'短文'};
const boardScope = RANK_API_ORIGIN ? '線上' : '此瀏覽器';

async function api(path, options) {
  const response = await fetch(new URL(path, RANK_API_ORIGIN), options);
  if (!response.ok) throw new Error('request failed');
  return response.json();
}
async function loadBoard(selected) {
  boardMode = selected;
  $('#rankingTitle').textContent = boardScope + ' · ' + boardNames[selected] + '前十名';
  const request = ++boardRequest;
  const table = $('.ranking table');
  table.hidden = true;
  $('#boardState').textContent = '載入成績中…';
  $('#reloadBoard').hidden = true;
  document.querySelectorAll('[data-board]').forEach(b => b.setAttribute('aria-pressed', b.dataset.board === selected));
  try {
    const rows = RANK_API_ORIGIN ? await api('/api/ranks?mode=' + selected) : deviceTopTen(selected);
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
    $('#boardState').textContent = '排行榜暫時無法載入。';
    $('#reloadBoard').hidden = false;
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
    if (RANK_API_ORIGIN) {
      await api('/api/ranks', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(result)});
    } else {
      saveDeviceBest(result);
    }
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
}
