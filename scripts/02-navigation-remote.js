
/* ========================= V10.6 enhancement layer ========================= */
(() => {
  'use strict';
  const MODES = [
    { id:'whiteboard', tab:'tab-wb', label:'📝 白板', group:'core' },
    { id:'points', tab:'tab-points', label:'⭐ 加分', group:'core' },
    { id:'light', tab:'tab-light', label:'💡 紅燈', group:'core' },
    { id:'custom-timer', tab:'tab-custom-timer', label:'⏱️ 計時', group:'core' },
    { id:'countdown', tab:'tab-countdown', label:'⏳ 任務', group:'core' },
    { id:'noise', tab:'tab-noise', label:'🔊 音量', group:'support' },
    { id:'marquee', tab:'tab-marquee', label:'📢 跑馬燈', group:'support' },
    { id:'target-days', tab:'tab-target-days', label:'📆 倒數日', group:'support' },
    { id:'guild', tab:'tab-guild', label:'🛡️ 公會管理', group:'support' },
    { id:'teacher-admin', tab:'tab-teacher-admin', label:'🔐 教師後台', group:'support', route:true },
    { id:'guild-character', tab:'tab-guild-character', label:'🧙 角色養成', group:'support', route:true },
    { id:'guild-battle', tab:'tab-guild-battle', label:'⚔️ 戰鬥冒險', group:'support', route:true },
    { id:'guild-war', tab:'tab-guild-war', label:'🏆 公會戰爭', group:'support', route:true }
  ];
  const DEFAULT_ORDER = MODES.map(x => x.id);
  const DEFAULT_ENABLED = ['whiteboard','points','light','custom-timer','countdown','guild'];
  const STORE_KEY = 'teacher_v106_common_tools';
  let prefs = loadPrefs();
  let teachingMode = false;
  let specialActiveMode = null;
  let sidebarCollapsed = false;
  let hostSocket = null;
  let hostToken = '';
  let hostPin = '';
  let hostInfo = null;
  let reconnectTimer = null;
  let lastRemoteSnapshot = 0;

  function safeRead(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw); }
    catch (e) { return fallback; }
  }
  function safeWrite(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function loadPrefs() {
    const raw = safeRead(STORE_KEY, null);
    if (!raw || !Array.isArray(raw.order) || !Array.isArray(raw.enabled)) return { order:DEFAULT_ORDER.slice(), enabled:DEFAULT_ENABLED.slice() };
    const order = [...new Set(raw.order.filter(id => MODES.some(m => m.id === id)))];
    DEFAULT_ORDER.forEach(id => { if (!order.includes(id)) order.push(id); });
    const enabled = [...new Set(raw.enabled.filter(id => MODES.some(m => m.id === id)))];
    return { order, enabled: enabled.length ? enabled : DEFAULT_ENABLED.slice() };
  }
  function persistPrefs() { safeWrite(STORE_KEY, prefs); }
  function modeDef(id) { return MODES.find(m => m.id === id); }
  function renderCommonNav(activeMode) {
    const nav = document.getElementById('dynamic-common-tools');
    if (!nav) return;
    const active = activeMode || specialActiveMode || (typeof currentMainMode !== 'undefined' ? currentMainMode : 'whiteboard');
    const ids = prefs.order.filter(id => prefs.enabled.includes(id));
    if (active && !ids.includes(active) && modeDef(active)) ids.push(active);
    nav.innerHTML = ids.map(id => {
      const m = modeDef(id); if (!m) return '';
      const activeClass = id === active ? ' btn-active' : '';
      const title = prefs.enabled.includes(id) ? m.label : `${m.label}（目前使用）`;
      return `<button id="${m.tab}" class="nav-pill${activeClass}" onclick="v106SelectTool('${id}')" title="${title}">${m.label}</button>`;
    }).join('');
  }
  function setTeachingMode(on) {
    teachingMode = !!on;
    document.body.classList.toggle('v106-teaching-mode', teachingMode);
    const btn = document.getElementById('teaching-mode-btn');
    if (btn) btn.textContent = teachingMode ? '🎒 備課模式' : '🎓 上課模式';
    if (btn) btn.title = teachingMode ? '切回完整備課介面' : '切換為精簡課堂操作介面';
    safeWrite('teacher_v106_teaching_mode', teachingMode);
    if (teachingMode) {
      if (typeof currentMainMode !== 'undefined' && !prefs.enabled.includes(currentMainMode) && prefs.enabled.length && typeof switchMode === 'function') switchMode(prefs.enabled[0]);
      if (typeof switchPointsView === 'function') switchPointsView('grid');
    }
  }
  function toggleTeachingMode() { setTeachingMode(!teachingMode); }
  function setSidebarCollapsed(on) {
    sidebarCollapsed = !!on;
    document.body.classList.toggle('v106-sidebar-collapsed', sidebarCollapsed);
    const btn = document.getElementById('sidebar-toggle-btn');
    if (btn) btn.textContent = sidebarCollapsed ? '☷ 展開側欄' : '☷ 側欄';
    safeWrite('teacher_v106_sidebar_collapsed', sidebarCollapsed);
  }
  function toggleSidebar() { setSidebarCollapsed(!sidebarCollapsed); }

  function openToolbox() {
    renderToolbox();
    const el = document.getElementById('v106-toolbox-overlay'); if (el) el.style.display = 'flex';
  }
  function closeToolbox(event) {
    if (event && event.target !== event.currentTarget) return;
    const el = document.getElementById('v106-toolbox-overlay'); if (el) el.style.display = 'none';
  }
  function renderToolbox() {
    const groups = {
      core: ['whiteboard','points','light','noise','countdown','custom-timer'],
      support: ['marquee','target-days'],
      classroom: []
    };
    const make = id => { const m = modeDef(id); return `<button class="v106-tool-button" onclick="v106SelectTool('${id}')">${m.label}</button>`; };
    document.getElementById('v106-tools-core').innerHTML = groups.core.map(make).join('');
    document.getElementById('v106-tools-support').innerHTML = groups.support.map(make).join('');
    document.getElementById('v106-tools-class').innerHTML = `
      <button class="v106-tool-button" onclick="v106OpenRightPanel('flow')">⏰ 課堂任務</button>
      <button class="v106-tool-button" onclick="v106OpenRightPanel('lunch')">🍱 午餐工作</button>
      <button class="v106-tool-button" onclick="openManager(); closeV106Toolbox();">🗒️ 白板排程</button>
      <button class="v106-tool-button" onclick="switchMode('points'); closeV106Toolbox();">📚 名單與獎勵管理</button>
      <button class="v106-tool-button" onclick="v106SelectTool('teacher-admin')">🔐 教師後台</button>
      <button class="v106-tool-button" onclick="v106SelectTool('guild-character')">🧙 角色養成</button>
      <button class="v106-tool-button" onclick="v106SelectTool('guild-battle')">⚔️ 戰鬥冒險</button>
      <button class="v106-tool-button" onclick="v106SelectTool('guild-war')">🏆 公會戰爭</button>`;
  }
  function selectTool(id) {
    closeToolbox();
    const special = ['teacher-admin','guild-character','guild-battle','guild-war'].includes(id);
    if (!special) {
      specialActiveMode = null;
      if (typeof switchMode === 'function') switchMode(id);
      return;
    }
    if (id === 'teacher-admin') {
      if (typeof switchMode === 'function') switchMode('points');
      const unlocked = typeof isStarAdminUnlocked !== 'undefined' && Boolean(isStarAdminUnlocked);
      if (!unlocked) document.getElementById('pts-star-admin-toggle-btn')?.click();
      else document.getElementById('pts-star-admin-toggle-btn')?.scrollIntoView({behavior:'smooth',block:'center'});
    } else {
      if (typeof switchMode === 'function') switchMode('guild');
      if (id === 'guild-character') window.GuildRPGV111?.openTab?.('character');
      if (id === 'guild-battle') window.GuildRPGV111?.openTab?.('battle');
      if (id === 'guild-war') window.GuildWarV116?.openTab?.('challenge');
    }
    specialActiveMode = id;
    renderCommonNav(id);
  }
  function openRightPanel(which) {
    setSidebarCollapsed(false);
    if (typeof switchRightPanel === 'function') switchRightPanel(which);
    closeToolbox();
  }
  function openCommonSettings() {
    closeToolbox(); renderPrefsList();
    const el = document.getElementById('v106-settings-overlay'); if (el) el.style.display = 'flex';
  }
  function closeSettings(event) {
    if (event && event.target !== event.currentTarget) return;
    const el = document.getElementById('v106-settings-overlay'); if (el) el.style.display = 'none';
  }
  function renderPrefsList() {
    const list = document.getElementById('v106-common-tools-list'); if (!list) return;
    list.innerHTML = prefs.order.map((id, idx) => {
      const m = modeDef(id); if (!m) return '';
      const checked = prefs.enabled.includes(id) ? 'checked' : '';
      return `<div class="v106-pref-row" data-mode="${id}">
        <label class="v106-pref-name"><input type="checkbox" ${checked} onchange="v106SetModeEnabled('${id}', this.checked)"><span>${m.label}</span></label>
        <span style="color:#94a3b8;font-size:.77rem;">${idx+1}</span>
        <div class="v106-order-buttons"><button type="button" onclick="v106MoveMode('${id}',-1)" ${idx===0?'disabled':''} aria-label="上移">↑</button><button type="button" onclick="v106MoveMode('${id}',1)" ${idx===prefs.order.length-1?'disabled':''} aria-label="下移">↓</button></div>
      </div>`;
    }).join('');
  }
  function setModeEnabled(id, enabled) {
    if (enabled && !prefs.enabled.includes(id)) prefs.enabled.push(id);
    if (!enabled) {
      if (prefs.enabled.length <= 1) { alert('至少需要保留一項常用工具。'); renderPrefsList(); return; }
      prefs.enabled = prefs.enabled.filter(x => x !== id);
    }
    persistPrefs(); renderPrefsList(); renderCommonNav();
  }
  function moveMode(id, delta) {
    const i = prefs.order.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= prefs.order.length) return;
    [prefs.order[i], prefs.order[j]] = [prefs.order[j], prefs.order[i]];
    persistPrefs(); renderPrefsList(); renderCommonNav();
  }
  function saveCommonSettings() {
    if (!prefs.enabled.length) { alert('至少需要保留一項常用工具。'); return; }
    persistPrefs(); renderCommonNav(); closeSettings();
  }
  function resetCommonSettings() {
    prefs = { order:DEFAULT_ORDER.slice(), enabled:DEFAULT_ENABLED.slice() };
    persistPrefs(); renderPrefsList(); renderCommonNav();
  }

  function openRemoteModal() {
    const overlay = document.getElementById('v106-remote-overlay');
    const content = document.getElementById('v106-remote-content');
    if (overlay) overlay.style.display = 'flex';
    if (!content) return;
    content.innerHTML = '<div class="v106-remote-loading">正在確認本機遠端服務……</div>';
    fetch('/api/info', { cache:'no-store' }).then(r => { if (!r.ok) throw new Error('本機遠端服務尚未啟動'); return r.json(); })
      .then(info => { hostInfo = info; hostPin = String(info.pin || ''); renderRemoteInfo(info); })
      .catch(() => {
        content.innerHTML = `<div style="padding:12px 2px;color:#475569;line-height:1.7;"><strong style="color:#b91c1c;">目前是單機開啟狀態，尚未啟動區網服務。</strong><p>請先解壓縮 V10.6 區網控制套件，雙擊「啟動教室助手.bat」，再由啟動後開啟的教室助手視窗進入此頁。不要直接以 file:// 雙擊 HTML 作為手機遙控主控端。</p><p style="margin-bottom:0;">單機模式下，原本的白板、加分、紅燈、計時與其他功能仍可正常使用。</p></div>`;
      });
  }
  function closeRemoteModal(event) {
    if (event && event.target !== event.currentTarget) return;
    const el = document.getElementById('v106-remote-overlay'); if (el) el.style.display = 'none';
  }
  function renderRemoteInfo(info) {
    const content = document.getElementById('v106-remote-content'); if (!content) return;
    const addresses = (info.addresses || []).filter(ip => ip && ip !== '127.0.0.1');
    const links = addresses.map(ip => ({ip, url:`http://${ip}:${info.port}/remote?pin=${encodeURIComponent(info.pin)}`}));
    const rows = links.length ? links.map(x => `<div class="v106-remote-ip-row"><div><div style="font-size:.76rem;color:#64748b;font-weight:800;">手機請開啟此網址</div><code>${escapeV106(x.url)}</code></div><button class="btn btn-blue" onclick="v106CopyText('${escapeV106(x.url)}')">複製連結</button></div>`).join('') : '<div style="color:#64748b;">尚未取得區網 IP，請確認電腦已連上 Wi-Fi 或區域網路。</div>';
    const online = hostSocket && hostSocket.readyState === WebSocket.OPEN;
    content.innerHTML = `<div class="v106-remote-status"><span class="v106-status-dot ${online?'online':''}"></span><span>${online?`主控端已連線 · ${Number(info.remoteCount)||0} 台手機已配對`:'本機服務已啟動，主控連線建立中'}</span></div>
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:13px;"><span style="font-weight:800;color:#475569;">本次配對碼</span><span class="v106-pin-box">${escapeV106(String(info.pin||''))}</span><button class="btn btn-gray" onclick="v106CopyText('${escapeV106(String(info.pin||''))}')">複製配對碼</button></div>
      <div class="v106-remote-ip-list">${rows}</div>
      <div style="color:#64748b;font-size:.82rem;margin-top:10px;">手機端可切換白板／加分／紅燈／任務／計時；加分與紅燈狀態會同步更新。連線後可一邊巡視教室、一邊操作講台畫面。</div>`;
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch (e) {} t.remove();
  }
  function escapeV106(value) { return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }

  function connectHost() {
    if (!hostToken || !/^https?:$/.test(location.protocol)) return;
    if (hostSocket && (hostSocket.readyState === WebSocket.OPEN || hostSocket.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    hostSocket = ws;
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({type:'hello', role:'host', token:hostToken}));
      sendSnapshot();
    });
    ws.addEventListener('message', event => {
      let msg; try { msg = JSON.parse(event.data); } catch (e) { return; }
      if (msg.type === 'action' && msg.action) applyRemoteAction(msg.action, msg.payload || {});
      if (msg.type === 'paired_count' && hostInfo) { hostInfo.remoteCount = msg.count; if (document.getElementById('v106-remote-overlay')?.style.display === 'flex') renderRemoteInfo(hostInfo); }
    });
    ws.addEventListener('close', () => {
      if (hostSocket === ws) hostSocket = null;
      clearTimeout(reconnectTimer); reconnectTimer = setTimeout(connectHost, 2500);
    });
    ws.addEventListener('error', () => { try { ws.close(); } catch (e) {} });
  }
  function buildSnapshot() {
    const now = new Date();
    let timerRemaining = (typeof ctRemainingSeconds !== 'undefined') ? Number(ctRemainingSeconds) || 0 : 0;
    if (typeof isCtRunning !== 'undefined' && isCtRunning && typeof ctEndAt !== 'undefined' && ctEndAt) timerRemaining = Math.max(0, Math.ceil((ctEndAt - Date.now()) / 1000));
    const students = (typeof pointsData !== 'undefined' && Array.isArray(pointsData.students)) ? pointsData.students.map(s => ({id:String(s.id), num:String(s.num), name:String(s.name), score:Number(s.score)||0})) : [];
    return {
      time: now.toLocaleTimeString('zh-TW', {hour12:false}),
      period: document.getElementById('current-period')?.textContent || '教室助手',
      mode: (typeof currentMainMode !== 'undefined') ? currentMainMode : 'whiteboard',
      step: (typeof currentPointsStep !== 'undefined') ? currentPointsStep : 1,
      students,
      lit: (typeof litBalls !== 'undefined' && Array.isArray(litBalls)) ? litBalls.map(Number) : [],
      balls: (typeof ballList !== 'undefined' && Array.isArray(ballList)) ? ballList.map(Number).slice(0,300) : [],
      timer: {remaining:timerRemaining, total:(typeof ctTotalSeconds !== 'undefined' ? Number(ctTotalSeconds)||0 : 0), running:(typeof isCtRunning !== 'undefined' ? !!isCtRunning : false)},
      task: {title:document.getElementById('cd-main-title')?.textContent || '今日課堂任務', time:document.getElementById('cd-time-info')?.textContent || '', left:document.getElementById('cd-time-left')?.textContent || '', next:document.getElementById('cd-next-preview')?.textContent || ''},
      schedule: (typeof weeklyTasks !== 'undefined' && Array.isArray(weeklyTasks[getAutoDetectWeekday()])) ? weeklyTasks[getAutoDetectWeekday()].map(t => ({time:t.time || '', name:t.name || ''})).slice(0,40) : [],
      updated: Date.now()
    };
  }
  function sendSnapshot() {
    if (!hostSocket || hostSocket.readyState !== WebSocket.OPEN) return;
    const now = Date.now(); if (now - lastRemoteSnapshot < 350) return;
    lastRemoteSnapshot = now;
    try { hostSocket.send(JSON.stringify({type:'snapshot', data:buildSnapshot()})); } catch (e) {}
  }
  function applyRemoteAction(action, payload) {
    try {
      switch (action) {
        case 'switchMode': if (['whiteboard','points','light','noise','countdown','custom-timer','marquee','target-days'].includes(payload.mode)) switchMode(payload.mode); break;
        case 'setStep': { const step = Number(payload.step); if ([1,2,3,5].includes(step)) setPointsStep(step); break; }
        case 'studentScore': { const id = String(payload.id || ''); const dir = Number(payload.direction); if (id && (dir === 1 || dir === -1)) adjustStudentScore(id, dir); break; }
        case 'allScore': { const dir = Number(payload.direction); if (dir === 1 || dir === -1) adjustAllClassPoints(dir); break; }
        case 'undo': undoLastScoreAction(); break;
        case 'toggleLight': { const n = Number(payload.number); if (Number.isInteger(n) && n >= 1 && n <= 500) toggleLightStatus(n); break; }
        case 'resetLights': resetAllLights(); break;
        case 'timerToggle': toggleCustomTimer(); break;
        case 'timerReset': resetCustomTimer(); break;
        case 'timerAdd': { const n = Number(payload.seconds); if (Number.isInteger(n) && n >= 1 && n <= 600) addTimerTime(n); break; }
        case 'timerSet': { const m = Math.max(0,Math.min(999,Number(payload.minutes)||0)); const sec = Math.max(0,Math.min(59,Number(payload.seconds)||0)); const a=document.getElementById('ct-min'), b=document.getElementById('ct-sec'); if (a&&b&&!isCtRunning) { a.value=m; b.value=sec; resetCustomTimer(); } break; }
        default: break;
      }
    } catch (err) { console.error('遠端指令執行失敗：', err); }
    sendSnapshot();
  }

  // expose only the callbacks referenced by inline controls
  Object.assign(window, {
    openV106Toolbox:openToolbox, closeV106Toolbox:closeToolbox,
    v106SelectTool:selectTool, v106OpenRightPanel:openRightPanel,
    openV106CommonSettings:openCommonSettings, closeV106Settings:closeSettings,
    v106SetModeEnabled:setModeEnabled, v106MoveMode:moveMode,
    saveV106CommonSettings:saveCommonSettings, resetV106CommonSettings:resetCommonSettings,
    toggleV106TeachingMode:toggleTeachingMode, toggleV106Sidebar:toggleSidebar,
    openV106RemoteModal:openRemoteModal, closeV106RemoteModal:closeRemoteModal,
    v106CopyText:copyText
  });

  window.addEventListener('DOMContentLoaded', () => {
    renderCommonNav();
    const savedTeaching = safeRead('teacher_v106_teaching_mode', false);
    const savedSidebar = safeRead('teacher_v106_sidebar_collapsed', false);
    setTeachingMode(!!savedTeaching); setSidebarCollapsed(!!savedSidebar);
    // Keep the original mode switch implementation and its data flow intact.
    const originalSwitchMode = window.switchMode;
    if (typeof originalSwitchMode === 'function') {
      window.switchMode = function(mode) {
        specialActiveMode = null;
        renderCommonNav(mode);
        originalSwitchMode(mode);
        renderCommonNav(mode);
        sendSnapshot();
      };
    }
    const main = document.querySelector('main');
    if (main) main.addEventListener('click', event => {
      const target = event.target.closest('button, input, select');
      if (target) sendSnapshot();
    }, true);
    setInterval(sendSnapshot, 1000);
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      fetch('/api/info', {cache:'no-store'}).then(r => r.ok ? r.json() : null).then(info => {
        if (info && info.hostToken) { hostToken = info.hostToken; hostPin = info.pin || ''; connectHost(); }
      }).catch(() => {});
    }
  });
})();
