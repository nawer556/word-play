const modes = new Set(['word','article']);
const json = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}});
function scores(input) {
  if (!input || typeof input !== 'object') return null;
  const {mode, chars, good, errors, duration, minutes} = input;
  const name = typeof input.name === 'string' ? input.name.normalize('NFKC').trim() : '';
  if (!name || [...name].length > 20 || /[\u0000-\u001f\u007f-\u009f]/u.test(name) || !modes.has(mode)) return null;
  if (![chars, good, errors].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000)) return null;
  if (!chars || !good || !Number.isFinite(duration) || duration < 1) return null;
  if (mode === 'word' && (![1,2,3].includes(minutes) || duration !== 60 * minutes || chars < good)) return null;
  if (chars !== good) return null;
  // Reject outlier speeds before writing to the existing D1 leaderboard.
  if (chars * 60 > 300 * duration) return null;
  return [mode, name, Math.round(chars * 600 / duration), Math.round(100 * good / (good + errors))];
}
async function ranks(request, db, url) {
  if (request.method === 'GET') {
    const mode = url.searchParams.get('mode');
    if (!modes.has(mode)) return json({error:'mode'}, 400);
    const rows = await db.prepare('SELECT name, speed10/10.0 AS speed, accuracy FROM typing_bests WHERE mode=? ORDER BY speed10 DESC, accuracy DESC, name LIMIT 10').bind(mode).all();
    return json(rows.results);
  }
  if (request.method !== 'POST') return json({error:'method'}, 405);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({error:'content type'}, 415);
  const values = scores(await request.json().catch(() => null));
  if (!values) return json({error:'invalid score'}, 400);
  await db.prepare(`INSERT INTO typing_bests (mode,name,speed10,accuracy) VALUES (?,?,?,?)
    ON CONFLICT(mode,name) DO UPDATE SET speed10=excluded.speed10,accuracy=excluded.accuracy
    WHERE (excluded.speed10,excluded.accuracy) > (typing_bests.speed10,typing_bests.accuracy)`).bind(...values).run();
  return json({saved:true});
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/ranks') return json({error:'not found'}, 404);
    const origin = request.headers.get('Origin');
    if (origin && origin !== env.ALLOWED_ORIGIN) return json({error:'origin'}, 403);
    const cors = {'Vary':'Origin'};
    if (origin) cors['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') {
      return new Response(null, {status:204, headers:{...cors,
        'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers':'Content-Type'
      }});
    }
    let response;
    try { response = await ranks(request, env.DB, url); }
    catch { response = json({error:'database unavailable'}, 503); }
    for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
    return response;
  }
};
