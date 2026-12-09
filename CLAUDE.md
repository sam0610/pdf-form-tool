# CLAUDE.md

PDF編輯器：公司內部用嘅 PDF 編輯器，係單一檔案嘅 vanilla-JS PWA。所有處理都喺瀏覽器本機做，唔會上載檔案。冇 build 步驟，冇 npm。

## 合作規矩
- 用繁體中文（廣東話口語）回覆，答案要短、直接。
- **只有 Sam 講「push」先可以 push。** 改完喺本機 commit，報告完等指示。push 用 `git -c push.negotiate=true push origin HEAD:main`。
- 唔好影響現有功能：改核心流程之前先跑回歸測試攞基準，改完再比較。
- 介面改動先出 mock 俾 Sam 揀。盡量用圖示代替文字，用下拉選單或彈出視窗慳位。
- 唔好用公司（力新清潔）logo。
- 要退版就出一個新 commit 還原，唔好改寫歷史。

## 發版
1. 用 Playwright 測試，講清楚邊啲測咗、邊啲冇測（真 iPhone、真 Windows、Safari 測唔到）。
2. 版本號要改兩處：`index.html` 入面嘅 `title="軟件版本">vX.Y.Z`，同 `sw.js` 嘅 `CACHE = 'pdfform-vX.Y.Z'`。唔改 `sw.js` 嘅話，用戶攞唔到新版。
3. commit 訊息格式：`vX.Y.Z: 改咗乜`（中文）。
4. 唔再維護 claude.ai Artifact 版本，唔使同步。正式版本只有 GitHub Pages。

## 檔案結構
- `index.html`：全部程式（約 5,200 行，包括 CSS、HTML 同幾個 `<script>`）
- `sw.js`：離線快取
- `manifest.webmanifest`：PWA 設定（用 file_handlers 開 .pdf）
- `lib/`：pdf-lib、pdf.js、qpdf（wasm，解密用）、jszip、xlsx
- `tests/regress.py`：回歸測試

## 範本庫（formlib）
- 姊妹 repo `sam0610/formlib`，經 GitHub Pages 公開：`https://sam0610.github.io/formlib/`。
- `libLoad()` 讀 `data/index.json`，只顯示 `active === true && draft === false`；清單 cache 喺 localStorage `pdfform-lib`，離線用返上次清單。
- `libOpen(t)`：IndexedDB（`lib` store）有同版或更新版就直接開，否則 `libFetch()` 下載 `t.file_path` 再存本機；網絡失敗就用本機舊版。
- 用 `tid`（冇就 `id`）做 key，`version` 比較新舊；網址 `?tpl=<id>` 可以直接開指定範本。

## index.html 重點（用函數名搵，行號會變）
- 全域狀態 `S` = `window.__app`，對外函數喺 `S.api`。
- `loadPdf()`：開檔，先經 `plainPdf()`（用 qpdf 解密）。
- `pg` 物件：`wf` 係 PDF 原有欄位，`fields` 係 App 自己建立嘅欄位。
- `buildPdf()` → `checkedBuild()`（再加 `verifyOutput()`）→ `savePdf(asNew)` / `exportPdf()`。
- 列印：`printPdf()`（用 `#printroot` + `#printcss`），另有 `printAsImagePdf()`。
- 偵測欄位：`detect()`、`runDetect()`、`pageCells()`。
- **捲到先載入**：預覽圖只有 320px，`ensureFull(i, pin)` 先畫全解像度。需要像素嘅程式一定要先 `await ensureFull(i, true)`，未載入時 `pg.gray` 係 `null`。
- 頁數上限 `MAX_PAGES`：電腦 500 頁，手機 100 頁。手機版 CSS 喺 `@media (max-width: 900px)`。

## 測試
- 本機開伺服器：`python3 -m http.server <port>`（唔可以用 file://）。Chrome 參數：`--no-sandbox --disable-dev-shm-usage --disable-gpu`。
- 用 `window.__app.lastLoadOk && !window.__app.busy` 等開檔完成。`window.print` 要換成 stub。
- 回歸測試：
  ```
  python3 tests/regress.py <corpus目錄> <輸出.json> [--mobile]
  python3 tests/regress.py --compare <基準.json> <新.json>
  ```
- 測試檔（corpus）唔喺 repo 入面（repo 係公開嘅），要喺 sandbox 重新整。做法同詳細測試方法，見 claude.ai Project「PDFEDITOR」嘅文件 `claude/handover.md`。
