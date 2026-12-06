'use strict';
const localRankPrefix = 'zike.best.' + new URL('./', location.href).pathname + ':';
function saveDeviceBest(score) {
  const key = localRankPrefix + score.mode + ':' + score.name;
  const previous = JSON.parse(localStorage.getItem(key));
  const speed = Math.round(score.chars * 600 / score.duration) / 10;
  const accuracy = Math.round(100 * score.good / (score.good + score.errors));
  if (!previous || speed > previous.speed || (speed === previous.speed && accuracy > previous.accuracy)) {
    localStorage.setItem(key, JSON.stringify({name:score.name, speed, accuracy}));
  }
}
function deviceTopTen(mode) {
  const prefix = localRankPrefix + mode + ':';
  const rows = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith(prefix)) {
      const record = JSON.parse(localStorage.getItem(key));
      if (record) rows.push(record);
    }
  }
  return rows.sort((a, b) => b.speed - a.speed || b.accuracy - a.accuracy || (a.name > b.name ? 1 : -1)).slice(0,10);
}
