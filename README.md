# 字刻｜繁體中文打字練習

**V7 更新：好友共用排行榜。請優先閱讀文末 V7 部署步驟；舊版的本機榜說明僅供版本紀錄。**

輸入暱稱後即可練習。詞語模式提供 1、2、3 分鐘限時練習，短文模式在完成輸入後交卷。詞語每打對一個字得一分，錯、漏或多打的字計入錯誤字數。連續打對 10、20、30 字會依序播放賓士、紅牛與 F-16 的實拍照片動畫，中央有白色虛線的直線賽道常駐，每趟通過 3 秒、間隔 5 秒。每輪首次達到各階段時播放 1.5 秒引擎錄音，Hamilton 音效對齊賽車通過畫面中央的時刻。重播動畫時靜音。輸入框及送出鍵在三個階段依序轉為綠、黃、紅色，最高階僅在輸入框上、下兩側持續顯示火焰，按鈕維持紅色但不冒火；連擊中斷時，跑道、輸入框、按鈕及火焰同步歸零；重新達標才顯示對應載具，同一輪已播放過的階段維持靜音。新版火焰使用自行產生的流動雜訊動畫 WebP，三段引擎錄音以約 -12 LUFS 校正響度（保留原錄音）。照片授權列在網頁底部，注音組字期間暫停判定。詞語在送出整題時結算。詞語庫收錄 11,440 個詞語，短文庫有 300 篇，每輪抽題不重複。兩種模式分開排名，短文完整交卷後會顯示自己的最佳成績是否進入前十名。排名先比較每分鐘正確字數，再比較正確率，每個暱稱只保留最佳成績。請同學各自使用不同的暱稱，同名成績會合併。

聽音打字提供 30 篇繁體中文聽寫，使用裝置的中文語音，可重播、停止及交卷對照原文。聽寫略過標點與空格，獨立練習，不列入詞語或短文榜。

## 更新已上線的 GitHub Pages

將新版 `docs/bank.js`、`docs/practice.js`、`docs/rank.js`、`docs/index.html` 和 `docs/assets/` 上傳到原儲存庫的 `docs` 資料夾，再提交變更。已有全班共用排行榜的網站請沿用自己的 `docs/config.js`，成績會繼續存到原本的資料庫。

## 發布到 GitHub Pages

1. 將這個 ZIP 解壓縮。在 GitHub 建立名為 `zike-typing` 的公開儲存庫，建立時可勾選 Add a README file，以便取得 main 分支。
2. 在新儲存庫選 **Add file → Upload files**。拖入解壓縮後的 `docs`、`backend` 資料夾和這份 README，然後按 **Commit changes**。提交後，在儲存庫首頁應可點進 `docs/index.html`。
3. 選 **Settings → Pages → Build and deployment → Source → Deploy from a branch**，選 `main` 和 `/docs`，按 **Save**。
4. 等待 Pages 部署完成，按 **Visit site** 開啟。若帳號是 nawer556、儲存庫採用上述名稱，預期網址為 https://nawer556.github.io/zike-typing/ 。繳交前可用無痕視窗試開這個連結。

這時暱稱登入及練習可使用。V7 需完成下段線上設定才會顯示共用排行榜，不再顯示本機榜。

## 啟用全班共用的線上榜

網站放在 GitHub Pages，線上成績由 Cloudflare Worker 接收並存入 D1。請在自己的電腦上安裝 Node.js 22.12 以上版本與 npm，並準備自己的 Cloudflare 帳號。

1. 用 VS Code 開啟解壓縮後含有本 README 的資料夾。選「終端機 → 新增終端機」，執行下列指令並在瀏覽器授權。若首次使用 Workers，請依 Cloudflare 的提示設定 workers.dev 子網域。
   ```sh
   cd backend
   npx wrangler@4 login
   npx wrangler@4 d1 create zike-ranks
   ```
2. 將輸出的資料庫 UUID 填入 `backend/wrangler.jsonc` 的 `database_id`，取代預留文字。檔案已包含 DB 綁定，若工具詢問是否另外寫入綁定，可略過。確認 `ALLOWED_ORIGIN` 為你的 GitHub Pages 網域，例如 `https://nawer556.github.io`，只填到網域，結尾不加斜線。
3. 在同一個終端機執行以下指令，建立資料表並發佈排行榜服務。
   ```sh
   npx wrangler@4 d1 migrations apply zike-ranks --remote
   npx wrangler@4 deploy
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

### 最簡單的部署方式（VS Code）

1. 解壓縮本版本，在 VS Code 開啟整個資料夾（有 `setup-ranks.mjs` 的那層）。確定 Node.js 22.12 以上已安裝。
2. 開啟終端機，執行 `node setup-ranks.mjs`。
3. 依提示提供正式 GitHub Pages 網址。若已經部署 Worker，直接貼上既有網址，工具只驗證 GET 與 CORS 並寫入前端設定。沒有才登入 Cloudflare、選用同名 D1 或確認建立，執行遷移與部署。已有其他名稱的資料庫或 Worker，請先確認並使用既有服務，不要新建或覆蓋。
4. 工具確認兩種排行榜可讀取後，會寫好 `docs/config.js`。將 `docs/config.js`、`docs/rank.js`、`docs/index.html` 上傳至原 GitHub 儲存庫的 `docs` 資料夾。不要直接上傳還沒填網址的預設 config.js；其他網站檔案不必變更。
5. GitHub Pages 部署完成後，用兩個不同瀏覽器或裝置、不同暱稱完成詞語或短文練習，再重新整理排名確認同一份前十名。

若工具失敗，可依上面的「啟用全班共用的線上榜」手動部署；已存在的資料庫請使用原 UUID，不要再次建立、刪除或重置。V7 的未設定狀態不再有本機榜。Cloudflare 免費額度與服務限制仍以官方方案為準。
