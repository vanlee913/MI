# 下一款公會戰遊戲接入模板

目前已接入模式 20 魔導輪盤、21 二十一點、22 魔窟探險。未來新增模式時，請沿用 `games/GAME_IMPORT_GUIDE.md` 的父子頁訊息介面。

- 使用尚未占用的唯一模式 ID（例如 23）。
- 在 `GAME_MODES` 登錄名稱、圖示與遊戲入口。
- iframe 載入後回傳 `guild-war-ready`。
- 收到 `guild-war-setup` 時讀取模式、公會名稱與 AI 設定。
- 結束時只回傳一次 `guild-war-result`。
- 不可在遊戲頁自行更動公會資金。
