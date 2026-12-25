/* ==========================================================
 * V11.6.4 公會戰爭模組
 * 與既有個人 PvP / BOSS 討伐分離；透過 iframe 連接遊戲引擎。
 * ========================================================== */
(() => {
  'use strict';

  const ROOT_ID = 'guild-app';
  const DEFAULT_BASE_STAKE = 300;
  const EXTRA_CAP = 300;
  const LOSER_REFUND = 100;
  const GAME_MODES = [
    { id: '20', name: '魔導輪盤', icon: '🔫', ready: true, src: 'games/guild-duel.html?embed=1' },
    { id: '21', name: '二十一點', icon: '🃏', ready: true, src: 'games/guild-duel.html?embed=1' },
    { id: '22', name: '魔窟探險', icon: '🗺️', ready: true, src: 'games/guild-duel.html?embed=1' }
  ];

  let warTabActive = false;
  let warView = 'challenge';
  let forceCreateForm = false;
  let frameLaunchId = null;
  let lastRenderedMatchId = null;

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const amount = value => Math.max(0, Number.isFinite(Number(value)) ? Number(value) : 0);
  const money = value => Number(amount(value).toFixed(2));
  const nowLabel = () => {
    const d = new Date(Date.now() + (typeof timeOffset !== 'undefined' ? timeOffset : 0));
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  };
  const isTeacher = () => typeof isStarAdminUnlocked !== 'undefined' && Boolean(isStarAdminUnlocked);
  const guilds = () => Array.isArray(pointsData?.guilds) ? pointsData.guilds : [];
  const guildById = id => guilds().find(g => String(g.id) === String(id));
  const actorId = () => String($('guild-actor-select')?.value || '');
  const canConfirmFor = guild => isTeacher() || Boolean(guild && String(guild.presidentId) === actorId());

  function ensureWarData() {
    if (typeof pointsData !== 'object' || !pointsData) return false;
    if (!Array.isArray(pointsData.guildWarMatches)) pointsData.guildWarMatches = [];
    if (!pointsData.guildWarSettings || typeof pointsData.guildWarSettings !== 'object') pointsData.guildWarSettings = {};
    if (!Number.isFinite(Number(pointsData.guildWarSettings.baseStake)) || Number(pointsData.guildWarSettings.baseStake) < 0) {
      pointsData.guildWarSettings.baseStake = DEFAULT_BASE_STAKE;
    }
    pointsData.guildWarSettings.baseStake = Math.floor(Number(pointsData.guildWarSettings.baseStake));
    pointsData.guildWarSettings.extraCap = EXTRA_CAP;
    pointsData.guildWarSettings.loserRefund = LOSER_REFUND;
    return true;
  }

  function saveAndRender() {
    if (typeof savePointsData === 'function') savePointsData();
    if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
  }

  function addWarLog(message) {
    if (!Array.isArray(pointsData.guildLogs)) pointsData.guildLogs = [];
    pointsData.guildLogs.unshift(`[${nowLabel()}] ${String(message || '')}`);
    pointsData.guildLogs.length = Math.min(pointsData.guildLogs.length, 250);
  }

  function activeMatch() {
    return (pointsData.guildWarMatches || []).find(m => ['awaiting-confirmation','playing'].includes(m.status)) || null;
  }

  function matchById(id) {
    return (pointsData.guildWarMatches || []).find(m => String(m.id) === String(id)) || null;
  }

  function gameName(id) {
    return GAME_MODES.find(x => x.id === String(id))?.name || '未知遊戲';
  }

  function gameSource(id) {
    return GAME_MODES.find(x => x.id === String(id))?.src || '';
  }

  function makeGuildOptions(selected = '') {
    if (!guilds().length) return '<option value="">尚無公會</option>';
    return guilds().map(g => `<option value="${esc(g.id)}" ${String(g.id) === String(selected) ? 'selected' : ''}>${esc(g.icon || '🛡️')} ${esc(g.name)}（💰 ${money(g.guildFund)}）</option>`).join('');
  }

  function baseStake() {
    const configured = Number(pointsData?.guildWarSettings?.baseStake);
    return Number.isFinite(configured) ? Math.max(0, Math.floor(configured)) : DEFAULT_BASE_STAKE;
  }

  function sideInfo(gid, extra) {
    const g = guildById(gid);
    const cappedExtra = Math.min(EXTRA_CAP, Math.floor(amount(extra)));
    const stake = baseStake() + cappedExtra;
    return g ? { guild:g, extra:cappedExtra, stake } : null;
  }

  function matchBaseStake(match) {
    const configured = Number(match?.baseStake);
    if (Number.isFinite(configured) && configured >= 0) return Math.floor(configured);
    // 舊版待確認戰局沒有保存 baseStake；由已記錄的總押注扣回加碼，保留原始金額。
    return Math.max(0, Math.floor(amount(match?.stakeA) - amount(match?.extraA)));
  }

  function previewCreateForm() {
    const type = $('gw-type')?.value || 'guild';
    const ai = type === 'ai';
    const a = sideInfo($('gw-guild-a')?.value, $('gw-extra-a')?.value);
    const b = sideInfo($('gw-guild-b')?.value, $('gw-extra-b')?.value);
    const pA = $('gw-preview-a');
    const pB = $('gw-preview-b');
    if (pA) pA.textContent = ai ? 'AI 試煉不使用公會資金押注' : a ? `基礎 ${baseStake()} + 加碼 ${a.extra} = ${a.stake} 公會資金` : '請選擇公會';
    if (pB) pB.textContent = ai ? '對手：AI 魔王' : b ? `基礎 ${baseStake()} + 加碼 ${b.extra} = ${b.stake} 公會資金` : '請選擇對手公會';
    document.querySelectorAll('[data-gw-ai-only]').forEach(el => { el.style.display = ai ? 'none' : ''; });
    document.querySelectorAll('[data-gw-ai-card]').forEach(el => { el.style.display = ai ? '' : 'none'; });
    const extraA = $('gw-extra-a');
    const extraB = $('gw-extra-b');
    if (extraA) extraA.disabled = ai;
    if (extraB) extraB.disabled = ai;
  }

  function renderTeacherWarSettings() {
    if (!isTeacher()) return '';
    return `<section class="guild-panel gw-panel gw-teacher-settings">
      <div class="guild-panel-title">🛠️ 教師後台｜公會戰爭設定</div>
      <div class="gw-teacher-setting-row">
        <label for="gw-base-stake">每方基礎押注</label>
        <input id="gw-base-stake" type="number" min="0" max="1000000" step="10" value="${baseStake()}">
        <button class="guild-btn primary" data-gw-action="save-settings">儲存設定</button>
      </div>
      <p class="gw-note">可設為 0 進行無押金測試。此設定只影響之後建立的新挑戰；已建立或已確認的戰局不會被追溯修改。追加上限仍為 ${EXTRA_CAP}，敗方返還上限仍為 ${LOSER_REFUND}。</p>
    </section>`;
  }

  function saveWarSettings() {
    if (!isTeacher()) return alert('請先登入教師後台，才能調整公會戰爭設定。');
    const input = $('gw-base-stake');
    const value = Number(input?.value);
    if (!Number.isFinite(value) || value < 0 || value > 1000000) return alert('基礎押注請輸入 0～1,000,000 的有效數值。');
    const next = Math.floor(value);
    pointsData.guildWarSettings.baseStake = next;
    addWarLog(`教師將每方基礎押注調整為 ${next}。`);
    saveAndRender();
  }

  function renderCreatePanel() {
    const guildList = guilds();
    const canCreate = guildList.length > 0;
    return `<section class="gw-hero">
      <div><div class="gw-eyebrow">GUILD WAR SYSTEM · V11.6.4</div><h2>🏆 公會戰爭中心</h2><p>這裡進行的是公會整體對抗，與「戰鬥冒險」中的個人角色 PvP 分開計算。</p></div>
      <div class="gw-hero-stat"><small>目前押注規則</small><b>${baseStake()} + 自由加碼</b><span>敗方最高返還 100，其餘由勝方取得</span></div>
    </section>
    <div class="gw-layout">
      <section class="guild-panel gw-panel">
        <div class="guild-panel-title">⚔️ 建立新的挑戰</div>
        ${canCreate ? `<div class="gw-form-grid">
          <label>挑戰類型<select id="gw-type"><option value="guild">公會對公會</option><option value="ai">AI 魔王試煉</option></select></label>
          <label>遊戲模式<select id="gw-mode">${GAME_MODES.map(x => `<option value="${x.id}" ${x.ready?'':'disabled'}>${x.icon} ${x.name}${x.ready?'':'｜尚未開放'}</option>`).join('')}</select></label>
        </div>
        <div class="gw-sides">
          <article class="gw-side gw-side-a"><div class="gw-side-label">A 方 · 挑戰方</div><label>所屬公會<select id="gw-guild-a">${makeGuildOptions(guildList[0]?.id)}</select></label><label>追加加碼（0–${EXTRA_CAP}）<input id="gw-extra-a" type="number" min="0" max="${EXTRA_CAP}" step="50" value="0"></label><div class="gw-calc" id="gw-preview-a">基礎 ${baseStake()} + 加碼 0 = ${baseStake()} 公會資金</div></article>
          <div class="gw-versus">VS</div>
          <article class="gw-side gw-side-b" data-gw-ai-only><div class="gw-side-label">B 方 · 應戰方</div><label>對手公會<select id="gw-guild-b">${makeGuildOptions(guildList[1]?.id || guildList[0]?.id)}</select></label><label>追加加碼（0–${EXTRA_CAP}）<input id="gw-extra-b" type="number" min="0" max="${EXTRA_CAP}" step="50" value="0"></label><div class="gw-calc" id="gw-preview-b">基礎 ${baseStake()} + 加碼 0 = ${baseStake()} 公會資金</div></article>
          <article class="gw-side gw-side-ai" data-gw-ai-card style="display:none"><div class="gw-side-label">B 方 · 試煉對手</div><div class="gw-ai-boss">👹</div><b>暗影魔王</b><p>保留獨立遊戲內建的 AI 對手與難度設定。</p><div class="gw-calc">AI 試煉不收取公會押注，也不產生公會資金。</div></article>
        </div>
        <div class="gw-rule-row"><span>雙方基礎押注</span><b>${baseStake()}／方</b><span>單方追加上限</span><b>${EXTRA_CAP}</b><span>敗方返還上限</span><b>${LOSER_REFUND}</b></div>
        <p class="gw-note">兩方可各自決定追加金額，金額不必相同。請由兩方代表依序確認；雙方確認後才會扣除公會資金並開啟遊戲。</p>
        <button class="guild-btn primary gw-create-btn" data-gw-action="create" ${canCreate?'':'disabled'}>建立挑戰並送出確認</button>` : '<div class="guild-empty">目前尚無公會。請先建立至少一個公會，再建立公會戰爭。</div>'}
      </section>
      <section class="guild-panel gw-panel gw-side-info"><div class="guild-panel-title">📜 戰爭制度</div>
        <div class="gw-rule-card"><b>① 雙方確認</b><p>公會對戰須由 A、B 雙方代表分別確認押注；AI 試煉只需挑戰方確認。</p></div>
        <div class="gw-rule-card"><b>② 押注鎖定</b><p>正式開戰時才扣除公會資金。對戰中離開頁面不會自動判勝，也不會重複發獎。</p></div>
        <div class="gw-rule-card"><b>③ 勝負結算</b><p>公會戰勝負只影響公會資金與公會戰績，不會冒充個人 PvP 勝場或角色經驗。</p></div>
        <div class="gw-rule-card"><b>④ 三款遊戲共用結算</b><p>魔導輪盤、二十一點與魔窟探險共用相同的公會資金結算；魔窟探險若平手，雙方全額退款。</p></div>
      </section>
    </div>${renderTeacherWarSettings()}`;
  }

  function renderPendingPanel(match) {
    const a = guildById(match.guildAId);
    const b = match.opponentType === 'ai' ? null : guildById(match.guildBId);
    const totalA = match.opponentType === 'ai' ? 0 : match.stakeA;
    const totalB = match.opponentType === 'ai' ? 0 : match.stakeB;
    return `<section class="guild-panel gw-panel"><div class="gw-status-line"><span class="gw-status pending">等待雙方確認</span><small>建立時間：${esc(match.createdAt)}</small></div>
      <div class="gw-match-head"><h3>⚔️ ${esc(a?.name || 'A 方公會')} <span>VS</span> ${esc(b?.name || '暗影魔王')}</h3><p>${esc(gameName(match.modeId))}｜${match.opponentType === 'ai' ? 'AI 試煉' : '公會對公會'}</p></div>
      <div class="gw-confirm-grid">
        <article class="gw-confirm-card"><small>A 方 · ${esc(a?.name || '公會不存在')}</small><b>💰 ${totalA}</b><span>${match.opponentType === 'ai' ? 'AI 試煉不押注' : `基礎 ${matchBaseStake(match)} + 加碼 ${match.extraA}`}</span><button class="guild-btn ${match.confirmedA?'success':'primary'}" data-gw-action="confirm-a" ${match.confirmedA?'disabled':''}>${match.confirmedA?'✓ A 方已確認':'A 方確認押注'}</button></article>
        ${match.opponentType === 'ai' ? `<article class="gw-confirm-card gw-ai-confirm"><small>B 方 · AI 對手</small><b>👹 暗影魔王</b><span>內建 AI 難度可於遊戲畫面選擇</span><span class="gw-confirmed-label">不需確認</span></article>` : `<article class="gw-confirm-card"><small>B 方 · ${esc(b?.name || '公會不存在')}</small><b>💰 ${totalB}</b><span>基礎 ${matchBaseStake(match)} + 加碼 ${match.extraB}</span><button class="guild-btn ${match.confirmedB?'success':'primary'}" data-gw-action="confirm-b" ${match.confirmedB?'disabled':''}>${match.confirmedB?'✓ B 方已確認':'B 方確認押注'}</button></article>`}
      </div>
      <p class="gw-note">${match.opponentType === 'ai' ? 'AI 試煉不會改變公會資金；完成後只留下試煉紀錄。' : '雙方完成確認後，系統會一次性鎖定押注並立即開啟遊戲。'} 非公會會長請先在上方「目前角色」切換為自己所屬公會的會長身分，或由導師代為確認。</p>
      <div class="gw-action-row"><button class="guild-btn muted" data-gw-action="cancel-pending">取消這場挑戰</button></div>
    </section>`;
  }

  function renderInterruptedPanel(match) {
    const a = guildById(match.guildAId);
    const b = match.opponentType === 'ai' ? null : guildById(match.guildBId);
    return `<section class="guild-panel gw-panel"><div class="gw-status-line"><span class="gw-status interrupted">戰局中斷／待導師處理</span><small>押注已鎖定，尚未收到有效勝負結果</small></div>
      <div class="gw-match-head"><h3>⚔️ ${esc(a?.name || 'A 方')} <span>VS</span> ${esc(b?.name || '暗影魔王')}</h3><p>${esc(gameName(match.modeId))}｜已重新整理或離開遊戲畫面，系統不會自動判定勝負。</p></div>
      <div class="gw-recovery-box"><b>目前鎖定的公會資金</b><p>A 方：${match.stakeA || 0}　${match.opponentType === 'ai' ? '' : `B 方：${match.stakeB || 0}`}</p><p>請由導師決定重新開始本場，或作廢並全額退回押注。重新開始不會再次扣款。</p></div>
      ${isTeacher() ? `<div class="gw-action-row"><button class="guild-btn primary" data-gw-action="restart">重新開始本場（不重複扣款）</button><button class="guild-btn danger" data-gw-action="void-refund">作廢並全額退款</button></div>` : '<p class="gw-note">請通知導師處理；在導師處理前，本場押注會維持鎖定。</p>'}
    </section>`;
  }

  function renderGamePanel(match) {
    return `<section class="guild-panel gw-game-panel"><div id="gw-game-stage" class="gw-game-stage">
      <div class="gw-stage-toolbar"><div><span class="gw-status playing">對戰進行中</span> <small>${esc(gameName(match.modeId))}｜${match.opponentType === 'ai' ? 'AI 試煉' : '公會對公會'}</small></div>
        <div class="gw-stage-actions"><span class="gw-stage-hint">🎮 兩方輪流操作；結束後由戰爭中心統一結算</span><button type="button" class="gw-fullscreen-btn" id="gw-fullscreen-btn" onclick="toggleGuildWarFullscreen()">⛶ 全螢幕顯示</button></div>
      </div>
      <iframe id="gw-game-frame" class="gw-game-frame" src="${esc(gameSource(match.modeId))}" title="公會對戰遊戲" allow="autoplay; fullscreen" allowfullscreen></iframe>
      <div class="gw-stage-footer">💡 按 Esc 可離開瀏覽器全螢幕；若瀏覽器不支援，系統會改用頁面全螢幕顯示。</div>
      </div><p class="gw-note gw-outside-note">請勿重新整理或切換離開此頁。若遊戲畫面中斷，系統會保留押注並要求導師重新開始或退款，不會直接發放獎勵。</p>
    </section>`;
  }

  function syncGuildWarFullscreenButton() {
    const stage = $('gw-game-stage');
    const button = $('gw-fullscreen-btn');
    if (!stage || !button) return;
    const active = document.fullscreenElement === stage || stage.classList.contains('gw-fullscreen-fallback');
    button.textContent = active ? '⤢ 離開全螢幕' : '⛶ 全螢幕顯示';
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  async function toggleGuildWarFullscreen() {
    const stage = $('gw-game-stage');
    if (!stage) return;
    const active = document.fullscreenElement === stage || stage.classList.contains('gw-fullscreen-fallback');
    if (active) {
      if (document.fullscreenElement === stage && document.exitFullscreen) {
        try { await document.exitFullscreen(); } catch (_) { stage.classList.remove('gw-fullscreen-fallback'); }
      } else {
        stage.classList.remove('gw-fullscreen-fallback');
      }
      syncGuildWarFullscreenButton();
      return;
    }
    if (stage.requestFullscreen) {
      try {
        await stage.requestFullscreen();
      } catch (_) {
        stage.classList.add('gw-fullscreen-fallback');
      }
    } else {
      stage.classList.add('gw-fullscreen-fallback');
    }
    syncGuildWarFullscreenButton();
  }

  function renderSettledPanel(match) {
    const a = guildById(match.guildAId);
    const b = match.opponentType === 'ai' ? null : guildById(match.guildBId);
    const isTie = match.winnerSide === -1;
    const winner = match.winnerSide === 0 ? (a?.name || 'A 方') : match.winnerSide === 1 ? (b?.name || '暗影魔王') : (isTie ? '平手' : '無');
    const heading = isTie ? '本場不分勝負' : match.opponentType === 'ai' && match.winnerSide === 1 ? '贏得試煉' : '取得勝利';
    return `<section class="guild-panel gw-panel"><div class="gw-status-line"><span class="gw-status settled">已完成結算</span><small>${esc(match.settledAt || '')}</small></div>
      <div class="gw-result"><div class="gw-result-crown">${isTie ? '🤝' : '🏆'}</div><h3>${esc(winner)} ${heading}</h3><p>${esc(gameName(match.modeId))}｜${match.opponentType === 'ai' ? 'AI 試煉' : '公會對公會'}</p></div>
      ${match.opponentType === 'ai' ? `<div class="gw-rule-row"><span>公會資金變動</span><b>0（AI 試煉不涉及押注）</b></div>` : match.winnerSide === -1 ? `<div class="gw-settlement-grid"><div><small>A 方全額退款</small><b>💰 ${money(match.refundA || match.stakeA)}</b></div><div><small>B 方全額退款</small><b>💰 ${money(match.refundB || match.stakeB)}</b></div><div><small>本場總押注</small><b>💰 ${money(match.totalPot)}</b></div></div>` : `<div class="gw-settlement-grid"><div><small>勝方取得</small><b>💰 ${money(match.payout)}</b></div><div><small>敗方返還</small><b>💰 ${money(match.loserRefund)}</b></div><div><small>本場總押注</small><b>💰 ${money(match.totalPot)}</b></div></div>`}
      <p class="gw-note">${esc(match.resultNote || '結果已記錄。')}</p><div class="gw-action-row"><button class="guild-btn primary" data-gw-action="new-match">建立下一場挑戰</button><button class="guild-btn muted" data-gw-action="history">查看戰爭紀錄</button></div>
    </section>`;
  }

  function renderHistoryPanel() {
    const matches = [...(pointsData.guildWarMatches || [])].filter(m => ['settled','void','cancelled'].includes(m.status)).slice().reverse();
    const rows = matches.map(m => {
      const a = guildById(m.guildAId);
      const b = m.opponentType === 'ai' ? null : guildById(m.guildBId);
      const winner = m.winnerSide === 0 ? (a?.name || 'A 方') : m.winnerSide === 1 ? (b?.name || 'AI') : (m.status === 'void' ? '作廢退款' : m.status === 'settled' ? '平手（全額退款）' : '未決');
      const status = m.status === 'settled' ? '已結算' : m.status === 'void' ? '已退款作廢' : '已取消';
      return `<div class="gw-history-row"><div><b>${esc(a?.name || 'A 方')} <span>VS</span> ${esc(b?.name || 'AI 魔王')}</b><small>${esc(m.createdAt || '')}｜${esc(gameName(m.modeId))}｜${status}</small></div><strong>${esc(winner)}</strong><small>${m.opponentType === 'ai' ? 'AI 試煉' : m.winnerSide === -1 ? `平手｜A 方退款 ${money(m.refundA || m.stakeA)}｜B 方退款 ${money(m.refundB || m.stakeB)}` : `勝方領取 ${money(m.payout)}｜敗方返還 ${money(m.loserRefund)}`}</small></div>`;
    }).join('');
    return `<section class="guild-panel gw-panel"><div class="guild-panel-title">📚 公會戰爭紀錄</div>${rows || '<div class="guild-empty">目前還沒有已完成的公會戰爭。</div>'}</section>`;
  }

  function renderWarContent() {
    const content = $(ROOT_ID)?.querySelector('.guild-content');
    if (!content) return;
    ensureWarData();
    const match = activeMatch();
    let panel = '';
    if (warView === 'history') panel = renderHistoryPanel();
    else if (match?.status === 'awaiting-confirmation') panel = renderPendingPanel(match);
    else if (match?.status === 'playing') panel = frameLaunchId === match.id ? renderGamePanel(match) : renderInterruptedPanel(match);
    else {
      const last = pointsData.guildWarMatches?.[0];
      panel = !forceCreateForm && last?.status === 'settled' ? renderSettledPanel(last) : renderCreatePanel();
    }
    content.innerHTML = `<div class="gw-subnav"><button class="${warView!=='history'?'active':''}" data-gw-tab="challenge">⚔️ 挑戰中心</button><button class="${warView==='history'?'active':''}" data-gw-tab="history">📚 戰爭紀錄</button></div>${panel}`;
    const frame = $('gw-game-frame');
    if (frame && match?.status === 'playing') {
      const sendSetup = () => {
        const ga = guildById(match.guildAId);
        const gb = match.opponentType === 'ai' ? null : guildById(match.guildBId);
        frame.contentWindow?.postMessage({
          type: 'guild-war-setup',
          matchId: match.id,
          config: {
            mode: String(match.modeId),
            opponent: match.opponentType === 'ai' ? '1' : '0',
            difficulty: '1',
            nameA: ga?.name || 'A 方公會',
            nameB: gb?.name || '暗影魔王',
            tacticalPoints: 10
          }
        }, '*');
      };
      frame.addEventListener('load', sendSetup, { once:true });
    }
    previewCreateForm();
  }

  function decorateWarTab() {
    const root = $(ROOT_ID);
    const nav = root?.querySelector('.guild-tabs');
    if (!root || !nav) return;
    const existing = nav.querySelector('[data-gw-tab="root"]');
    if (!existing) nav.insertAdjacentHTML('beforeend', '<button class="guild-tab" data-gw-tab="root">🏆 公會戰爭</button>');
    nav.querySelectorAll('.guild-tab').forEach(btn => {
      if (btn.dataset.gwTab === 'root') btn.classList.toggle('active', warTabActive);
      else if (warTabActive) btn.classList.remove('active');
    });
    if (warTabActive) renderWarContent();
  }

  function createChallenge() {
    ensureWarData();
    if (activeMatch()) return alert('目前已有一場尚未完成的公會戰爭，請先處理該場戰局。');
    const type = $('gw-type')?.value || 'guild';
    const modeId = String($('gw-mode')?.value || '20');
    const mode = GAME_MODES.find(x => x.id === modeId);
    if (!mode || !mode.ready) return alert('這個遊戲模式尚未開放。');
    const gidA = String($('gw-guild-a')?.value || '');
    const gidB = String($('gw-guild-b')?.value || '');
    const gA = guildById(gidA);
    const gB = type === 'ai' ? null : guildById(gidB);
    if (!gA) return alert('請先選擇 A 方公會。');
    if (type !== 'ai' && (!gB || gidA === gidB)) return alert('請選擇兩個不同的公會進行對戰。');
    const extraA = Math.min(EXTRA_CAP, Math.floor(amount($('gw-extra-a')?.value)));
    const extraB = type === 'ai' ? 0 : Math.min(EXTRA_CAP, Math.floor(amount($('gw-extra-b')?.value)));
    const configuredBaseStake = baseStake();
    const stakeA = type === 'ai' ? 0 : configuredBaseStake + extraA;
    const stakeB = type === 'ai' ? 0 : configuredBaseStake + extraB;
    if (type !== 'ai' && amount(gA.guildFund) < stakeA) return alert(`${gA.name} 的公會資金不足，需要 ${stakeA}，目前只有 ${money(gA.guildFund)}。`);
    if (type !== 'ai' && amount(gB.guildFund) < stakeB) return alert(`${gB.name} 的公會資金不足，需要 ${stakeB}，目前只有 ${money(gB.guildFund)}。`);

    const match = {
      id: `gw_${Date.now()}_${Math.floor(Math.random()*100000)}`,
      opponentType: type === 'ai' ? 'ai' : 'guild',
      modeId,
      guildAId: gidA,
      guildBId: type === 'ai' ? '' : gidB,
      baseStake: type === 'ai' ? 0 : configuredBaseStake,
      extraA, extraB, stakeA, stakeB,
      totalPot: 0, payout: 0, loserRefund: 0,
      confirmedA: false, confirmedB: type === 'ai',
      status: 'awaiting-confirmation',
      createdAt: nowLabel(),
      restartCount: 0
    };
    forceCreateForm = false;
    pointsData.guildWarMatches.unshift(match);
    pointsData.guildWarMatches.length = Math.min(pointsData.guildWarMatches.length, 100);
    addWarLog(`建立公會戰爭：「${gA.name}」${type === 'ai' ? '挑戰 AI 魔王' : `對戰「${gB.name}」`}，模式 ${gameName(modeId)}。`);
    saveAndRender();
  }

  function confirmSide(side) {
    const match = activeMatch();
    if (!match || match.status !== 'awaiting-confirmation') return;
    const isA = side === 'A';
    const guild = guildById(isA ? match.guildAId : match.guildBId);
    if (!guild) return alert('找不到對應的公會資料，請取消本場並重新建立。');
    if (!canConfirmFor(guild)) return alert(`請切換為「${guild.name}」的會長身分，再由該方確認押注；導師也可以代為確認。`);
    if (isA) match.confirmedA = true; else match.confirmedB = true;
    addWarLog(`「${guild.name}」已確認本場公會戰爭押注。`);
    const complete = match.confirmedA && match.confirmedB;
    if (complete) {
      const a = guildById(match.guildAId);
      const b = match.opponentType === 'ai' ? null : guildById(match.guildBId);
      if (!a || (match.opponentType === 'guild' && !b)) return alert('公會資料已變更，無法開始。');
      if (match.opponentType === 'guild' && (amount(a.guildFund) < match.stakeA || amount(b.guildFund) < match.stakeB)) {
        match.confirmedA = false; match.confirmedB = false;
        saveAndRender();
        return alert('確認期間公會資金已變動，雙方確認已重置，請重新確認。');
      }
      if (match.opponentType === 'guild') {
        a.guildFund = money(amount(a.guildFund) - match.stakeA);
        b.guildFund = money(amount(b.guildFund) - match.stakeB);
        match.totalPot = money(match.stakeA + match.stakeB);
      }
      match.status = 'playing';
      match.startedAt = nowLabel();
      frameLaunchId = match.id;
      addWarLog(`公會戰爭正式開始：「${a.name}」${b ? ` VS 「${b.name}」` : ' VS AI 魔王'}；${match.opponentType === 'ai' ? 'AI 試煉不涉及資金' : `押注池 ${match.totalPot}。`}`);
    }
    saveAndRender();
  }

  function cancelPending() {
    const match = activeMatch();
    if (!match || match.status !== 'awaiting-confirmation') return;
    if (!isTeacher()) return alert('只有導師可以取消尚未完成確認的挑戰。');
    if (!confirm('確定取消這場尚未開戰的挑戰？此時尚未扣除任何公會資金。')) return;
    match.status = 'cancelled'; match.cancelledAt = nowLabel();
    addWarLog('導師取消了一場尚未開戰的公會挑戰。');
    saveAndRender();
  }

  function restartInterrupted() {
    const match = activeMatch();
    if (!match || match.status !== 'playing' || !isTeacher()) return;
    if (!confirm('重新開始此場遊戲？已鎖定的押注不會再次扣除。')) return;
    match.restartCount = amount(match.restartCount) + 1;
    match.lastRestartAt = nowLabel();
    addWarLog(`導師重新開始中斷戰局（第 ${match.restartCount} 次），不重複扣款。`);
    frameLaunchId = match.id;
    saveAndRender();
  }

  function voidAndRefund() {
    const match = activeMatch();
    if (!match || match.status !== 'playing' || !isTeacher()) return;
    if (!confirm('確定作廢本場並全額退回押注？此操作不會記錄勝方。')) return;
    if (match.opponentType === 'guild') {
      const a = guildById(match.guildAId), b = guildById(match.guildBId);
      if (a) a.guildFund = money(amount(a.guildFund) + match.stakeA);
      if (b) b.guildFund = money(amount(b.guildFund) + match.stakeB);
    }
    match.status = 'void'; match.voidedAt = nowLabel(); match.resultNote = '戰局中斷，由導師作廢並全額退回押注。';
    addWarLog(`導師作廢中斷戰局並全額退款（${match.stakeA}／${match.stakeB}）。`);
    frameLaunchId = null;
    saveAndRender();
  }

  function settleResult(match, winnerIndex) {
    if (!match || match.status !== 'playing') return false;
    const result = Number(winnerIndex);
    if (![0,1,-1].includes(result)) return false;
    match.winnerSide = result;
    match.settledAt = nowLabel();
    if (result === -1) {
      match.payout = 0; match.loserRefund = 0;
      if (match.opponentType === 'ai') {
        match.totalPot = 0;
        match.resultNote = '魔窟探險平手；AI 試煉不涉及公會資金。';
      } else {
        const a = guildById(match.guildAId), b = guildById(match.guildBId);
        if (!a || !b) return false;
        a.guildFund = money(amount(a.guildFund) + match.stakeA);
        b.guildFund = money(amount(b.guildFund) + match.stakeB);
        match.totalPot = money(match.stakeA + match.stakeB);
        match.refundA = money(match.stakeA); match.refundB = money(match.stakeB);
        match.resultNote = `雙方平手，已全額退款：${a.name} 退回 ${match.refundA}，${b.name} 退回 ${match.refundB}。`;
      }
    } else if (match.opponentType === 'ai') {
      match.payout = 0; match.loserRefund = 0; match.totalPot = 0;
      const a = guildById(match.guildAId);
      match.resultNote = match.winnerSide === 0 ? `${a?.name || '挑戰公會'}擊敗 AI 魔王。` : 'AI 魔王取得勝利；本場不涉及公會資金。';
      if (a) {
        a.aiTrialWins = amount(a.aiTrialWins) + (match.winnerSide === 0 ? 1 : 0);
        a.aiTrialLosses = amount(a.aiTrialLosses) + (match.winnerSide === 1 ? 1 : 0);
      }
    } else {
      const a = guildById(match.guildAId), b = guildById(match.guildBId);
      if (!a || !b) return false;
      const winner = match.winnerSide === 0 ? a : b;
      const loser = match.winnerSide === 0 ? b : a;
      const refund = Math.min(LOSER_REFUND, match.winnerSide === 0 ? match.stakeB : match.stakeA);
      const payout = Math.max(0, money(match.totalPot - refund));
      winner.guildFund = money(amount(winner.guildFund) + payout);
      loser.guildFund = money(amount(loser.guildFund) + refund);
      winner.warWins = amount(winner.warWins) + 1;
      winner.warPoints = amount(winner.warPoints) + 3;
      loser.warLosses = amount(loser.warLosses) + 1;
      match.payout = payout; match.loserRefund = refund;
      match.resultNote = `勝方「${winner.name}」取得 ${payout} 公會資金；敗方「${loser.name}」返還 ${refund}。`;
    }
    match.status = 'settled';
    addWarLog(match.opponentType === 'ai' ? `AI 試煉結束：${match.resultNote}` : match.resultNote);
    frameLaunchId = null;
    return true;
  }

  function handleFrameMessage(event) {
    const frame = $('gw-game-frame');
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data || {};
    if (data.type === 'guild-war-ready') {
      const match = activeMatch();
      if (match?.status === 'playing' && frameLaunchId === match.id) {
        frame.contentWindow.postMessage({ type:'guild-war-setup', matchId:match.id, config: {
          mode:String(match.modeId), opponent:match.opponentType === 'ai' ? '1' : '0', difficulty:'1',
          nameA:guildById(match.guildAId)?.name || 'A 方公會',
          nameB:match.opponentType === 'ai' ? '暗影魔王' : (guildById(match.guildBId)?.name || 'B 方公會'),
          tacticalPoints:10
        } }, '*');
      }
      return;
    }
    if (data.type !== 'guild-war-result') return;
    const match = activeMatch();
    if (!match || match.status !== 'playing' || String(data.matchId) !== String(match.id) || frameLaunchId !== match.id) return;
    if (String(data.mode) !== String(match.modeId)) return;
    if (Boolean(data.ai) !== (match.opponentType === 'ai')) return;
    const winner = Number(data.winnerIndex);
    if (![0,1,-1].includes(winner)) return;
    if (winner === -1 && String(match.modeId) !== '22') return;
    if (settleResult(match, winner)) saveAndRender();
  }

  function onRootClick(event) {
    const target = event.target;
    const tab = target.closest('[data-gw-tab]');
    if (tab) {
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      if (tab.dataset.gwTab === 'root') { warTabActive = true; warView = 'challenge'; forceCreateForm = false; }
      else if (tab.dataset.gwTab === 'history') { warTabActive = true; warView = 'history'; }
      else { warTabActive = true; warView = 'challenge'; }
      if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
      return;
    }
    const dissolveButton = target.closest('[data-action="dissolve-guild"]');
    const lockedMatch = activeMatch();
    if (dissolveButton && lockedMatch?.status === 'playing') {
      const gid = String(dissolveButton.dataset.gid || '');
      if ([String(lockedMatch.guildAId), String(lockedMatch.guildBId)].includes(gid)) {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        alert('此公會仍有一場押注中的公會戰爭，請先完成或退款後再解散。');
        return;
      }
    }
    const action = target.closest('[data-gw-action]');
    if (action) {
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      const a = action.dataset.gwAction;
      if (a === 'create') createChallenge();
      else if (a === 'confirm-a') confirmSide('A');
      else if (a === 'confirm-b') confirmSide('B');
      else if (a === 'cancel-pending') cancelPending();
      else if (a === 'restart') restartInterrupted();
      else if (a === 'void-refund') voidAndRefund();
      else if (a === 'save-settings') saveWarSettings();
      else if (a === 'new-match') { warView='challenge'; forceCreateForm=true; if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem(); }
      else if (a === 'history') { warView='history'; if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem(); }
      return;
    }
    const otherTab = target.closest('[data-action="tab"],[data-v111-tab]');
    if (otherTab && warTabActive) {
      warTabActive = false;
      frameLaunchId = null;
      // V11.5 的角色／個人 PvP 分頁由閉包內 renderWrapper 重繪，
      // 以 DOM 觀察器在重繪後補回公會戰爭入口。
    }
  }

  function onRootChange(event) {
    if (['guild-actor-select','guild-context-select'].includes(event.target.id) && warTabActive && activeMatch()?.status === 'playing') {
      // 既有 RPG 分頁會以閉包直接重繪；視為中斷，交由導師處理，不靜默重開遊戲。
      frameLaunchId = null;
    }
    if (['gw-type','gw-guild-a','gw-guild-b','gw-extra-a','gw-extra-b'].includes(event.target.id)) previewCreateForm();
  }

  function onRootInput(event) {
    if (['gw-extra-a','gw-extra-b'].includes(event.target.id)) previewCreateForm();
  }

  function install() {
    if (!ensureWarData()) return;
    const root = $(ROOT_ID);
    if (root && !root.dataset.guildWarBound) {
      // Capture phase keeps this module's controls separate from the legacy PvP handlers.
      root.addEventListener('click', onRootClick, true);
      root.addEventListener('change', onRootChange, true);
      root.addEventListener('input', onRootInput, true);
      root.dataset.guildWarBound = '1';
    }
    window.addEventListener('message', handleFrameMessage);
    document.addEventListener('fullscreenchange', syncGuildWarFullscreenButton);
    const previousRender = window.renderGuildSystem;
    if (typeof previousRender === 'function' && !window.__v116GuildWarWrapped) {
      window.renderGuildSystem = function(...args) {
        // Never tear down a live iframe because another extension requested a background refresh.
        if (warTabActive && activeMatch()?.status === 'playing' && frameLaunchId === activeMatch()?.id && $('gw-game-frame')) return;
        const result = previousRender.apply(this, args);
        decorateWarTab();
        return result;
      };
      window.__v116GuildWarWrapped = true;
    }
    if (root && typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(() => {
        const nav = root.querySelector('.guild-tabs');
        if (nav && !nav.querySelector('[data-gw-tab="root"]')) decorateWarTab();
      });
      observer.observe(root, { childList:true, subtree:true });
    }
    if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
  }

  window.toggleGuildWarFullscreen = toggleGuildWarFullscreen;
  window.GuildWarV116 = {
    version: '11.6.4',
    render: () => { warTabActive = true; if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem(); },
    openTab: (view='challenge') => { warTabActive = true; warView = view === 'history' ? 'history' : 'challenge'; forceCreateForm = false; if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem(); },
    diagnostics: () => ({ modes:GAME_MODES.map(x=>({id:x.id,name:x.name,ready:x.ready})), matches:(pointsData.guildWarMatches||[]).length, active:activeMatch()?.status || 'none' })
  };

  install();
})();
