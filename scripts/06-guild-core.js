
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const esc = value => (typeof escapeHtml === 'function'
    ? escapeHtml(String(value ?? ''))
    : String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])));
  const toNumber = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const money = value => Number(toNumber(value, 0).toFixed(2));
  const roundWhole = (value, mode) => mode === 'ceil'
    ? Math.ceil(Number(value) - 1e-9)
    : Math.floor(Number(value) + 1e-9);

  let activeTab = 'overview';
  let activeGuildId = '';
  let cachedActorId = '';
  let guildStarSnapshot = new Map();
  let debtOffsetGuard = false;

  function todayKey() {
    const now = new Date(Date.now() + (typeof timeOffset !== 'undefined' ? timeOffset : 0));
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  function nowLabel() {
    const now = new Date(Date.now() + (typeof timeOffset !== 'undefined' ? timeOffset : 0));
    return `${todayKey()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
  function isTeacher() {
    return typeof isStarAdminUnlocked !== 'undefined' && Boolean(isStarAdminUnlocked);
  }
  function getStudents() {
    return (typeof pointsData !== 'undefined' && pointsData && Array.isArray(pointsData.students)) ? pointsData.students : [];
  }
  function findStudent(id) {
    return getStudents().find(s => String(s.id) === String(id));
  }
  function studentName(stu) {
    return stu ? `${stu.num != null ? `${stu.num}號 ` : ''}${stu.name || stu.id}` : '（學生資料不存在）';
  }
  function colorText(hex) {
    const raw = String(hex || '#2563eb').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(raw)) return '#ffffff';
    const vals = [0, 2, 4].map(i => parseInt(raw.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    const lum = 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
    return lum > 0.179 ? '#111827' : '#ffffff';
  }
  function validColor(color) {
    return /^#[0-9a-f]{6}$/i.test(String(color || '')) ? String(color) : '#2563eb';
  }
  function defaultGuildSettings() {
    return {
      createCost: 0,
      maxMembers: 5,
      taxMode: 'auto',
      taxTime: '16:00',
      lastTaxDate: '',
      taxPerMember: 1,
      conversionRate: 0.5,
      taxRoundingMode: 'floor',
      conversionRoundingMode: 'floor',
      cooldownDays: 7,
      bonusY: 1,
      costBonus: 8,
      costBadge: 12,
      costExpand: 25,
      donateRate: 1
    };
  }
  function ensureGuildSchema() {
    if (typeof pointsData !== 'object' || !pointsData) return null;
    const old = pointsData.guildSettings && typeof pointsData.guildSettings === 'object' ? pointsData.guildSettings : {};
    pointsData.guildSettings = Object.assign(defaultGuildSettings(), old);
    // v10.8 的 contribRate 是舊版單一折算倍率；新版本預設採用 50%，教師可在後台調整。
    if (!Number.isFinite(Number(pointsData.guildSettings.conversionRate))) pointsData.guildSettings.conversionRate = 0.5;
    if (!['auto', 'manual'].includes(pointsData.guildSettings.taxMode)) pointsData.guildSettings.taxMode = 'auto';
    if (!['floor', 'ceil'].includes(pointsData.guildSettings.taxRoundingMode)) pointsData.guildSettings.taxRoundingMode = 'floor';
    if (!['floor', 'ceil'].includes(pointsData.guildSettings.conversionRoundingMode)) pointsData.guildSettings.conversionRoundingMode = 'floor';
    if (!Array.isArray(pointsData.guilds)) pointsData.guilds = [];
    if (!Array.isArray(pointsData.guildQuests)) pointsData.guildQuests = [];
    if (!Array.isArray(pointsData.guildLogs)) pointsData.guildLogs = [];
    if (!Array.isArray(pointsData.guildTaxHistory)) pointsData.guildTaxHistory = [];
    pointsData.guilds.forEach(g => {
      if (!g || typeof g !== 'object') return;
      if (!Array.isArray(g.memberIds)) g.memberIds = [];
      g.memberIds = [...new Set(g.memberIds.map(String))].filter(id => Boolean(findStudent(id)));
      if (!Array.isArray(g.pendingInvites)) g.pendingInvites = [];
      g.pendingInvites = [...new Set(g.pendingInvites.map(String))].filter(id => Boolean(findStudent(id)));
      if (!g.id) g.id = `guild_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
      if (!g.name) g.name = '未命名公會';
      g.icon = String(g.icon || '🛡️').slice(0, 8);
      g.color = validColor(g.color);
      g.guildFund = Math.max(0, money(g.guildFund));
      g.extraMemberSlots = Math.max(0, Math.floor(toNumber(g.extraMemberSlots, 0)));
      if (typeof g.openRecruitment !== 'boolean') g.openRecruitment = true;
      if (!g.buffs || typeof g.buffs !== 'object') g.buffs = {};
      if (typeof g.buffs.nextSettlementBonusStars !== 'number') g.buffs.nextSettlementBonusStars = g.buffs.bonus ? toNumber(pointsData.guildSettings.bonusY, 1) : 0;
      if (typeof g.buffs.guildBadge !== 'boolean') g.buffs.guildBadge = Boolean(g.buffs.badge);
      if (!g.presidentId || !g.memberIds.includes(String(g.presidentId))) {
        const candidates = g.memberIds.map(findStudent).filter(Boolean).sort((a, b) => {
          const diff = toNumber(b.stars) - toNumber(a.stars);
          return diff || toNumber(a.num, 9999) - toNumber(b.num, 9999);
        });
        g.presidentId = candidates.length ? String(candidates[0].id) : '';
      } else {
        g.presidentId = String(g.presidentId);
      }
      if (!g.createdAt) g.createdAt = nowLabel();
    });
    getStudents().forEach(stu => {
      if (!Number.isFinite(Number(stu.guildTaxDebt))) stu.guildTaxDebt = 0;
      stu.guildTaxDebt = Math.max(0, money(stu.guildTaxDebt));
      if (typeof stu.guildTaxWarning !== 'boolean') stu.guildTaxWarning = stu.guildTaxDebt > 0;
      if (!Number.isFinite(Number(stu.guildCooldownUntil))) stu.guildCooldownUntil = 0;
    });
    return pointsData;
  }
  function addGuildLog(message) {
    const pd = ensureGuildSchema();
    if (!pd) return;
    pd.guildLogs.unshift(`[${nowLabel()}] ${String(message || '')}`);
    if (pd.guildLogs.length > 250) pd.guildLogs.length = 250;
  }
  function saveAll(render = true) {
    if (typeof savePointsData === 'function') savePointsData();
    if (render && typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
  }
  function getGuild(gid) {
    const pd = ensureGuildSchema();
    return pd ? pd.guilds.find(g => String(g.id) === String(gid)) : null;
  }
  function getGuildForStudent(sid) {
    const pd = ensureGuildSchema();
    return pd ? pd.guilds.find(g => (g.memberIds || []).some(id => String(id) === String(sid))) : null;
  }
  function getCurrentContextGuild() {
    const own = getGuildForStudent(actorId());
    if (!isTeacher()) return own;
    return getGuild(activeGuildId) || own || ensureGuildSchema()?.guilds?.[0] || null;
  }
  function membersOf(guild) {
    return (guild?.memberIds || []).map(findStudent).filter(Boolean);
  }
  function capacityOf(guild) {
    const cfg = pointsData.guildSettings;
    return Math.max(1, Math.floor(toNumber(cfg.maxMembers, 5)) + Math.floor(toNumber(guild.extraMemberSlots, 0)));
  }
  function actorId() {
    const el = $('guild-actor-select');
    return String(el?.value || cachedActorId || '');
  }
  function canManage(guild, actor = actorId()) {
    return isTeacher() || Boolean(guild && actor && String(guild.presidentId) === String(actor));
  }
  function requireStudentAuth(actionLabel = '公會操作') {
    if (isTeacher()) return true;
    if (typeof requireStudentActionAuth === 'function') return requireStudentActionAuth(actionLabel);
    alert('請先解鎖學生操作或教師後台。');
    return false;
  }
  function requirePresident(guild, actionLabel = '此操作') {
    if (isTeacher()) return true;
    if (!requireStudentAuth(actionLabel)) return false;
    if (!guild || String(guild.presidentId) !== actorId()) {
      alert('只有該公會會長或導師可以執行這項操作。');
      return false;
    }
    return true;
  }
  function isOnCooldown(stu) {
    const until = toNumber(stu?.guildCooldownUntil, 0);
    return until > Date.now();
  }
  function cooldownLabel(stu) {
    const until = toNumber(stu?.guildCooldownUntil, 0);
    if (until <= Date.now()) return '';
    const days = Math.max(1, Math.ceil((until - Date.now()) / 86400000));
    return `冷卻中（約 ${days} 天）`;
  }
  function writeStudentLedger(stu, category, title, delta) {
    if (!stu) return;
    if (!Array.isArray(stu.passbook)) stu.passbook = [];
    const currentTime = typeof formatDateTimeShort === 'function'
      ? formatDateTimeShort(new Date(Date.now() + (typeof timeOffset !== 'undefined' ? timeOffset : 0)))
      : nowLabel();
    stu.passbook.unshift({
      id: `guild_pb_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      time: currentTime,
      category,
      title,
      delta: Number(delta) || 0,
      balance: toNumber(stu.stars, 0)
    });
    if (stu.passbook.length > 200) stu.passbook.length = 200;
  }
  function transferPresidentToHighest(guild, reason = '') {
    if (!guild) return '';
    const candidates = membersOf(guild).filter(s => String(s.id) !== String(guild.presidentId)).sort((a, b) => {
      const diff = toNumber(b.stars) - toNumber(a.stars);
      return diff || toNumber(a.num, 9999) - toNumber(b.num, 9999);
    });
    const old = findStudent(guild.presidentId);
    if (candidates.length) {
      guild.presidentId = String(candidates[0].id);
      addGuildLog(`「${guild.name}」會長${old ? studentName(old) : '離任'}${reason}，自動由 ${studentName(candidates[0])} 接任（依持有星星排序）。`);
      return guild.presidentId;
    }
    guild.presidentId = '';
    addGuildLog(`「${guild.name}」目前沒有可接任的成員，會長暫缺。`);
    return '';
  }
  function removeMember(guild, sid, reason = '退出公會') {
    if (!guild) return false;
    sid = String(sid);
    const index = (guild.memberIds || []).findIndex(id => String(id) === sid);
    if (index < 0) return false;
    const stu = findStudent(sid);
    guild.memberIds.splice(index, 1);
    const days = Math.max(0, Math.floor(toNumber(pointsData.guildSettings.cooldownDays, 7)));
    if (stu) {
      stu.guildCooldownUntil = days > 0 ? Date.now() + days * 86400000 : 0;
      writeStudentLedger(stu, '公會紀錄', reason, 0);
    }
    guild.pendingInvites = (guild.pendingInvites || []).filter(id => String(id) !== sid);
    if (String(guild.presidentId) === sid) transferPresidentToHighest(guild, `（${reason}）`);
    addGuildLog(`${stu ? studentName(stu) : sid} 因「${reason}」離開「${guild.name}」，冷卻 ${days} 天。`);
    return true;
  }
  function removeInvitesForStudent(sid) {
    ensureGuildSchema().guilds.forEach(g => {
      g.pendingInvites = (g.pendingInvites || []).filter(id => String(id) !== String(sid));
    });
  }
  function addMember(guild, sid, source = '快速加入') {
    sid = String(sid);
    const stu = findStudent(sid);
    if (!guild || !stu) return { ok: false, message: '找不到公會或學生資料。' };
    if (getGuildForStudent(sid)) return { ok: false, message: '這位學生已經加入其他公會，必須先退出原公會。' };
    if (isOnCooldown(stu)) return { ok: false, message: `仍在退會冷卻期：${cooldownLabel(stu)}。` };
    if (guild.memberIds.length >= capacityOf(guild)) return { ok: false, message: '公會名額已滿；邀請不會保留名額，稍後有空位才能加入。' };
    guild.memberIds.push(sid);
    guild.pendingInvites = (guild.pendingInvites || []).filter(id => String(id) !== sid);
    if (!guild.presidentId) guild.presidentId = sid;
    removeInvitesForStudent(sid);
    stu.guildCooldownUntil = 0;
    addGuildLog(`${studentName(stu)} 透過「${source}」加入「${guild.name}」。`);
    return { ok: true, message: `${studentName(stu)} 已加入「${guild.name}」。` };
  }
  function setActiveGuild(gid) {
    activeGuildId = String(gid || '');
    renderGuildSystem();
  }
  function guildSelectOptions(selectedId = '') {
    const pd = ensureGuildSchema();
    return pd.guilds.map(g => `<option value="${esc(g.id)}" ${String(g.id) === String(selectedId) ? 'selected' : ''}>${esc(g.icon)} ${esc(g.name)}</option>`).join('');
  }
  function studentSelectOptions(selectedId = '', filter = null) {
    const list = getStudents().filter(stu => !filter || filter(stu));
    if (!list.length) return '<option value="">（目前沒有符合條件的學生）</option>';
    return list.map(stu => `<option value="${esc(stu.id)}" ${String(stu.id) === String(selectedId) ? 'selected' : ''}>${esc(studentName(stu))}｜⭐ ${toNumber(stu.stars, 0)}${stu.guildTaxWarning ? '｜⚠ 欠稅' : ''}</option>`).join('');
  }
  function memberRoleHtml(guild, stu) {
    const president = String(guild.presidentId) === String(stu.id);
    const warning = toNumber(stu.guildTaxDebt, 0) > 0 || stu.guildTaxWarning;
    return `<div class="guild-member-meta">${president ? '<span class="guild-role-pill">👑 會長</span>' : '<span class="guild-role-pill member">正式會員</span>'}${warning ? `<span class="guild-warning-pill">⚠ 欠稅 ${money(stu.guildTaxDebt)} ⭐</span>` : ''}</div>`;
  }
  function renderMemberRows(guild, actor) {
    const members = membersOf(guild);
    if (!members.length) return '<div class="guild-empty">尚無會員，請使用公開快速加入或會長邀請。</div>';
    return members.map(stu => {
      const manager = canManage(guild, actor);
      const president = String(guild.presidentId) === String(stu.id);
      const debt = toNumber(stu.guildTaxDebt, 0);
      const cooldown = cooldownLabel(stu);
      return `<div class="guild-member-row">
        <div class="guild-member-main"><strong>${esc(studentName(stu))}</strong><span>⭐ ${toNumber(stu.stars, 0)}</span>${memberRoleHtml(guild, stu)}${debt > 0 ? `<small class="guild-muted">欠稅將由後續獲得的星星優先抵免；${cooldown ? esc(cooldown) : '尚未退出'}</small>` : ''}</div>
        ${manager && !president ? `<button class="guild-small-btn danger" data-action="kick-member" data-gid="${esc(guild.id)}" data-sid="${esc(stu.id)}">移出公會</button>` : ''}
      </div>`;
    }).join('');
  }
  function openGuildModal(mode, guildId = '') {
    const root = $('guild-app');
    const pd = ensureGuildSchema();
    if (!root || !pd) return;
    const guild = guildId ? getGuild(guildId) : null;
    if (mode === 'create' && !isTeacher()) { openTeacherLogin(); return; }
    if (mode === 'edit' && guild && !requirePresident(guild, '編輯公會資料')) return;
    const title = mode === 'create' ? '建立公會' : '編輯公會';
    const founderOptions = studentSelectOptions('', stu => !getGuildForStudent(stu.id) && !isOnCooldown(stu));
    const modalContent = mode === 'create'
      ? `<h3>🏰 建立公會</h3><p class="guild-muted">選擇創始會長。會長會自動成為第一位會員。</p>
         <label>公會名稱<input id="guild-form-name" maxlength="24" placeholder="例如：星光守護隊"></label>
         <label>公會圖示<input id="guild-form-icon" maxlength="8" value="🛡️" placeholder="Emoji 圖示"></label>
         <label>公會主題色<div class="guild-color-row"><input type="color" id="guild-form-color" value="#2563eb"><span>可自由調整，文字會自動選擇黑色或白色以維持對比。</span></div></label>
         <label>創始會長／第一位會員<select id="guild-form-founder">${founderOptions}</select></label>
         <div class="guild-modal-note">目前建立費：${toNumber(pd.guildSettings.createCost, 0)} ⭐（若設定大於 0，將由創始會長支付）。</div>
         <div class="guild-modal-actions"><button class="guild-btn muted" data-action="close-modal">取消</button><button class="guild-btn primary" data-action="create-guild">建立公會</button></div>`
      : `<h3>🎨 編輯「${esc(guild?.name || '')}」</h3>
         <label>公會名稱<input id="guild-form-name" maxlength="24" value="${esc(guild?.name || '')}"></label>
         <label>公會圖示<input id="guild-form-icon" maxlength="8" value="${esc(guild?.icon || '🛡️')}"></label>
         <label>公會主題色<div class="guild-color-row"><input type="color" id="guild-form-color" value="${esc(validColor(guild?.color))}"><span>自由調配色彩；文字會依亮度自動切換黑／白。</span></div></label>
         <div class="guild-modal-actions"><button class="guild-btn muted" data-action="close-modal">取消</button><button class="guild-btn primary" data-action="update-guild" data-gid="${esc(guildId)}">儲存</button></div>`;
    const layer = $('guild-modal-backdrop');
    const body = $('guild-modal-body');
    if (!layer || !body) return;
    body.innerHTML = modalContent;
    layer.style.display = 'flex';
  }
  function closeGuildModal() {
    const layer = $('guild-modal-backdrop');
    if (layer) layer.style.display = 'none';
  }
  function createGuildFromForm() {
    if (!isTeacher()) { openTeacherLogin(); return; }
    const pd = ensureGuildSchema();
    const name = String($('guild-form-name')?.value || '').trim();
    const icon = String($('guild-form-icon')?.value || '🛡️').trim() || '🛡️';
    const color = validColor($('guild-form-color')?.value);
    const founderId = String($('guild-form-founder')?.value || '');
    const founder = findStudent(founderId);
    if (!name) { alert('請先輸入公會名稱。'); return; }
    if (pd.guilds.some(g => g.name.toLowerCase() === name.toLowerCase())) { alert('已經有同名公會，請更換名稱。'); return; }
    if (!founder) { alert('請先匯入學生名單，並指定一位創始會長。'); return; }
    if (getGuildForStudent(founderId)) { alert('創始會長已經是其他公會的會員。'); return; }
    if (isOnCooldown(founder)) { alert(`創始會長仍在退會冷卻期：${cooldownLabel(founder)}。`); return; }
    const cost = Math.max(0, toNumber(pd.guildSettings.createCost, 0));
    if (toNumber(founder.stars, 0) < cost) { alert(`${studentName(founder)} 的星星不足，無法支付 ${cost} ⭐ 建會費。`); return; }
    if (cost > 0) {
      founder.stars = toNumber(founder.stars, 0) - cost;
      writeStudentLedger(founder, '公會建立', `支付「${name}」建會費`, -cost);
    }
    const guild = {
      id: `guild_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      name, icon, color, createdAt: nowLabel(),
      presidentId: String(founder.id), memberIds: [String(founder.id)],
      pendingInvites: [], openRecruitment: true,
      guildFund: 0, extraMemberSlots: 0,
      buffs: { nextSettlementBonusStars: 0, guildBadge: false }
    };
    pd.guilds.push(guild);
    activeGuildId = guild.id;
    addGuildLog(`建立公會「${icon} ${name}」，由 ${studentName(founder)} 擔任首任會長。`);
    closeGuildModal();
    saveAll();
  }
  function updateGuildFromForm(gid) {
    const guild = getGuild(gid);
    if (!guild || !requirePresident(guild, '編輯公會資料')) return;
    const name = String($('guild-form-name')?.value || '').trim();
    const icon = String($('guild-form-icon')?.value || '🛡️').trim() || '🛡️';
    const color = validColor($('guild-form-color')?.value);
    if (!name) { alert('公會名稱不可空白。'); return; }
    if (pointsData.guilds.some(g => String(g.id) !== String(gid) && g.name.toLowerCase() === name.toLowerCase())) { alert('已有同名公會，請更換名稱。'); return; }
    guild.name = name;
    guild.icon = icon;
    guild.color = color;
    addGuildLog(`公會資料更新：「${name}」。`);
    closeGuildModal();
    saveAll();
  }
  function joinSelectedGuild(gid = '') {
    const sid = actorId();
    gid = String(gid || '');
    const guild = getGuild(gid);
    if (!requireStudentAuth('加入公會')) return;
    const stu = findStudent(sid);
    if (!guild || !stu) { alert('請先選擇學生與公會。'); return; }
    if (!guild.openRecruitment && !isTeacher()) { alert('此公會目前未開放公開招募，請等待會長邀請。'); return; }
    const result = addMember(guild, sid, '公開招募快速加入');
    if (!result.ok) { alert(result.message); return; }
    saveAll();
    alert(result.message);
  }
  function sendGuildInvites() {
    const guild = getCurrentContextGuild();
    const gid = String(guild?.id || '');
    if (!guild || !requirePresident(guild, '發出公會邀請')) return;
    const select = $('guild-invite-students');
    const ids = select ? Array.from(select.selectedOptions).map(o => String(o.value)).filter(Boolean) : [];
    if (!ids.length) { alert('請選擇至少一位要邀請的同學。'); return; }
    let added = 0;
    ids.forEach(sid => {
      if (!findStudent(sid) || guild.memberIds.includes(sid) || getGuildForStudent(sid)) return;
      if (!guild.pendingInvites.some(id => String(id) === sid)) {
        guild.pendingInvites.push(sid);
        added++;
      }
    });
    addGuildLog(`會長向 ${added} 位同學發出「${guild.name}」入會邀請。邀請不保留席位，接受時先到先得。`);
    saveAll();
    alert(`已送出 ${added} 份邀請。可邀請超過名額的人數；實際加入時以接受順序及當時剩餘席位為準。`);
  }
  function acceptGuildInvite(gid, sid) {
    const guild = getGuild(gid);
    sid = String(sid);
    const stu = findStudent(sid);
    if (!guild || !stu || !guild.pendingInvites.some(id => String(id) === sid)) return;
    if (!isTeacher() && actorId() !== sid) { alert('請先將「目前操作學生」切換成收到邀請的同學。'); return; }
    if (!requireStudentAuth('接受公會邀請')) return;
    const result = addMember(guild, sid, '接受會長邀請');
    if (!result.ok) { alert(result.message); return; }
    saveAll();
    alert(result.message);
  }
  function declineGuildInvite(gid, sid) {
    const guild = getGuild(gid);
    sid = String(sid);
    if (!guild || !guild.pendingInvites.some(id => String(id) === sid)) return;
    if (!isTeacher() && actorId() !== sid) { alert('請切換成收到邀請的同學，才能拒絕邀請。'); return; }
    if (!requireStudentAuth('拒絕公會邀請')) return;
    guild.pendingInvites = guild.pendingInvites.filter(id => String(id) !== sid);
    addGuildLog(`${studentName(findStudent(sid))} 拒絕「${guild.name}」的入會邀請。`);
    saveAll();
  }
  function quickInviteEligibility(stu) {
    return !getGuildForStudent(stu.id) && !isOnCooldown(stu);
  }
  function leaveGuild() {
    const sid = actorId();
    const guild = getGuildForStudent(sid);
    if (!guild || !requireStudentAuth('退出公會')) { if (!guild) alert('目前選擇的學生不是公會會員。'); return; }
    const stu = findStudent(sid);
    if (!confirm(`確定讓 ${studentName(stu)} 退出「${guild.name}」嗎？\n退出後將進入 ${pointsData.guildSettings.cooldownDays} 天冷卻期。`)) return;
    removeMember(guild, sid, '自行退出');
    saveAll();
  }
  function kickGuildMember(gid, sid) {
    const guild = getGuild(gid);
    const stu = findStudent(sid);
    if (!guild || !stu || !requirePresident(guild, '移出公會')) return;
    if (String(guild.presidentId) === String(sid) && !isTeacher()) { alert('會長不能直接移出自己；請先轉讓會長或使用退出公會。'); return; }
    if (!confirm(`確定將 ${studentName(stu)} 移出「${guild.name}」嗎？\n此操作會啟動 ${pointsData.guildSettings.cooldownDays} 天退會冷卻期。`)) return;
    removeMember(guild, sid, '會長移出');
    saveAll();
  }
  function transferGuildPresident(gid) {
    const guild = getGuild(gid);
    if (!guild || !requirePresident(guild, '轉讓會長')) return;
    const nextId = String($('guild-next-president')?.value || '');
    if (!guild.memberIds.includes(nextId)) { alert('新會長必須是目前公會會員。'); return; }
    if (nextId === String(guild.presidentId)) { alert('該同學已經是會長。'); return; }
    const old = findStudent(guild.presidentId);
    const next = findStudent(nextId);
    guild.presidentId = nextId;
    addGuildLog(`「${guild.name}」由 ${old ? studentName(old) : '原會長'} 手動轉讓給 ${studentName(next)}。`);
    saveAll();
  }
  function dissolveGuild(gid) {
    const pd = ensureGuildSchema();
    const guild = getGuild(gid);
    if (!guild || !requirePresident(guild, '解散公會')) return;
    if (!confirm(`確定解散「${guild.name}」嗎？\n所有會員都會退出並進入 ${pd.guildSettings.cooldownDays} 天冷卻期；公會資金及公會紀錄將一併刪除。`)) return;
    guild.presidentId = '';
    [...guild.memberIds].forEach(sid => removeMember(guild, sid, '公會解散'));
    pd.guilds = pd.guilds.filter(g => String(g.id) !== String(gid));
    addGuildLog(`公會「${guild.name}」已解散。`);
    activeGuildId = pd.guilds[0]?.id || '';
    saveAll();
  }
  function toggleGuildRecruitment(gid) {
    const guild = getGuild(gid);
    if (!guild || !requirePresident(guild, '切換公開招募')) return;
    guild.openRecruitment = !guild.openRecruitment;
    addGuildLog(`「${guild.name}」${guild.openRecruitment ? '開啟' : '關閉'}公開快速加入。`);
    saveAll();
  }
  function shopItems(guild) {
    const cfg = pointsData.guildSettings;
    return [
      { key: 'bonus', icon: '⭐', name: `下次結算全員 +${toNumber(cfg.bonusY, 1)} 星`, desc: '購買後，在下一次課堂星星結算時，向當時的公會成員發放一次。', cost: toNumber(cfg.costBonus, 8) },
      { key: 'badge', icon: '🏅', name: '公會榮譽徽章', desc: '為公會解鎖專屬徽章，顯示在公會名稱旁。', cost: toNumber(cfg.costBadge, 12) },
      { key: 'expand', icon: '➕', name: `擴增一個會員名額（第 ${Math.floor(toNumber(guild.extraMemberSlots, 0)) + 1} 次）`, desc: '永久增加本公會 1 個席位；每次擴充價格逐步提高，鼓勵長期經營。', cost: Math.ceil(toNumber(cfg.costExpand, 25) * (1 + 0.75 * Math.floor(toNumber(guild.extraMemberSlots, 0)))) }
    ];
  }
  function buyGuildItem(gid, key) {
    const guild = getGuild(gid);
    if (!guild || !requirePresident(guild, '公會商店購買')) return;
    const item = shopItems(guild).find(it => it.key === key);
    if (!item) return;
    if (toNumber(guild.guildFund, 0) < item.cost) { alert('公會資金不足，無法購買。'); return; }
    guild.guildFund = money(toNumber(guild.guildFund, 0) - item.cost);
    if (key === 'bonus') guild.buffs.nextSettlementBonusStars = toNumber(guild.buffs.nextSettlementBonusStars, 0) + toNumber(pointsData.guildSettings.bonusY, 1);
    if (key === 'badge') guild.buffs.guildBadge = true;
    if (key === 'expand') guild.extraMemberSlots = Math.max(0, toNumber(guild.extraMemberSlots, 0)) + 1;
    addGuildLog(`「${guild.name}」由會長採購「${item.name}」，花費 ${item.cost} 公會資金。`);
    saveAll();
  }
  function donateSelectedStars() {
    const sid = actorId();
    const stu = findStudent(sid);
    const guild = getGuildForStudent(sid);
    if (!stu || !guild) { alert('只有公會會員能自願捐獻星星。'); return; }
    if (!requireStudentAuth('公會自願捐獻')) return;
    const amount = toNumber($('guild-donate-amount')?.value, 0);
    if (!Number.isFinite(amount) || amount <= 0) { alert('請輸入大於 0 的捐獻星星數。'); return; }
    if (toNumber(stu.stars, 0) < amount) { alert('個人星星不足，無法捐獻。'); return; }
    const rate = Math.max(0, toNumber(pointsData.guildSettings.donateRate, 1));
    const gained = roundWhole(amount * rate, pointsData.guildSettings.conversionRoundingMode);
    stu.stars = money(toNumber(stu.stars, 0) - amount);
    guild.guildFund = money(toNumber(guild.guildFund, 0) + gained);
    writeStudentLedger(stu, '公會自願捐獻', `自願捐獻給「${guild.name}」`, -amount);
    addGuildLog(`${studentName(stu)} 自願捐獻 ${amount} ⭐，依倍率 ×${rate} 為「${guild.name}」增加 ${gained} 公會資金。`);
    saveAll();
    alert(`捐獻完成！公會資金增加 ${gained}。此為自願捐獻，不屬於稅收折算。`);
  }

  function createGuildQuestPrompt() {
    if (!isTeacher()) { openTeacherLogin(); return; }
    const title = (prompt('請輸入公會任務名稱：') || '').trim();
    if (!title) return;
    const rewardRaw = prompt('請輸入完成任務可獲得的公會資金：', '5');
    if (rewardRaw === null) return;
    const reward = Math.max(0, money(toNumber(rewardRaw, 0)));
    if (reward <= 0) { alert('獎勵資金必須大於 0。'); return; }
    pointsData.guildQuests.push({ id: `gq_${Date.now()}`, title, reward });
    addGuildLog(`導師新增公會任務「${title}」（獎勵 ${reward} 資金）。`);
    saveAll();
  }
  function issueGuildQuest(qid, gid = '') {
    if (!isTeacher()) { openTeacherLogin(); return; }
    const q = pointsData.guildQuests.find(x => String(x.id) === String(qid));
    const guild = getGuild(gid) || getCurrentContextGuild();
    if (!q || !guild) { alert('請選擇任務及要發放獎勵的公會。'); return; }
    guild.guildFund = money(toNumber(guild.guildFund, 0) + toNumber(q.reward, 0));
    addGuildLog(`「${guild.name}」完成任務「${q.title}」，獲得 +${q.reward} 公會資金。`);
    saveAll();
  }
  function deleteGuildQuest(qid) {
    if (!isTeacher()) { openTeacherLogin(); return; }
    const q = pointsData.guildQuests.find(x => String(x.id) === String(qid));
    if (!q || !confirm(`確定刪除任務「${q.title}」？`)) return;
    pointsData.guildQuests = pointsData.guildQuests.filter(x => String(x.id) !== String(qid));
    saveAll();
  }
  function saveGuildSettings() {
    const pd = ensureGuildSchema();
    if (!isTeacher()) { openTeacherLogin(); return; }
    const cfg = pd.guildSettings;
    const read = (id, fallback) => $(id) ? $(id).value : fallback;
    cfg.createCost = Math.max(0, toNumber(read('gcfg-create-cost', cfg.createCost), cfg.createCost));
    cfg.maxMembers = Math.max(1, Math.floor(toNumber(read('gcfg-max-members', cfg.maxMembers), cfg.maxMembers)));
    cfg.taxMode = read('gcfg-tax-mode', cfg.taxMode) === 'manual' ? 'manual' : 'auto';
    cfg.taxTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(read('gcfg-tax-time', cfg.taxTime)) ? read('gcfg-tax-time', cfg.taxTime) : '16:00';
    cfg.taxPerMember = Math.max(0, toNumber(read('gcfg-tax-per-member', cfg.taxPerMember), cfg.taxPerMember));
    cfg.conversionRate = Math.max(0, Math.min(5, toNumber(read('gcfg-conversion-rate', cfg.conversionRate), cfg.conversionRate)));
    cfg.taxRoundingMode = read('gcfg-tax-rounding', cfg.taxRoundingMode) === 'ceil' ? 'ceil' : 'floor';
    cfg.conversionRoundingMode = read('gcfg-conversion-rounding', cfg.conversionRoundingMode) === 'ceil' ? 'ceil' : 'floor';
    cfg.cooldownDays = Math.max(0, Math.min(3650, Math.floor(toNumber(read('gcfg-cooldown-days', cfg.cooldownDays), cfg.cooldownDays))));
    cfg.donateRate = Math.max(0, Math.min(5, toNumber(read('gcfg-donate-rate', cfg.donateRate), cfg.donateRate)));
    cfg.bonusY = Math.max(1, Math.floor(toNumber(read('gcfg-bonus-y', cfg.bonusY), cfg.bonusY)));
    cfg.costBonus = Math.max(0, toNumber(read('gcfg-cost-bonus', cfg.costBonus), cfg.costBonus));
    cfg.costBadge = Math.max(0, toNumber(read('gcfg-cost-badge', cfg.costBadge), cfg.costBadge));
    cfg.costExpand = Math.max(0, toNumber(read('gcfg-cost-expand', cfg.costExpand), cfg.costExpand));
    addGuildLog('導師更新公會稅務、招募冷卻及商店參數。');
    saveAll();
    alert('公會後台設定已儲存。');
  }
  function recordTaxHistory(item) {
    pointsData.guildTaxHistory.unshift(item);
    if (pointsData.guildTaxHistory.length > 60) pointsData.guildTaxHistory.length = 60;
  }
  function runGuildTax(manual = false) {
    const pd = ensureGuildSchema();
    if (!pd) return false;
    if (manual && !isTeacher()) { openTeacherLogin(); return false; }
    const cfg = pd.guildSettings;
    const today = todayKey();
    if (cfg.lastTaxDate === today) {
      if (manual) alert(`今日（${today}）已經執行過收稅，為避免重複扣款，本日不會再次收取。`);
      return false;
    }
    const due = Math.max(0, roundWhole(toNumber(cfg.taxPerMember, 1), cfg.taxRoundingMode));
    let totalCurrentCollected = 0;
    let totalArrearsCollected = 0;
    let totalFundAdded = 0;
    const details = [];
    const expelledNames = [];

    pd.guilds.forEach(guild => {
      let guildCurrentCollected = 0;
      const memberIds = [...(guild.memberIds || [])];
      memberIds.forEach(sid => {
        const stu = findStudent(sid);
        if (!stu) return;
        const oldDebt = Math.max(0, toNumber(stu.guildTaxDebt, 0));
        const wasWarned = Boolean(stu.guildTaxWarning) || oldDebt > 0;
        let balance = toNumber(stu.stars, 0);
        let remainingDebt = oldDebt;
        let paidArrears = Math.min(Math.max(0, balance), remainingDebt);
        balance -= paidArrears;
        remainingDebt -= paidArrears;
        const paidCurrent = Math.min(Math.max(0, balance), due);
        balance -= paidCurrent;
        const unpaidCurrent = Math.max(0, due - paidCurrent);
        remainingDebt += unpaidCurrent;
        stu.stars = balance;
        stu.guildTaxDebt = money(remainingDebt);
        stu.guildTaxWarning = remainingDebt > 0.000001;
        if (paidArrears > 0) {
          writeStudentLedger(stu, '公會稅務補繳', '補繳上期未繳公會稅（不列入資金折算）', -paidArrears);
          totalArrearsCollected += paidArrears;
        }
        if (paidCurrent > 0) {
          writeStudentLedger(stu, '公會定期稅', `本期公會稅（應繳 ${due} ⭐）`, -paidCurrent);
          guildCurrentCollected += paidCurrent;
          totalCurrentCollected += paidCurrent;
        }
        if (remainingDebt > 0.000001) {
          if (!wasWarned) {
            addGuildLog(`${studentName(stu)} 本期未能繳清公會稅，列為警示會員；尚欠 ${money(remainingDebt)} ⭐。`);
          } else {
            expelledNames.push(studentName(stu));
            removeMember(guild, sid, '連續收稅未清償，警示會員退出');
            addGuildLog(`${studentName(stu)} 在警示期間仍未清償舊欠稅及本期稅額，已自動退出「${guild.name}」。`);
          }
        } else {
          if (wasWarned) addGuildLog(`${studentName(stu)} 已補清公會稅務欠款，警示解除。`);
          stu.guildTaxDebt = 0;
          stu.guildTaxWarning = false;
        }
        details.push({ guildId: guild.id, guildName: guild.name, studentId: sid, studentName: studentName(stu), due, paidCurrent: money(paidCurrent), paidArrears: money(paidArrears), debtAfter: money(remainingDebt), expelled: wasWarned && remainingDebt > 0.000001 });
      });
      const fundGain = roundWhole(guildCurrentCollected * toNumber(cfg.conversionRate, 0.5), cfg.conversionRoundingMode);
      if (fundGain > 0) {
        guild.guildFund = money(toNumber(guild.guildFund, 0) + fundGain);
        totalFundAdded += fundGain;
      }
      addGuildLog(`「${guild.name}」本期收到新稅 ${money(guildCurrentCollected)} ⭐，折算倍率 ×${toNumber(cfg.conversionRate, 0.5)}（${cfg.conversionRoundingMode === 'ceil' ? '無條件進位' : '無條件捨去'}），公會資金 +${fundGain}。補繳舊欠稅 ${money(details.filter(x => x.guildId === guild.id).reduce((n, x) => n + x.paidArrears, 0))} ⭐ 不列入折算。`);
    });

    cfg.lastTaxDate = today;
    const taxRecord = {
      date: today,
      executedAt: nowLabel(),
      mode: manual ? 'manual' : 'auto',
      duePerMember: due,
      totalCurrentCollected: money(totalCurrentCollected),
      totalArrearsCollected: money(totalArrearsCollected),
      totalFundAdded,
      details
    };
    recordTaxHistory(taxRecord);
    addGuildLog(`${manual ? '導師手動' : '系統自動'}執行收稅完成：當期實收 ${money(totalCurrentCollected)} ⭐；舊欠稅補繳 ${money(totalArrearsCollected)} ⭐；公會資金增加 ${totalFundAdded}。`);
    saveAll();
    if (manual) {
      const kickText = expelledNames.length ? `\n自動退出公會：${[...new Set(expelledNames)].join('、')}` : '';
      alert(`收稅完成！\n當期實收：${money(totalCurrentCollected)} ⭐\n補繳舊欠稅：${money(totalArrearsCollected)} ⭐（不轉化）\n公會資金增加：${totalFundAdded}${kickText}`);
    }
    return true;
  }

  function applyGuildDebtOffsetOnSave() {
    if (debtOffsetGuard || !ensureGuildSchema()) return;
    debtOffsetGuard = true;
    try {
      const seen = new Set();
      getStudents().forEach(stu => {
        const sid = String(stu.id);
        seen.add(sid);
        const current = toNumber(stu.stars, 0);
        const previous = guildStarSnapshot.has(sid) ? guildStarSnapshot.get(sid) : current;
        const earned = current - previous;
        const debt = Math.max(0, toNumber(stu.guildTaxDebt, 0));
        if (earned > 0.000001 && debt > 0.000001) {
          const paid = Math.min(earned, debt);
          stu.stars = money(current - paid);
          stu.guildTaxDebt = money(debt - paid);
          if (stu.guildTaxDebt <= 0.000001) {
            stu.guildTaxDebt = 0;
            stu.guildTaxWarning = false;
            addGuildLog(`${studentName(stu)} 獲得星星後自動補繳 ${money(paid)} ⭐，欠稅已清償，警示解除。`);
          } else {
            stu.guildTaxWarning = true;
            addGuildLog(`${studentName(stu)} 獲得星星後自動補繳 ${money(paid)} ⭐，仍欠 ${stu.guildTaxDebt} ⭐。`);
          }
          writeStudentLedger(stu, '公會稅務補繳', '獲得星星優先抵免公會欠稅（不列入資金折算）', -paid);
        }
        guildStarSnapshot.set(sid, toNumber(stu.stars, 0));
      });
      for (const sid of [...guildStarSnapshot.keys()]) if (!seen.has(sid)) guildStarSnapshot.delete(sid);
    } finally {
      debtOffsetGuard = false;
    }
  }

  function taxHistoryHtml() {
    const history = pointsData.guildTaxHistory || [];
    if (!history.length) return '<div class="guild-empty">尚無收稅紀錄。</div>';
    return history.slice(0, 6).map(h => `<div class="guild-history-row"><strong>${esc(h.date || '')}</strong><span>當期實收 ${toNumber(h.totalCurrentCollected, 0)} ⭐</span><span>補繳 ${toNumber(h.totalArrearsCollected, 0)} ⭐（不折算）</span><b>公會資金 +${toNumber(h.totalFundAdded, 0)}</b></div>`).join('');
  }
  function renderOverview() {
    const pd = pointsData;
    if (!pd.guilds.length) return '<div class="guild-empty large">目前尚無公會。請由導師後台建立公會，指定一位創始會長；之後即可開放快速加入或由會長發出邀請。</div>';
    const own = getGuildForStudent(actorId());
    const visible = pd.guilds.slice().sort((a,b)=>toNumber(b.guildLevel,1)-toNumber(a.guildLevel,1)||toNumber(b.guildFund)-toNumber(a.guildFund));
    if (!visible.length) return '<div class="guild-empty large">目前沒有開放招募的公會。請等待會長邀請或由導師開放招募。</div>';
    return `<div class="guild-card-grid">${visible.map(g => {
      const members = membersOf(g);
      const owner = findStudent(g.presidentId);
      const ink = colorText(g.color);
      const status = members.length >= 2 ? '運作中' : '招募中';
      const badge = g.buffs?.guildBadge ? '<span class="guild-emblem">🏅 榮譽徽章</span>' : '';
      const alreadyInThisGuild = members.some(m => String(m.id) === actorId());
      return `<article class="guild-card" style="--guild-color:${esc(g.color)};--guild-ink:${ink}">
        <div class="guild-card-head"><div class="guild-card-title">${esc(g.icon)} ${esc(g.name)} ${badge}</div><span class="guild-status">${status}</span></div>
        <div class="guild-card-stats"><span>💰 資金 <b>${toNumber(g.guildFund, 0)}</b></span><span>👥 成員 <b>${members.length}/${capacityOf(g)}</b></span><span>🏰 規模 <b>Lv.${toNumber(g.guildLevel,1)}</b></span><span>📨 邀請 <b>${(g.pendingInvites || []).length}</b></span></div>
        <div class="guild-card-owner">👑 會長：${owner ? esc(studentName(owner)) : '尚未指派'}</div>
        <div class="guild-member-chips">${members.length ? members.map(m => `<span class="guild-member-chip">${String(m.id) === String(g.presidentId) ? '👑 ' : ''}${esc(m.name || m.id)}${m.guildTaxWarning ? ' ⚠️' : ''}</span>`).join('') : '<span class="guild-muted">尚無會員</span>'}</div>
        <div class="guild-card-foot"><span class="guild-open-pill ${g.openRecruitment ? 'open' : ''}">${g.openRecruitment ? '公開快速加入中' : '僅限邀請加入'}</span>${isTeacher() || alreadyInThisGuild ? `<button class="guild-btn small" data-action="manage-guild" data-gid="${esc(g.id)}">管理公會</button>` : !own && g.openRecruitment ? `<button class="guild-btn small primary" data-action="quick-join" data-gid="${esc(g.id)}">加入公會</button>` : ''}</div>
      </article>`;
    }).join('')}</div>`;
  }
  function renderRecruitment() {
    const pd = pointsData;
    if (!pd.guilds.length) return '<div class="guild-empty">建立公會後，才能進行邀請或公開招募。</div>';
    const actor = actorId();
    const own = getGuildForStudent(actor);
    const selected = isTeacher() ? (getCurrentContextGuild() || pd.guilds[0]) : own;
    const visibleForJoin = own ? [] : pd.guilds.filter(g => g.openRecruitment && membersOf(g).length < capacityOf(g));
    const joinCards = visibleForJoin.map(g => `<article class="guild-shop-item"><div class="guild-shop-icon">${esc(g.icon || '🛡️')}</div><div class="guild-shop-info"><strong>${esc(g.name)}</strong><p>${g.memberIds.length}/${capacityOf(g)} 位會員｜${g.openRecruitment ? '開放快速加入' : '僅限邀請'}</p></div><button class="guild-btn primary" data-action="quick-join" data-gid="${esc(g.id)}">加入這個公會</button></article>`).join('');
    const invitationGuilds = isTeacher() ? pd.guilds : pd.guilds.filter(g => (g.pendingInvites || []).some(id => String(id) === actor));
    const invites = invitationGuilds.map(g => {
      const pending = (g.pendingInvites || []).filter(id => isTeacher() || String(id) === actor).map(id => findStudent(id)).filter(Boolean);
      if (!pending.length) return '';
      return `<div class="guild-invite-group"><h4>${esc(g.icon)} ${esc(g.name)}｜待處理邀請 ${pending.length} 份</h4>${pending.map(stu => `<div class="guild-invite-row"><span>${esc(studentName(stu))}</span><div><button class="guild-btn small success" data-action="accept-invite" data-gid="${esc(g.id)}" data-sid="${esc(stu.id)}">接受</button><button class="guild-btn small muted" data-action="decline-invite" data-gid="${esc(g.id)}" data-sid="${esc(stu.id)}">拒絕</button></div></div>`).join('')}</div>`;
    }).join('') || '<div class="guild-empty">目前沒有待處理的邀請。</div>';
    const managerPanel = selected && canManage(selected, actor) ? `<section class="guild-panel"><div class="guild-panel-title">📨 ${esc(selected.name)}｜會長邀請招募</div>
      <label>選擇要邀請的學生（可複選）<select id="guild-invite-students" multiple size="7">${studentSelectOptions('', stu => !getGuildForStudent(stu.id) && !isOnCooldown(stu))}</select></label>
      <button class="guild-btn primary full" data-action="send-invites">📨 送出邀請（可超額邀請）</button>
      <p class="guild-hint">邀請不預約席位；接受時才檢查名額，先接受者先取得席位。邀請對象接受後會自動加入此公會。</p>
      <div class="guild-inline-row"><span>${selected.openRecruitment ? '目前開放公開快速加入' : '目前僅限邀請加入'}</span><button class="guild-btn ${selected.openRecruitment ? 'muted' : 'success'}" data-action="toggle-recruitment" data-gid="${esc(selected.id)}">${selected.openRecruitment ? '關閉公開招募' : '開放快速加入'}</button></div>
      </section>` : '';
    if (own && !isTeacher()) return `<section class="guild-panel"><div class="guild-panel-title">✅ 你目前所屬的公會</div><div class="guild-card" style="--guild-color:${esc(own.color)};--guild-ink:${colorText(own.color)}"><div class="guild-card-head"><div class="guild-card-title">${esc(own.icon)} ${esc(own.name)}</div><span class="guild-status">${String(own.presidentId) === actor ? '👑 會長' : '正式會員'}</span></div><p class="guild-muted">你已經是這個公會的成員。公會商店、成員名冊與戰鬥頁面都會自動使用這個公會，不需要再選擇公會。</p><div class="guild-card-stats"><span>💰 資金 <b>${money(own.guildFund)}</b></span><span>👥 成員 <b>${own.memberIds.length}/${capacityOf(own)}</b></span></div></div></section>${invites}${managerPanel}`;
    return `<div class="guild-panel-grid"><section class="guild-panel"><div class="guild-panel-title">⚡ 公開招募</div><p class="guild-muted">選擇一個開放中的公會即可快速加入。加入後，系統會自動顯示所屬公會，不必在各分頁重複選擇。</p>${own ? `<div class="guild-empty">目前操作角色已加入「${esc(own.name)}」。</div>` : (joinCards || '<div class="guild-empty">目前沒有可加入的公開公會。</div>')}</section>${managerPanel}</div><section class="guild-panel"><div class="guild-panel-title">📬 待處理邀請</div>${invites}</section>`;
  }
  function renderManagement() {
    const pd = pointsData;
    if (!pd.guilds.length) return '<div class="guild-empty">目前沒有可管理的公會。</div>';
    const guild = getCurrentContextGuild();
    if (!guild) return '<div class="guild-empty">目前操作學生尚未加入公會。加入後會自動顯示該公會的成員管理頁。</div>';
    const actor = actorId();
    const manager = canManage(guild, actor);
    const members = membersOf(guild);
    const presidentCandidates = members.map(s => `<option value="${esc(s.id)}" ${String(s.id) === String(guild.presidentId) ? 'selected' : ''}>${esc(studentName(s))}｜⭐ ${toNumber(s.stars, 0)}</option>`).join('');
    const ownLeave = getGuildForStudent(actor) ? `<button class="guild-btn danger" data-action="leave-guild">🚪 退出「${esc(guild.name)}」</button>` : '<span class="guild-muted">目前操作角色不是此公會會員。</span>';
    return `<div class="guild-panel"><div class="guild-panel-title">👥 ${esc(guild.name)}｜成員名冊</div><div class="guild-manage-top"><span class="guild-access-note">${manager ? '目前身分具備會長／導師管理權限' : '一般會員：可查看名冊，會長功能受限'}</span><span class="guild-access-note">公會由目前操作角色自動判定</span></div>
      <div class="guild-roster">${renderMemberRows(guild, actor)}</div>
      <div class="guild-action-strip">${ownLeave}<button class="guild-btn muted" data-action="edit-guild" data-gid="${esc(guild.id)}" ${manager ? '' : 'disabled'}>🎨 編輯名稱／圖示／主題色</button><button class="guild-btn danger" data-action="dissolve-guild" data-gid="${esc(guild.id)}" ${manager ? '' : 'disabled'}>🗑️ 解散公會</button></div>
      <div class="guild-donation-row"><label>自願捐獻星星<input type="number" id="guild-donate-amount" min="0.1" step="0.1" value="1"></label><button class="guild-btn success" data-action="donate-stars">🎁 自願捐獻</button><small>僅目前操作角色可捐給自己的公會；不強制、不列入定期稅收折算。</small></div>
      <div class="guild-transfer-box"><label>手動轉讓會長<select id="guild-next-president">${presidentCandidates || '<option value="">無會員</option>'}</select></label><button class="guild-btn primary" data-action="transfer-president" data-gid="${esc(guild.id)}" ${manager && members.length > 1 ? '' : 'disabled'}>👑 轉讓會長</button><small>會長退出或遭移出時，系統會自動轉給剩餘會員中持有星星最多者；星星相同時以座號較小者優先。</small></div>
      <div class="guild-logs"><div class="guild-panel-title">📜 公會異動紀錄</div>${(pd.guildLogs || []).slice(0, 35).map(line => `<div class="guild-log-line">${esc(line)}</div>`).join('') || '<span class="guild-muted">尚無紀錄</span>'}</div>
    </div>`;
  }
  function renderShop() {
    const pd = pointsData;
    if (!pd.guilds.length) return '<div class="guild-empty">目前沒有公會商店可供使用。</div>';
    const guild = getCurrentContextGuild();
    if (!guild) return '<div class="guild-empty">加入公會後即可使用所屬公會的福利商店。</div>';
    const manager = canManage(guild, actorId());
    const items = shopItems(guild);
    return `<section class="guild-panel"><div class="guild-panel-title">🏪 ${esc(guild.name)}｜公會福利商店</div>
      <div class="guild-shop-summary"><span>可用公會資金</span><strong>💰 ${toNumber(guild.guildFund, 0)}</strong>${guild.buffs?.nextSettlementBonusStars ? `<span class="guild-emblem">下次結算全員 +${guild.buffs.nextSettlementBonusStars} ⭐</span>` : ''}${guild.buffs?.guildBadge ? '<span class="guild-emblem">🏅 已擁有榮譽徽章</span>' : ''}</div>
      <div class="guild-shop-grid">${items.map(it => `<article class="guild-shop-item"><div class="guild-shop-icon">${it.icon}</div><div class="guild-shop-info"><strong>${esc(it.name)}</strong><p>${esc(it.desc)}</p><span>價格：${it.cost} 公會資金</span></div><button class="guild-btn primary" data-action="buy-item" data-gid="${esc(guild.id)}" data-key="${esc(it.key)}" ${!manager || guild.guildFund < it.cost || (it.key === 'badge' && guild.buffs?.guildBadge) ? 'disabled' : ''}>${it.key === 'badge' && guild.buffs?.guildBadge ? '已購買' : '購買'}</button></article>`).join('')}</div>
      <p class="guild-hint">商店會自動使用目前操作角色所屬公會；只有會長或導師能使用公會資金採購。</p>
    </section>
    <section class="guild-panel"><div class="guild-panel-title">📜 公會任務與獎勵</div><div class="guild-quest-tools">${isTeacher() ? '<button class="guild-btn primary" data-action="add-quest">➕ 新增任務（導師）</button>' : '<span class="guild-muted">任務由導師建立及核發獎勵。</span>'}</div>
      ${(pd.guildQuests || []).map(q => `<div class="guild-quest-row"><div><strong>${esc(q.title)}</strong><small>完成獎勵：+${toNumber(q.reward, 0)} 公會資金</small></div><div><button class="guild-btn success small" data-action="issue-quest" data-qid="${esc(q.id)}" data-gid="${esc(guild.id)}" ${isTeacher() ? '' : 'disabled'}>核發給目前公會</button>${isTeacher() ? `<button class="guild-btn danger small" data-action="delete-quest" data-qid="${esc(q.id)}">刪除</button>` : ''}</div></div>`).join('') || '<div class="guild-empty">目前沒有任務。</div>'}
    </section>`;
  }
  function renderSettings() {
    if (!isTeacher()) return `<section class="guild-panel guild-locked"><div class="guild-lock-icon">🔐</div><h3>導師後台設定</h3><p>稅額、折算倍率、捨去／進位、收稅排程、冷卻期及商店價格都屬於固定經濟規則，只有導師後台可以修改。</p><button class="guild-btn primary" data-action="unlock-teacher">🔑 導師登入</button></section>`;
    const c = pointsData.guildSettings;
    return `<section class="guild-panel"><div class="guild-panel-title">⚙️ 導師後台｜公會經濟與規則</div><div class="guild-setting-grid">
      <label>每位會員每次固定稅額（⭐）<input type="number" min="0" step="0.1" id="gcfg-tax-per-member" value="${toNumber(c.taxPerMember, 1)}"><small>不是依餘額百分比計算；所有公會會員適用相同固定費用。</small></label>
      <label>當期稅收折算倍率<input type="number" min="0" max="5" step="0.05" id="gcfg-conversion-rate" value="${toNumber(c.conversionRate, 0.5)}"><small>例如 0.5 代表當期實收 6 ⭐，公會資金增加 3。</small></label>
      <label>稅額計算方式<select id="gcfg-tax-rounding"><option value="floor" ${c.taxRoundingMode === 'floor' ? 'selected' : ''}>無條件捨去</option><option value="ceil" ${c.taxRoundingMode === 'ceil' ? 'selected' : ''}>無條件進位</option></select></label>
      <label>公會資金折算方式<select id="gcfg-conversion-rounding"><option value="floor" ${c.conversionRoundingMode === 'floor' ? 'selected' : ''}>無條件捨去</option><option value="ceil" ${c.conversionRoundingMode === 'ceil' ? 'selected' : ''}>無條件進位</option></select></label>
      <label>收稅執行方式<select id="gcfg-tax-mode"><option value="auto" ${c.taxMode === 'auto' ? 'selected' : ''}>指定時間自動收稅</option><option value="manual" ${c.taxMode === 'manual' ? 'selected' : ''}>由導師手動觸發</option></select></label>
      <label>自動收稅時間<input type="time" id="gcfg-tax-time" value="${esc(c.taxTime || '16:00')}"><small>若頁面關閉錯過時間，重新開啟後會補執行當日收稅。</small></label>
      <label>退會冷卻期（天）<input type="number" min="0" max="3650" step="1" id="gcfg-cooldown-days" value="${toNumber(c.cooldownDays, 7)}"><small>自行退出、會長移出、欠稅退出及公會解散均適用。</small></label>
      <label>每個公會基本人數上限<input type="number" min="1" step="1" id="gcfg-max-members" value="${toNumber(c.maxMembers, 5)}"></label>
      <label>建立公會費用（⭐）<input type="number" min="0" step="0.5" id="gcfg-create-cost" value="${toNumber(c.createCost, 0)}"><small>由創始會長支付；設為 0 即免費。</small></label>
      <label>自願捐獻轉換倍率<input type="number" min="0" max="5" step="0.05" id="gcfg-donate-rate" value="${toNumber(c.donateRate, 1)}"><small>獨立於定期稅收；不會重複計入收稅折算。</small></label>
      <label>下次結算全員加星數<input type="number" min="1" step="1" id="gcfg-bonus-y" value="${toNumber(c.bonusY, 1)}"></label>
      <label>商店：結算加星商品價格<input type="number" min="0" step="1" id="gcfg-cost-bonus" value="${toNumber(c.costBonus, 8)}"></label>
      <label>商店：榮譽徽章價格<input type="number" min="0" step="1" id="gcfg-cost-badge" value="${toNumber(c.costBadge, 12)}"></label>
      <label>商店：擴增名額價格<input type="number" min="0" step="1" id="gcfg-cost-expand" value="${toNumber(c.costExpand, 25)}"></label>
    </div><div class="guild-setting-actions"><button class="guild-btn primary" data-action="save-settings">💾 儲存後台設定</button><button class="guild-btn danger" data-action="run-tax">💰 立即收稅</button></div>
      <div class="guild-rule-note"><strong>欠稅處理：</strong>本期先收當期稅額；不足部分記為欠稅並標示警示。警示會員之後獲得星星會先補繳欠稅，補清即解除警示；下一期收稅若仍無法同時清償舊欠稅與本期稅額，便會自動退出公會。補繳舊欠稅不會轉化為公會資金。</div>
    </section><section class="guild-panel"><div class="guild-panel-title">🧾 最近收稅紀錄</div>${taxHistoryHtml()}</section>`;
  }
  function renderBattlePlayback(){
    if(!battlePlayback)return '';
    const x=battlePlayback,pct=(v,m)=>Math.max(0,Math.min(100,100*toNumber(v)/Math.max(1,toNumber(m))));
    const interactive=!!x.session,done=interactive?!!x.session.done:x.step>=x.lines.length;
    const aHp=interactive?x.session.a.hp:x.aHp,bHp=interactive?x.session.b.hp:x.bHp;
    const aMax=interactive?x.session.a.maxHp:x.aMaxHp,bMax=interactive?x.session.b.maxHp:x.bMaxHp;
    const lines=interactive?x.session.lines:x.lines.slice(0,x.step);
    const session=interactive?x.session:null;
    const skillOpts=interactive&&session.kind==='arena'?manualSkillOptions(session.a):'';
    return `<div class="v114-battle-overlay"><section class="v114-battle-stage v115-game-stage"><div class="v114-stage-head"><h2>${esc(x.title)}</h2><span>${interactive?`第 ${session.round}/${session.maxRounds} 回合`:`戰鬥紀錄 ${Math.min(x.step,x.lines.length)} / ${x.lines.length} 行`}</span></div><p class="v114-stage-sub">${esc(x.subtitle)}｜${interactive&&!done?'輪到你選擇行動':'戰鬥結算'}</p><div class="v114-stage-versus"><div class="v114-fighter"><b>${interactive?session.a.icon||'🛡️':'🛡️'} ${esc(x.aName)}</b><div class="v114-hp-track"><i style="width:${pct(aHp,aMax)}%"></i></div><small>❤️ HP ${aHp} / ${aMax}</small>${interactive?`<small>⚔️ ${session.a.attack}　🛡️ ${session.a.defense}${session.a.marks!==undefined?`　🌑 印記 ${session.a.marks}/3`:''}</small>`:''}</div><div class="v114-vs">VS</div><div class="v114-fighter"><b>⚔️ ${esc(x.bName)}</b><div class="v114-hp-track"><i style="width:${pct(bHp,bMax)}%"></i></div><small>❤️ HP ${bHp} / ${bMax}</small>${interactive?`<small>⚔️ ${session.b.attack}　🛡️ ${session.b.defense}${session.b.marks!==undefined?`　🌑 印記 ${session.b.marks}/3`:''}</small>`:''}</div></div>${interactive?`<div class="v115-turn-banner">${done?'🏁 戰鬥結束':`🎮 你的回合｜${esc(session.a.name)}，選擇戰術！`}</div><div class="v115-action-grid"><button class="v115-action primary" data-v111-action="manual-turn" data-skill="normal" ${done?'disabled':''}>⚔️ 普通攻擊<small>穩定輸出，累積職業效果</small></button>${skillOpts}</div><div class="v115-battle-meta"><span>敵方意圖：${esc(session.enemyIntent||'觀察中')}</span><span>戰鬥模式：手動操作</span></div>`:''}<div class="v114-turn-log">${lines.slice(-14).map((line,i)=>`<p><b>${Math.max(1,lines.length-13+i)}.</b> ${esc(line)}</p>`).join('')||'<p>雙方角色已進入競技場。尚未有人行動，請選擇第一個戰術。</p>'}</div>${done?`<div class="v114-final"><b>🏁 戰鬥結算</b><p>${esc(x.final||'戰鬥結束。')}</p></div>`:''}<div class="v114-controls">${!interactive&&!done&&x.manual?'<button class="v114-next" data-v111-action="battle-next">▶ 推進下一步</button>':''}<button class="v114-close" data-v111-action="battle-close">${done?'領取結算並關閉':'離開戰鬥畫面'}</button></div></section></div>`;
  }
  function manualSkillOptions(a){
    const cd=a.cooldown||0, key=a.classKey; let label='';
    if(key==='warrior')label=`💥 重擊${cd>0?`（冷卻 ${cd}）`:'（130% 傷害＋破甲）'}`;
    if(key==='mage')label=`🔮 奧術爆發${cd>0?`（冷卻 ${cd}）`:'（無視防禦）'}`;
    if(key==='guardian')label=`🛡️ 防禦反擊${(a.counterCooldown||0)>0?`（冷卻 ${a.counterCooldown}）`:'（啟動三次反擊）'}`;
    if(key==='assassin')label=`🗡️ 暗殺${cd>0?`（冷卻 ${cd}）`:'（必定暴擊）'}`;
    if(key==='priest')label=`✨ 聖療打擊${cd>0?`（冷卻 ${cd}）`:'（傷害＋回復）'}`;
    if(key==='demon')label=`🌑 深淵爆裂${a.marks<3?'（需3層印記）':cd>0?`（冷卻 ${cd}）`:'（180% 爆發）'}`;
    const unavailable=(key==='guardian'?(a.counterCooldown||0)>0:cd>0)||(key==='demon'&&a.marks<3);
    return label?`<button class="v115-action skill" data-v111-action="manual-turn" data-skill="class" ${unavailable?'disabled':''}>${esc(label)}<small>職業專屬技能</small></button>`:'';
  }
  function renderBattle() {
    return '<section class="guild-panel guild-empty large"><h3>⚔️ 公會戰場</h3><p>目前保留為後續擴充區。現階段優先完成會員、稅務、資金、商店及會長管理制度。</p></section>';
  }
  function renderGuildSystem() {
    const pd = ensureGuildSchema();
    const root = $('guild-app');
    if (!pd || !root) return;
    const oldActor = $('guild-actor-select')?.value || cachedActorId;
    if (oldActor && findStudent(oldActor)) cachedActorId = String(oldActor);
    if (!findStudent(cachedActorId)) cachedActorId = String(getStudents()[0]?.id || '');
    const actorGuild = getGuildForStudent(cachedActorId);
    if (!isTeacher() && actorGuild) activeGuildId = String(actorGuild.id);
    if (!getGuild(activeGuildId)) activeGuildId = String(actorGuild?.id || pd.guilds[0]?.id || '');
    const cfg = pd.guildSettings;
    const due = roundWhole(toNumber(cfg.taxPerMember, 1), cfg.taxRoundingMode);
    const adminLabel = isTeacher() ? '🔓 導師後台已解鎖' : '🔐 導師登入';
    const tabButton = (key, label) => `<button class="guild-tab ${activeTab === key ? 'active' : ''}" data-action="tab" data-tab="${key}">${label}</button>`;
    let panel = '';
    if (activeTab === 'overview') panel = renderOverview();
    else if (activeTab === 'recruit') panel = renderRecruitment();
    else if (activeTab === 'shop') panel = renderShop();
    else if (activeTab === 'manage') panel = renderManagement();
    else if (activeTab === 'settings') panel = renderSettings();
    else panel = renderBattle();

    root.innerHTML = `<div class="guild-headbar"><div><div class="guild-kicker">CLASS GUILD SYSTEM</div><h2>🛡️ 班級公會系統</h2><p>公會經營、角色養成、競技對決與集體 BOSS 討伐</p></div><div class="guild-head-actions">${isTeacher() ? '<button class="guild-btn primary" data-action="open-create">➕ 建立公會</button><button class="guild-btn danger" data-action="run-tax">💰 立即收稅</button>' : ''}<button class="guild-btn ${isTeacher() ? 'success' : 'muted'}" data-action="unlock-teacher">${adminLabel}</button></div></div>
      <div class="guild-summary-bar"><span>公會數：<b>${pd.guilds.length}</b></span><span>每次稅額：<b>${due} ⭐／人</b></span><span>折算倍率：<b>×${toNumber(cfg.conversionRate, 0.5)}</b></span><span>捨去模式：<b>${cfg.taxRoundingMode === 'ceil' ? '進位' : '捨去'}／${cfg.conversionRoundingMode === 'ceil' ? '進位' : '捨去'}</b></span><span>上次收稅：<b>${esc(cfg.lastTaxDate || '尚未執行')}</b></span></div>
      <div class="guild-context-bar"><details class="guild-actor-details"><summary>👤 目前角色：<b>${esc(findStudent(cachedActorId)?.name || '尚未選擇')}</b>｜${actorGuild ? `所屬公會：${esc(actorGuild.name)}` : '尚未加入公會'}　<span>（切換身分）</span></summary><label>目前操作學生<select id="guild-actor-select">${studentSelectOptions(cachedActorId)}</select></label><small>目前角色以智慧教室的學生身分切換為準；學生選擇初始職業時，請先切換到自己的學生身分。公會會依學生會員身分自動判定，不必在各功能重複選擇。</small></details>${isTeacher() ? `<label class="guild-teacher-context">導師管理公會<select id="guild-context-select">${guildSelectOptions(activeGuildId)}</select></label>` : `<span class="guild-auto-context">${actorGuild ? `🛡️ 已自動連結 ${esc(actorGuild.name)}` : '📨 可從招募頁加入公會'}</span>`}</div>
      <nav class="guild-tabs">${tabButton('overview', '🏰 公會總覽')}${tabButton('recruit', '📨 招募與邀請')}${tabButton('shop', '🏪 福利商店')}${tabButton('manage', '👥 會員管理')}${tabButton('settings', '⚙️ 導師後台')}${tabButton('battle', '⚔️ 戰場預留')}</nav>
      <div class="guild-content">${panel}</div>
      <div class="guild-footer-note">本系統使用本機瀏覽器儲存，資料會隨智慧教室完整備份一併匯出；不同裝置之間不會自動同步。</div>
      <div class="guild-modal-backdrop" id="guild-modal-backdrop" style="display:none"><div class="guild-modal" id="guild-modal-body"></div></div>`;
  }
  function renderGuildShop() {
    renderGuildSystem();
  }
  function switchGuildSubTab(tab) {
    activeTab = ['overview', 'recruit', 'shop', 'manage', 'settings', 'battle'].includes(tab) ? tab : 'overview';
    renderGuildSystem();
  }
  function openTeacherLogin() {
    if (typeof toggleStarAdminMode === 'function') toggleStarAdminMode();
    else alert('找不到教師登入視窗，請先至加分系統登入教師後台。');
  }
  function delegateGuildEvents() {
    const root = $('guild-app');
    if (!root || root.dataset.bound === '1') return;
    root.dataset.bound = '1';
    root.addEventListener('click', event => {
      const btn = event.target.closest('[data-action]');
      if (!btn) {
        if (event.target.id === 'guild-modal-backdrop') closeGuildModal();
        return;
      }
      const action = btn.dataset.action;
      const gid = btn.dataset.gid;
      const sid = btn.dataset.sid;
      if (action === 'tab') switchGuildSubTab(btn.dataset.tab);
      else if (action === 'open-create') openGuildModal('create');
      else if (action === 'close-modal') closeGuildModal();
      else if (action === 'create-guild') createGuildFromForm();
      else if (action === 'update-guild') updateGuildFromForm(gid);
      else if (action === 'manage-guild') { activeGuildId = gid; switchGuildSubTab('manage'); }
      else if (action === 'edit-guild') openGuildModal('edit', gid);
      else if (action === 'quick-join') joinSelectedGuild(gid);
      else if (action === 'send-invites') sendGuildInvites();
      else if (action === 'accept-invite') acceptGuildInvite(gid, sid);
      else if (action === 'decline-invite') declineGuildInvite(gid, sid);
      else if (action === 'toggle-recruitment') toggleGuildRecruitment(gid);
      else if (action === 'leave-guild') leaveGuild();
      else if (action === 'donate-stars') donateSelectedStars();
      else if (action === 'kick-member') kickGuildMember(gid, sid);
      else if (action === 'transfer-president') transferGuildPresident(gid || activeGuildId);
      else if (action === 'dissolve-guild') dissolveGuild(gid);
      else if (action === 'buy-item') buyGuildItem(gid, btn.dataset.key);
      else if (action === 'add-quest') createGuildQuestPrompt();
      else if (action === 'issue-quest') issueGuildQuest(btn.dataset.qid, gid);
      else if (action === 'delete-quest') deleteGuildQuest(btn.dataset.qid);
      else if (action === 'save-settings') saveGuildSettings();
      else if (action === 'run-tax') runGuildTax(true);
      else if (action === 'unlock-teacher') openTeacherLogin();
    });
    root.addEventListener('change', event => {
      const target = event.target;
      if (target.id === 'guild-actor-select') {
        cachedActorId = String(target.value || '');
        const own = getGuildForStudent(cachedActorId);
        if (own) activeGuildId = String(own.id);
        renderGuildSystem();
      } else if (target.id === 'guild-context-select') {
        activeGuildId = String(target.value || '');
        renderGuildSystem();
      }
    });
  }

  // Public API retained for existing navigation hooks and any older inline controls.
  window.renderGuildSystem = renderGuildSystem;
  window.renderGuildShop = renderGuildShop;
  window.switchGuildSubTab = switchGuildSubTab;
  window.openCreateGuildPrompt = () => openGuildModal('create');
  window.deleteGuild = dissolveGuild;
  window.studentJoinGuild = joinSelectedGuild;
  window.studentLeaveGuild = leaveGuild;
  window.studentDonateToGuild = donateSelectedStars;
  window.runGuildTax = runGuildTax;
  window.useGuildShield = () => alert('新版公會制度不設稅務豁免或護盾。');
  window.buyGuildShopItem = buyGuildItem;
  window.addGuildQuestPrompt = createGuildQuestPrompt;
  window.completeGuildQuest = issueGuildQuest;
  window.removeGuildQuest = deleteGuildQuest;
  window.saveGuildSettings = saveGuildSettings;
  window.getCurrentContextGuild = getCurrentContextGuild;

  // 所有透過既有工具流程增加的星星，在儲存前先攔截，優先抵免個人公會欠稅。
  ensureGuildSchema();
  getStudents().forEach(stu => guildStarSnapshot.set(String(stu.id), toNumber(stu.stars, 0)));
  if (typeof savePointsData === 'function' && !window.__v110GuildSaveWrapped) {
    const originalSavePointsData = savePointsData;
    savePointsData = function(...args) {
      applyGuildDebtOffsetOnSave();
      const result = originalSavePointsData.apply(this, args);
      return result;
    };
    window.__v110GuildSaveWrapped = true;
  }

  // 結算時套用公會購買的「下一次結算全員加星」效果，購買的 buff 只會觸發一次。
  if (typeof executeClassSettlement === 'function' && !window.__v110GuildSettlementWrapped) {
    const originalSettlement = executeClassSettlement;
    executeClassSettlement = function(...args) {
      const result = originalSettlement.apply(this, args);
      const pd = ensureGuildSchema();
      let changed = false;
      pd.guilds.forEach(g => {
        const bonus = Math.max(0, toNumber(g.buffs?.nextSettlementBonusStars, 0));
        if (bonus <= 0) return;
        membersOf(g).forEach(stu => {
          stu.stars = toNumber(stu.stars, 0) + bonus;
          writeStudentLedger(stu, '公會福利', `「${g.name}」公會商店：本次結算加星`, bonus);
          changed = true;
        });
        g.buffs.nextSettlementBonusStars = 0;
        addGuildLog(`「${g.name}」已使用一次性全員結算加星福利（每人 +${bonus} ⭐）。`);
      });
      if (changed) {
        savePointsData();
        if (typeof renderPointsSystem === 'function') renderPointsSystem();
      }
      return result;
    };
    window.__v110GuildSettlementWrapped = true;
  }

  // 在原有稱號徽章旁顯示「公會會長」頭銜。
  if (typeof getTitleBadgeHtml === 'function' && !window.__v110GuildTitleWrapped) {
    const originalTitleHtml = getTitleBadgeHtml;
    getTitleBadgeHtml = function(stu, ...args) {
      const base = originalTitleHtml.call(this, stu, ...args) || '';
      const guild = getGuildForStudent(stu?.id);
      if (!guild || String(guild.presidentId) !== String(stu.id)) return base;
      return `${base}<span class="guild-president-title-badge" title="${esc(guild.name)} 會長">👑 ${esc(guild.name)}會長</span>`;
    };
    window.__v110GuildTitleWrapped = true;
  }

  // 教師登入／登出後立即刷新公會頁，讓後台權限即時生效。
  if (typeof submitAdminPwdLogin === 'function' && !window.__v110GuildLoginWrapped) {
    const originalAdminLogin = submitAdminPwdLogin;
    submitAdminPwdLogin = function(...args) {
      const result = originalAdminLogin.apply(this, args);
      if (typeof currentMainMode !== 'undefined' && currentMainMode === 'guild') setTimeout(renderGuildSystem, 0);
      return result;
    };
    window.__v110GuildLoginWrapped = true;
  }
  if (typeof toggleStarAdminMode === 'function' && !window.__v110GuildToggleWrapped) {
    const originalToggleAdmin = toggleStarAdminMode;
    toggleStarAdminMode = function(...args) {
      const result = originalToggleAdmin.apply(this, args);
      if (typeof currentMainMode !== 'undefined' && currentMainMode === 'guild') setTimeout(renderGuildSystem, 0);
      return result;
    };
    window.__v110GuildToggleWrapped = true;
  }

  delegateGuildEvents();
  renderGuildSystem();

  // 自動收稅採用「已到設定時間且當日尚未收稅」判斷；重新開啟頁面可補執行當日收稅。
  function checkScheduledGuildTax() {
    const pd = ensureGuildSchema();
    if (!pd || pd.guildSettings.taxMode !== 'auto') return;
    const now = new Date(Date.now() + (typeof timeOffset !== 'undefined' ? timeOffset : 0));
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (hhmm >= (pd.guildSettings.taxTime || '16:00') && pd.guildSettings.lastTaxDate !== todayKey()) runGuildTax(false);
  }
  checkScheduledGuildTax();
  setInterval(checkScheduledGuildTax, 30000);
})();
