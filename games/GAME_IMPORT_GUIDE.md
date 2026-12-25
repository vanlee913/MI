# 公會戰爭遊戲模組維護指南（V11.6.4）

## 目前三款遊戲共用一份遊戲入口

| 模式 ID | 遊戲名稱 | 實際入口 |
|---|---|---|
| `20` | 魔導輪盤 | `games/guild-duel.html` |
| `21` | 二十一點 | `games/guild-duel.html` |
| `22` | 魔窟探險 | `games/guild-duel.html` |

遊戲畫面、樣式與玩法邏輯分別位於：

- `games/guild-duel.html`：遊戲畫面 DOM、設定表單與載入腳本。
- `games/guild-duel.js`：三種玩法、AI、遊戲狀態、勝負判定與父頁訊息橋接。
- `styles/06-guild-duel.css`：遊戲畫面與三款模式的樣式。
- `scripts/08-guild-war.js`：模式登錄、挑戰建立、押注確認、iframe 載入、勝負驗證與公會資金結算。
- `styles/07-guild-war.css`：公會戰爭中心及全螢幕舞台樣式。

## 新增第四款以後的遊戲

未來要新增遊戲時，先決定新模式 ID（例如 `23`），再把玩法程式加入遊戲引擎，並在 `games/guild-duel.html` 增加必要的畫面元素。如果新遊戲很大，也可以另建獨立 HTML/JS，再由遊戲入口依模式 ID 載入。

最後在 `scripts/08-guild-war.js` 的 `GAME_MODES` 加入一筆，例如：

```js
{ id: '23', name: '新遊戲名稱', icon: '🎮', ready: true, src: 'games/guild-duel.html?embed=1' }
```

請勿用新遊戲覆蓋 `scripts/08-guild-war.js`；它是公會戰爭與資金安全的控制層。

## 父子頁訊息介面

遊戲載入後通知父頁：

```js
window.parent.postMessage({ type: 'guild-war-ready' }, '*');
```

接收父頁的 `guild-war-setup`，至少讀取 `matchId` 及 `config.mode`、`config.opponent`、`config.nameA`、`config.nameB`。遊戲結束時只回傳一次：

```js
window.parent.postMessage({
  type: 'guild-war-result',
  matchId,
  mode: String(currentMode),
  ai: Boolean(isAiMatch),
  winnerIndex: 0 // A 方勝為 0、B 方／AI 勝為 1；平手使用 -1（目前僅模式 22）
}, '*');
```

公會資金不得由遊戲頁自行更動；只由 `scripts/08-guild-war.js` 依經驗證的結果進行結算。魔窟探險平手時，正式公會對決雙方押注全額退回。

## 替換遊戲檔案時

1. 先備份整個專案資料夾。
2. 若新版仍是單一自包含 HTML，檢查是否依賴外部資源；若有，請一併複製並確認相對路徑。
3. 若新版要取代目前三款遊戲，請維持上述訊息介面，並確保 `mode` ID 與戰爭中心登錄一致。
4. 執行 `node --check` 檢查相關 JavaScript，並在瀏覽器實際測試真人對戰、AI 對戰、勝利、平手、刷新中斷與退款。
