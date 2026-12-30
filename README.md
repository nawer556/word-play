# 字刻｜繁體中文打字練習

## V9 輸入行為檢查

排名答卷會附上每次確定輸入的相對時間（以 10 毫秒為單位）、新增字數，以及瀏覽器輸入事件、文字按鍵和輸入法組字的狀態。伺服器核對時間、字數和詞語中途進度，綜合節奏及輸入來源異常判斷。這些訊號只供本輪判斷，不將逐筆事件存入資料庫。正常選字一次輸入多字、使用觸控鍵盤或打字節奏穩定，單一特徵均不足以判為代打。

每分鐘 280 字是參考[中文打字競賽選手自述](https://www.bilibili.com/video/BV1BW411F7JN/)設定的暫定上限。目前無法確認相同規則的世界紀錄。瀏覽器資料可能被篡改，系統無法確定操作者是否使用 AI。

## V8 線上排行榜驗證

詞語和短文會從第一次輸入開始計時。排行榜由 Cloudflare Worker 依照題庫、作答內容和伺服器時間計分，詞語另有一次進度核對。交卷後須在 5 分鐘內完成本站的 Turnstile 人機驗證。每輪只能登錄一次，每分鐘超過 280 個正確字或短文用時超過 1 小時仍可練習，但不列入排名。舊版網頁需重新整理。此設計封鎖直接提交分數，仍無法保證所有操作都由人手完成。

通過網頁基本檢查的答卷會傳到 Worker 核對。D1 的臨時紀錄包含暱稱、題序與進度的摘要、時間和計分結果，過期後在下一輪開始時清理。資料庫不記錄逐鍵輸入、注音組字或答案原文。聽音打字不送出答卷。

### 更新現有網站

1. 沿用原本的 D1 和 `typing_bests`。從 `backend` 執行 `npx wrangler@4 d1 migrations apply zike-ranks --remote`，新增 `rank_runs` 表和索引。
2. 在 Cloudflare Turnstile 建立 Managed 小工具，只允許網站的主機名稱。檢查 `backend/worker.mjs` 的公開 sitekey 和題庫網址、`backend/wrangler.jsonc` 的 ALLOWED_ORIGIN 和 DB 綁定。把私密金鑰設為 Worker 的加密 Secret `TURNSTILE_SECRET`。請勿把金鑰放在網頁、GitHub 或一般環境變數中。
3. 發布完整的 `docs/` 到 GitHub Pages，確認對應的 `answers-*.json` 已上線。部署新版 Worker，保留 Secret，並確認 `docs/config.js` 指向正確服務。使用新網址時需要同步調整題庫網址與允許的主機名稱。
4. 題庫改版時從專案根目錄執行 `node backend/build-bank.mjs`，把輸出的摘要更新到 Worker 的 bankHash 和測試檔引用的題庫版本，以及 docs/rank.js 的 X-Zike-Bank 版本。短文編號 300–379 已停用，新篇目使用 400 起的編號。若題數變動，同時更新題數檢查。以 Node 24 執行 `node tests/rank-server.mjs` 與 `node tests/typing-guard.cjs`。測試使用隔離資料庫及模擬驗證。

## 練習功能

輸入暱稱後即可練習。詞語模式提供 1、2、3 分鐘限時練習，短文模式在完成輸入後交卷。詞語每打對一個字得一分，錯、漏或多打的字計入錯誤字數。連續打對 10、20、30 字會依序播放賓士、紅牛與 F-16 的實拍照片動畫，中央有白色虛線的直線賽道常駐，每趟通過 3 秒、間隔 5 秒。每輪首次達到各階段時播放 1.5 秒引擎錄音，Hamilton 音效對齊賽車通過畫面中央的時刻。重播動畫時靜音。輸入框及送出鍵在三個階段依序轉為綠、黃、紅色，最高階僅在輸入框上、下兩側持續顯示火焰，按鈕維持紅色但不冒火；連擊中斷時，跑道、輸入框、按鈕及火焰同步歸零；重新達標才顯示對應載具，同一輪已播放過的階段維持靜音。新版火焰使用自行產生的流動雜訊動畫 WebP，三段引擎錄音以約 -12 LUFS 校正響度（保留原錄音）。照片授權列在網頁底部，注音組字期間暫停判定。詞語在送出整題時結算。詞語庫收錄 20,530 個詞語（含 851 個生活常用詞語），短文庫有 410 篇白話文，內含國小、國中、高中程度的原創課文各 30 篇，每輪抽題不重複。兩種模式分開排名，短文完整交卷後會顯示自己的最佳成績是否進入前十名。排名先比較每分鐘正確字數，再比較正確率，每個暱稱只保留最佳成績。請同學各自使用不同的暱稱，同名成績會合併。

聽音打字共用 410 篇繁體中文聽寫，使用裝置的中文語音，可重播、停止及交卷對照原文。聽寫略過標點與空格，獨立練習，不列入詞語或短文榜。

## 發布到 GitHub Pages

1. 將這個 ZIP 解壓縮。在 GitHub 建立名為 `zike-typing` 的公開儲存庫，建立時可勾選 Add a README file，以便取得 main 分支。
2. 在新儲存庫選 **Add file → Upload files**。拖入解壓縮後的 `docs`、`backend` 資料夾和這份 README，然後按 **Commit changes**。提交後，在儲存庫首頁應可點進 `docs/index.html`。
3. 選 **Settings → Pages → Build and deployment → Source → Deploy from a branch**，選 `main` 和 `/docs`，按 **Save**。
4. 等待 Pages 部署完成，按 **Visit site** 開啟。若帳號是 nawer556、儲存庫採用上述名稱，預期網址為 https://nawer556.github.io/zike-typing/ 。繳交前可用無痕視窗試開這個連結。

這時暱稱登入及練習可使用。V8 需完成上方驗證和下段線上設定才會顯示共用排行榜，不再顯示本機榜。

## 啟用全班共用的線上榜

網站放在 GitHub Pages，線上成績由 Cloudflare Worker 接收並存入 D1。請在自己的電腦上安裝 Node.js 22.12 以上版本與 npm，並準備自己的 Cloudflare 帳號。

1. 用 VS Code 開啟解壓縮後含有本 README 的資料夾。選「終端機 → 新增終端機」，執行下列指令並在瀏覽器授權。若首次使用 Workers，請依 Cloudflare 的提示設定 workers.dev 子網域。
   ```sh
   cd backend
   npx wrangler@4 login
   npx wrangler@4 d1 create zike-ranks
   ```
2. 將輸出的資料庫 UUID 填入 `backend/wrangler.jsonc` 的 `database_id`，取代預留文字。檔案已包含 DB 綁定，若工具詢問是否另外寫入綁定，可略過。確認 `ALLOWED_ORIGIN` 為你的 GitHub Pages 網域，例如 `https://nawer556.github.io`，只填到網域，結尾不加斜線。
3. 在上方 V8 步驟確認 Turnstile 和題庫設定，在同一個終端機執行以下指令。私密金鑰請在 Wrangler 提示時輸入。
   ```sh
   npx wrangler@4 d1 migrations apply zike-ranks --remote
   npx wrangler@4 deploy
   npx wrangler@4 secret put TURNSTILE_SECRET
   ```
4. 複製部署結果的 HTTPS Worker 網址。在 GitHub 開啟 `docs/config.js`，點鉛筆編輯，把網址填入 `RANK_API_ORIGIN` 的引號內，儲存並提交。前端設定只需要公開服務網址。
5. GitHub Pages 完成重新部署後，重新整理頁面，選擇短文榜時會顯示「線上 · 短文前十名」。可用兩個瀏覽器，用不同暱稱各完成一回合，確認兩邊看得到相同成績。若讀取失敗，確認 Worker 網址、允許來源和資料庫遷移皆已設定。

線上榜會從第一筆線上提交的成績開始。這份部署包包含程式與題庫，原站或瀏覽器中的舊成績不會自動匯入。

## 火焰與音效更新

火焰動畫技術參考：[Shader Learn – Fire](https://www.shader-learn.com/examples/fire)、[Febucci – Procedural Flames](https://blog.febucci.com/2019/05/fire-shader/)。使用原創噪聲紋理，不直接搬用網站素材。四個 WebP 檔案需保留在 `docs/assets/`（上下兩條不重複平鋪的長幅動畫及減少動態模式靜態圖）。三段錄音取原錄音中段，統一為 1.5 秒，加入淡入淡出並重新校正響度；車輛動畫仍為 3 秒，原錄音來源及授權不變。

## V4 打字小知識

桌面寬螢幕在練習區右側新增 8 則可展開／收合的小知識；窄螢幕改為主內容下方。各題預設收合，使用原生 details/summary，不新增 JavaScript 或外部套件。速度等級引用 [TQC 中文輸入認證](https://www.tqc.org.tw/TQCNet/CertificateDetail.aspx?CODE=r1y127Koepg%3D)，並註明與字刻計分不同；姿勢建議參考 [OSHA 鍵盤指南](https://www.osha.gov/etools/computer-workstations/components/keyboards/)。由 V3 更新只須替換 `docs/index.html`（README 可選），勿覆蓋已部署的 `docs/config.js`。

## V5 音效調整

三段錄音保留原 1.5 秒及離線響度校正，播放增益由 1.0 降至 0.5（約 −6.02 dB）。Hamilton 的錄音於 3 秒動畫開始後約 0.75 秒播放，於 2.25 秒結束，使錄音與動畫的中央時刻對齊；其他兩段維持原觸發時機。切換階段、重置或離開頁面時取消已排程音效，後續重播動畫仍為靜音。V4 更新僅需替換 `docs/practice.js`，README 可選。

## V6 連擊階段同步

跑道載具、輸入框、送出鍵、火焰共同依目前連續正確字數切換：0–9 字為空跑道與預設樣式、10–19 字為賓士與綠色、20–29 字為紅牛與黃色、30 字以上為 F-16 與紅色火焰。判定錯、漏、多打字或短文修改既有內容時歸零，取消進行中的動畫、重播計時器及引擎音效（含延遲排程）；之後從新的連擊重新累計。詞語模式仍於送出時判定。每輪各階段首次達標才有音效，重新達標及定時重播均靜音；新一輪才清除音效紀錄。V5 更新只需替換 `docs/practice.js`，README 可選。

## V7 好友共用排行榜（重要）

V7 不再以各瀏覽器的本機成績替代線上榜；未設定或連線失敗時明確顯示狀態，練習仍可正常使用。詞語、短文維持各自前十名，成功提交立即更新，頁面可見時每 30 秒及回到頁面時重新讀取，也可手動更新。保留原本 D1 表及最佳成績比較規則；舊本機資料不刪除，但不會自動匯入。暱稱是匿名識別，請使用不同名稱；不是具有防作弊機制的正式競賽。

### 部署輔助工具

`node setup-ranks.mjs` 可協助連接現有服務或部署 Worker。僅讀取排行榜無法證明新成績可以登錄。請完成文首 V8 的題庫、資料庫及 Turnstile 設定，並在正式網站完成一次練習驗證。
