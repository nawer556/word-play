// Node.js 22+: run in the extracted project root. No tokens are written to GitHub.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('.', import.meta.url));
const backend = join(root, 'backend');
const configPath = join(backend, 'wrangler.jsonc');
const rl = createInterface({input:process.stdin, output:process.stdout});
const ask = async q => (await rl.question(q)).trim();
function run(args, capture=false) {
  // Only fixed Wrangler arguments are passed, never user input to a shell.
  const options = {cwd:backend, encoding:'utf8', stdio: capture ? ['inherit','pipe','inherit'] : 'inherit'};
  const all = ['--yes','wrangler@4',...args];
  rl.pause();
  const result = process.platform === 'win32'
    ? spawnSync('cmd.exe',['/d','/s','/c','npx '+all.join(' ')],options)
    : spawnSync('npx',all,options);
  rl.resume();
  if (result.error || result.status !== 0) throw new Error('Wrangler 指令失敗：'+args.join(' '));
  return result.stdout || '';
}
function httpsOrigin(raw) {
  const u = new URL(raw);
  if (u.protocol !== 'https:' || u.username || u.password) throw new Error('請使用公開 HTTPS 網址。');
  return u.origin;
}
async function verifyAndWrite(url, origin) {
  for (const mode of ['word','article']) {
    const res = await fetch(url+'/api/ranks?mode='+mode,{headers:{Origin:origin},signal:AbortSignal.timeout(15000)});
    if (!res.ok || res.headers.get('access-control-allow-origin') !== origin || !Array.isArray(await res.json())) throw new Error('排行榜或 CORS 驗證失敗，請確認 Worker、D1、網站網域設定。');
  }
  writeFileSync(join(root,'docs','config.js'),'// 公開的共用排行榜服務網址，不是密碼。\nconst RANK_API_ORIGIN = '+JSON.stringify(url)+';\n');
  console.log('\n兩個排行榜讀取及 CORS 驗證成功！已填好 docs/config.js。請確認已套用 V8 遷移、部署新版 Worker、設定 Turnstile 和加密金鑰 TURNSTILE_SECRET，再上傳完整 docs 資料夾。');
}
try {
  if (Number(process.versions.node.split('.')[0]) < 22 || (Number(process.versions.node.split('.')[0]) === 22 && Number(process.versions.node.split('.')[1]) < 12)) throw new Error('請安裝 Node.js 22.12 或更新版本。');
  const cfg = JSON.parse(readFileSync(configPath,'utf8'));
  const origin = httpsOrigin(await ask('GitHub Pages 網址（Enter 使用 '+cfg.vars.ALLOWED_ORIGIN+'）：') || cfg.vars.ALLOWED_ORIGIN);
  const existing = await ask('若已有排行榜 Worker，輸入其 HTTPS 網址（直接沿用，保留資料）；沒有則按 Enter：');
  if (existing) {
    await verifyAndWrite(httpsOrigin(existing),origin);
  } else {
    console.log('接下來登入 Cloudflare。若已有同名資料庫，會沿用而非刪除。');
    run(['login']);
    const getList = () => JSON.parse(run(['d1','list','--json'],true));
    let list = getList();
    let db = list.find(x=>x.name==='zike-ranks');
    if (!db) {
      if ((await ask('未找到 zike-ranks，建立新的 D1 資料庫？輸入 YES：')) !== 'YES') throw new Error('已取消，未建立資料庫。');
      run(['d1','create','zike-ranks']);
      db = getList().find(x=>x.name==='zike-ranks');
    }
    const id = db?.uuid || db?.id;
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('無法取得資料庫 UUID，請參考 README 手動設定。');
    cfg.d1_databases[0].database_id = id;
    cfg.vars.ALLOWED_ORIGIN = origin;
    console.log('使用資料庫：zike-ranks / '+id+'；網站來源：'+origin);
    if ((await ask('確認部署（可能更新同名 zike-ranks Worker，但不刪除資料庫）？輸入 YES：')) !== 'YES') throw new Error('已取消部署。');
    writeFileSync(configPath,JSON.stringify(cfg,null,2)+'\n');
    run(['d1','migrations','apply','zike-ranks','--remote']);
    run(['deploy']);
    const url = httpsOrigin(await ask('貼上部署結果中的 https://...workers.dev 網址：'));
    await verifyAndWrite(url,origin);
  }
} catch(err) {
  console.error('\n設定未完成：'+err.message+'\n請參考 README 的手動設定步驟。未清除任何既有排行榜。');
  process.exitCode=1;
} finally { rl.close(); }
