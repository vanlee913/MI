# 多功能智慧教室助手 V11.6.4

本版本以 V11.6.3 為基礎，保留原有教室工具、遠端操控、個人 PvP／BOSS 系統及三款公會戰遊戲，並修正 AI 對戰流程與教師設定介面。

## 啟動方式

1. 解壓縮整份 ZIP，請保留 `index.html`、`styles/`、`scripts/`、`games/` 的相對位置。
2. 一般使用可用 Chrome 或 Edge 開啟 `index.html`。
3. 使用手機區網遙控時，仍須依原本方式啟動本機遠端服務；直接雙擊 HTML 不會啟動 `/api/info` 或 `/ws`。
4. 完整備份與本機儲存方式沿用既有版本；不同裝置不會自動同步。

## 專案架構

```text
ClassroomGuildSystem_V11_6_4/
├── index.html
├── manifest.json
├── README.md
├── CUSTOM_TEXT_EDIT_GUIDE.md
├── styles/
│   ├── 01-classroom-base.css
│   ├── 02-toolbar-layout.css
│   ├── 03-whiteboard-controls.css
│   ├── 04-guild-system.css
│   ├── 05-guild-rpg.css
│   ├── 06-guild-duel.css
│   └── 07-guild-war.css
├── scripts/
│   ├── 01-classroom-core.js
│   ├── 02-navigation-remote.js
│   ├── 03-layout-preferences.js
│   ├── 04-teaching-mode-compat.js
│   ├── 05-lottery-tools.js
│   ├── 06-guild-core.js
│   ├── 07-guild-rpg-pvp.js
│   └── 08-guild-war.js
└── games/
    ├── guild-duel.html
    ├── guild-duel.js
    ├── GAME_IMPORT_GUIDE.md
    ├── AI21_TEST_PLAN.md
    └── NEXT_GAME_TEMPLATE.md
```

## V11.6.4 本次優化

### 二十一點 AI 流程修復

- 修正 `render21()` 使用未宣告變數 `fe` 的錯誤；AI 使用道具重新渲染時不再因此發生 `ReferenceError`。
- 二十一點改用獨立非同步 AI 回合控制器，每個道具動作完成後才重新判斷下一步。
- 加入動作序號，避免舊計時器或舊 Promise 在逾時恢復後誤解除新動作的鎖定。
- AI 每回合最多使用六個道具，之後採取抽牌／停牌，並保留 15 秒鎖定逾時復原。
- 本地模擬已測試連續加註與最後一張牌重抽結算；仍建議在實際瀏覽器進行完整遊戲測試。詳見 `games/AI21_TEST_PLAN.md`。

### 戰前補給價格收合

生命擴充水晶、命運先手硬幣及戰術補給箱的價格欄位，已移至遊戲開場的「老師開掛設定」收合區塊。一般開場畫面不再直接顯示價格設定。

### 公會基礎押注可由教師設定

1. 登入教師後台。
2. 進入「公會系統 → 公會戰爭 → 挑戰中心」。
3. 在建立挑戰區塊下方的「教師後台｜公會戰爭設定」調整每方基礎押注。
4. 可輸入 `0` 進行無押金試行，範圍為 0～1,000,000。

設定會儲存在 `pointsData.guildWarSettings.baseStake`，不會在重新載入時重設為 300。此設定只影響之後新建立的挑戰；已建立的挑戰保留建立當時的押注數字。預設值仍為 300，單方追加上限 300，敗方返還上限 100。

### 上方常用工具可自訂

開啟「教室工具箱 → 編排上方常用工具」，可勾選及排序：教師後台、角色養成、戰鬥冒險及公會戰爭。為避免預設工具列過長，新增項目預設不釘選；可在排序清單中自行啟用。

## 公會遊戲與結算

- 魔導輪盤：模式 ID `20`。
- 二十一點：模式 ID `21`。
- 魔窟探險：模式 ID `22`。
- 三款遊戲共用 `games/guild-duel.html` 與 `games/guild-duel.js`。
- 公會戰爭流程、押注確認與資金結算位於 `scripts/08-guild-war.js`。
- 魔窟探險平手時，正式公會對戰雙方全額退款；AI 試煉不涉及公會資金。
- 個人 PvP 與 BOSS 討伐仍由 `scripts/07-guild-rpg-pvp.js` 維護，與公會戰爭分開。

## 遠端操控相容性

`index.html` 檔名與原本遠端 API 路徑維持不變。遠端程式仍位於 `scripts/02-navigation-remote.js`，使用 `/api/info`、`/ws` 與 `/remote?pin=...`。若外掛是透過本機伺服器開啟 `index.html`，通常可沿用；但必須將整個專案資料夾放在伺服器可讀取的位置，不能只抽出 `index.html`。若外掛會解析 HTML 原始碼並假設所有 JavaScript 都內嵌於頁面，則需另行調整它的讀檔方式。

## 修改畫面文字

一般顯示文字可以直接在對應 HTML／JavaScript 檔案中修改，但中文也可能被程式拿來做字串比對。請先閱讀 `CUSTOM_TEXT_EDIT_GUIDE.md`，尤其不要任意更動 `id`、`class`、函式名稱、模式 ID、資料 key、遠端訊息名稱與匯入解析關鍵字。

## 維護注意

- 不要任意調換 `index.html` 中的 CSS／JavaScript 載入順序。
- 替換遊戲前先備份整個專案，並保留 `guild-war-setup`／`guild-war-result` 訊息介面。
- 建議更新後測試 AI 三種模式、AI 使用道具、真人勝利、魔窟平手、押注設為 0，以及完整備份還原。
- 本次已完成靜態語法與資源路徑檢查；實際瀏覽器互動仍需在使用者電腦上測試。
