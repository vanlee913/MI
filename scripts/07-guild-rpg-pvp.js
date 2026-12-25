
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = v => typeof escapeHtml === 'function' ? escapeHtml(String(v ?? '')) : String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = (v, d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
  const whole = (v, mode='floor') => mode === 'ceil' ? Math.ceil(num(v)-1e-9) : Math.floor(num(v)+1e-9);
  const money = v => Number(num(v).toFixed(2));
  const nowKey = () => { const d = new Date(Date.now() + (typeof timeOffset !== 'undefined' ? timeOffset : 0)); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const log = message => {
    if (!pointsData) return;
    if (!Array.isArray(pointsData.guildLogs)) pointsData.guildLogs = [];
    pointsData.guildLogs.unshift(`[${nowKey()} ${new Date().toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'})}] ${message}`);
    pointsData.guildLogs.length = Math.min(pointsData.guildLogs.length, 250);
  };
  const teacher = () => typeof isStarAdminUnlocked !== 'undefined' && !!isStarAdminUnlocked;
  const students = () => pointsData?.students || [];
  const student = id => students().find(s => String(s.id) === String(id));
  const guilds = () => pointsData?.guilds || [];
  const guildOf = id => guilds().find(g => (g.memberIds || []).some(x => String(x) === String(id)));
  const memberList = g => (g?.memberIds || []).map(student).filter(Boolean);
  const activeActor = () => String($('guild-actor-select')?.value || students()[0]?.id || '');
  const canLead = g => teacher() || String(g?.presidentId) === activeActor();
  const save = (render=true) => { if (typeof savePointsData === 'function') savePointsData(); if (render && typeof window.renderGuildSystem === 'function') window.renderGuildSystem(); };
  const auth = label => {
    if (teacher()) return true;
    if (typeof requireStudentActionAuth === 'function') return requireStudentActionAuth(label || '公會操作');
    alert('請先解鎖學生操作或教師後台。'); return false;
  };
  // V11.3 六職業核心規則。Lv.20 面板沿用第一版職業數值；角色升級時依等級線性成長，能力點仍可額外分配。
  const RPG_CLASSES = {
    warrior:{key:'warrior',name:'戰士',icon:'⚔️',type:'物理',hp:170,attack:29,defense:24,desc:'持續作戰、殘血增傷與吸血；重擊附帶短暫破甲。'},
    mage:{key:'mage',name:'法師',icon:'🔮',type:'法術',hp:120,attack:44,defense:12,desc:'中高輸出與防禦穿透；主動技能完全無視防禦。'},
    guardian:{key:'guardian',name:'守護者',icon:'🛡️',type:'物理',hp:205,attack:15,defense:32,desc:'高防禦、傷害上限與防禦反擊；反傷針對物理攻擊。'},
    assassin:{key:'assassin',name:'刺客',icon:'🗡️',type:'物理',hp:125,attack:37,defense:17,desc:'高暴擊、高迴避與必定暴擊的暗殺。'},
    priest:{key:'priest',name:'牧師',icon:'✨',type:'法術',hp:235,attack:20,defense:17,desc:'間歇性輸出，核心依靠治療與續航。'},
    demon:{key:'demon',name:'墮落魔族',icon:'🌑',type:'法術',hp:180,attack:33,defense:16,desc:'累積深淵印記，達到三層後引爆。'}
  };
  const DEFAULT_TITLES = [
    {id:'v111_rookie',name:'初出茅廬',icon:'🧭',desc:'踏上冒險旅程',type:'level',target:1},
    {id:'v111_apprentice',name:'見習戰士',icon:'🗡️',desc:'角色達到 2 級',type:'level',target:2},
    {id:'v111_iron',name:'鐵衛戰士',icon:'🛡️',desc:'角色達到 4 級',type:'level',target:4},
    {id:'v111_silver',name:'銀刃勇者',icon:'⚔️',desc:'角色達到 6 級',type:'level',target:6},
    {id:'v111_gold',name:'黃金騎士',icon:'🏅',desc:'角色達到 9 級',type:'level',target:9},
    {id:'v111_legend',name:'冒險傳說',icon:'🌟',desc:'角色達到 14 級',type:'level',target:14},
    {id:'v111_duelist',name:'決鬥新星',icon:'🥊',desc:'競技場獲勝 3 次',type:'wins',target:3},
    {id:'v111_champion',name:'百戰勇者',icon:'🏆',desc:'競技場獲勝 10 次',type:'wins',target:10},
    {id:'v111_dragon',name:'巨龍破壞者',icon:'🐉',desc:'參與擊敗一隻集體 BOSS',type:'bossKill',target:1},
    {id:'v111_guardian',name:'鋼鐵守護者',icon:'🧱',desc:'防禦力達到 15',type:'def',target:15},
    {id:'v111_contributor',name:'星辰貢獻者',icon:'✨',desc:'正式結算貢獻達 50 顆星星',type:'contribution',target:50},
    {id:'v111_raider',name:'討伐先鋒',icon:'🔥',desc:'累積 BOSS 傷害達 500',type:'bossDamage',target:500}
  ];
  let extensionTab = '';
  let lastBattleResult = '';
  let battlePlayback = null;
  let baseRender = null;
  let settlementWrapped = false;

  function settingsDefaults() {
    const c = pointsData.guildSettings;
    if (!Number.isFinite(Number(c.classFundRate))) c.classFundRate = 0.5;
    if (!['floor','ceil'].includes(c.classFundRounding)) c.classFundRounding = 'floor';
    if (!Number.isFinite(Number(c.expPerStar))) c.expPerStar = 2;
    if (!Number.isFinite(Number(c.pointsPerLevel))) c.pointsPerLevel = 3;
    if (!Number.isFinite(Number(c.pvpDailyLimit))) c.pvpDailyLimit = 2;
    if (!Number.isFinite(Number(c.arenaWinPoints))) c.arenaWinPoints = 3;
    if (!Number.isFinite(Number(c.arenaLossXp))) c.arenaLossXp = 5;
    if (!Number.isFinite(Number(c.arenaWinXp))) c.arenaWinXp = 12;
    if (!Array.isArray(pointsData.guildBattleHistory)) pointsData.guildBattleHistory = [];
    if (!Array.isArray(pointsData.guildPurchaseRequests)) pointsData.guildPurchaseRequests = [];
    if (!Array.isArray(pointsData.guildRpgTitleDefinitions)) pointsData.guildRpgTitleDefinitions = DEFAULT_TITLES.map(x => ({...x}));
    if (!pointsData.guildBoss || typeof pointsData.guildBoss !== 'object') pointsData.guildBoss = null;
    if (!pointsData.guildWarSeasonName) pointsData.guildWarSeasonName = '第一賽季';
    if (!Number.isFinite(Number(pointsData.guildRpgCustomTitleCounter))) pointsData.guildRpgCustomTitleCounter = 0;
  }
  function makeRpg() { return {level:1,xp:0,freePoints:0,maxHp:100,attack:10,defense:5,classKey:'',statRefundLog:[],wins:0,losses:0,duels:0,bossDamage:0,bossKills:0,contributionStars:0,unlockedTitles:[],equippedTitle:'',arenaDate:'',arenaUsed:0,bossEventIds:[]}; }
  function rpgOf(stu) {
    if (!stu.guildRpg || typeof stu.guildRpg !== 'object') stu.guildRpg = makeRpg();
    const r = stu.guildRpg;
    const d = makeRpg();
    Object.keys(d).forEach(k => { if (r[k] === undefined || r[k] === null) r[k] = Array.isArray(d[k]) ? [] : d[k]; });
    r.classKey = RPG_CLASSES[r.classKey] ? r.classKey : '';
    r.level = Math.max(1,Math.floor(num(r.level,1))); r.xp = Math.max(0,num(r.xp));
    r.freePoints = Math.max(0,Math.floor(num(r.freePoints)));
    r.maxHp = Math.max(1,Math.floor(num(r.maxHp,100))); r.attack = Math.max(1,Math.floor(num(r.attack,10))); r.defense = Math.max(0,Math.floor(num(r.defense,5)));
    ['wins','losses','duels','bossDamage','bossKills','contributionStars','arenaUsed'].forEach(k => r[k] = Math.max(0,num(r[k])));
    if (!Array.isArray(r.unlockedTitles)) r.unlockedTitles=[];
    if (!Array.isArray(r.statRefundLog)) r.statRefundLog=[];
    if (!Array.isArray(r.bossEventIds)) r.bossEventIds=[];
    return r;
  }
  function ensureData() {
    if (typeof pointsData === 'undefined' || !pointsData) return;
    settingsDefaults();
    students().forEach(s => { rpgOf(s); unlockTitles(s); });
    guilds().forEach(g => {
      if (!g.memberContribution || typeof g.memberContribution !== 'object') g.memberContribution = {};
      g.guildLevel = Math.max(1,Math.floor(num(g.guildLevel,1)));
      g.guildXp = Math.max(0,num(g.guildXp));
      g.warPoints = Math.max(0,num(g.warPoints));
      g.warWins = Math.max(0,num(g.warWins));
      g.warLosses = Math.max(0,num(g.warLosses));
      g.classFundTotal = Math.max(0,num(g.classFundTotal));
      g.totalBossDamage = Math.max(0,num(g.totalBossDamage));
      if (!Array.isArray(g.customShopItems)) {
        g.customShopItems = [
          {key:'v111_training',name:'戰術訓練營',icon:'⚔️',desc:'全體現有會員獲得 12 點角色經驗。',cost:24,stock:-1,limit:0,effect:'xp',amount:12,active:true,builtin:true},
          {key:'v111_banner',name:'公會榮耀旗幟',icon:'🚩',desc:'解鎖公會專屬旗幟展示。',cost:18,stock:1,limit:1,effect:'banner',amount:1,active:true,builtin:true},
          {key:'v111_teamstar',name:'星星補給箱',icon:'🎁',desc:'下次正式課堂結算時，全體會員額外獲得設定數量星星。',cost:22,stock:-1,limit:0,effect:'teamStars',amount:2,active:true,builtin:true},
          {key:'v111_commission',name:'特別委託券',icon:'📜',desc:'購買後建立待導師核發的特別權益申請。',cost:15,stock:-1,limit:0,effect:'manual',amount:1,active:true,builtin:true}
        ];
      }
      if (!g.buffs || typeof g.buffs !== 'object') g.buffs = {};
      if (typeof g.buffs.banner !== 'boolean') g.buffs.banner = false;
      if (!g.customPurchaseCount || typeof g.customPurchaseCount !== 'object') g.customPurchaseCount = {};
    });
  }
  function xpNeed(level) { return 20 + Math.max(0,level-1)*10; }
  function unlockTitles(stu) {
    const r = rpgOf(stu);
    const defs = pointsData.guildRpgTitleDefinitions || DEFAULT_TITLES;
    defs.forEach(t => {
      let ok = false;
      if (t.type === 'level') ok = r.level >= num(t.target,1);
      else if (t.type === 'wins') ok = r.wins >= num(t.target,1);
      else if (t.type === 'bossKill') ok = r.bossKills >= num(t.target,1);
      else if (t.type === 'def') ok = r.defense >= num(t.target,1);
      else if (t.type === 'contribution') ok = r.contributionStars >= num(t.target,1);
      else if (t.type === 'bossDamage') ok = r.bossDamage >= num(t.target,1);
      if (ok && !r.unlockedTitles.includes(t.id)) r.unlockedTitles.push(t.id);
    });
  }
  function gainXp(stu, amount, reason='經驗獲得') {
    const r = rpgOf(stu); let remaining = Math.max(0,num(amount));
    if (!remaining) return 0;
    r.xp += remaining; let levels = 0;
    while (r.xp >= xpNeed(r.level)) {
      r.xp -= xpNeed(r.level); r.level++; r.freePoints += Math.max(1,Math.floor(num(pointsData.guildSettings.pointsPerLevel,3))); levels++;
    }
    unlockTitles(stu);
    return levels;
  }
  function allocateStat(stat) {
    const stu = student(activeActor());
    if (!stu || !auth('角色能力分配')) return;
    const r = rpgOf(stu);
    if (r.freePoints < 1) { alert('目前沒有可分配的能力點。'); return; }
    if (stat === 'hp') r.maxHp += 12;
    else if (stat === 'atk') r.attack += 2;
    else if (stat === 'def') r.defense += 1;
    else return;
    r.freePoints--; unlockTitles(stu); save();
  }
  function titleDefs() { return pointsData.guildRpgTitleDefinitions || DEFAULT_TITLES; }
  function titleNameFor(stu) {
    const r = rpgOf(stu); const t = titleDefs().find(x => x.id === r.equippedTitle && r.unlockedTitles.includes(x.id));
    return t || null;
  }
  function statsOf(stu) {
    const r = rpgOf(stu), level = Math.max(1,Math.floor(num(r.level,1)));
    const cls = RPG_CLASSES[r.classKey];
    if (cls) {
      const t = Math.max(0,Math.min(1,(level-1)/19));
      // Lv.1 以通用起始值為基準，Lv.20 對齊第一版職業面板；已分配能力點以差額保留。
      const hp = 100 + (cls.hp-100)*t + (num(r.maxHp,100)-100);
      const attack = 10 + (cls.attack-10)*t + (num(r.attack,10)-10);
      const defense = 5 + (cls.defense-5)*t + (num(r.defense,5)-5);
      return {hp:Math.max(1,Math.round(hp)),maxHp:Math.max(1,Math.round(hp)),attack:Math.max(1,Math.round(attack)),defense:Math.max(0,Math.round(defense)),level,classKey:r.classKey};
    }
    return {hp:Math.max(1,num(r.maxHp,100)),maxHp:Math.max(1,num(r.maxHp,100)),attack:Math.max(1,num(r.attack,10)),defense:Math.max(0,num(r.defense,5)),level,classKey:''};
  }
  function classLabel(key) { const c=RPG_CLASSES[key]; return c ? `${c.icon} ${c.name}` : '尚未選擇職業'; }
  function assignClass() {
    if(!teacher()) { alert('職業轉職僅限導師操作。'); return; }
    const sid=$('v111-class-student')?.value, key=$('v111-class-choice')?.value||'';
    const stu=student(sid); if(!stu||!RPG_CLASSES[key]) return;
    const r=rpgOf(stu); if(!r.classKey){alert('學生尚未選擇初始職業，請由學生本人先選擇。');return;}
    if(r.classKey===key){alert('目前職業與選擇相同，無須轉職。');return;}
    const old=r.classKey; r.classKey=key;
    log(`導師將 ${stu.name} 由「${RPG_CLASSES[old]?.name||'未選擇'}」轉職為「${RPG_CLASSES[key].name}」。已分配能力點不返還。`);
    save(); alert(`${stu.name} 已轉職為${RPG_CLASSES[key].name}。已分配的能力點保留。`);
  }
  function studentChooseClass(key){
    if(teacher()){alert('請先登出導師後，切換為學生本人身分再選擇初始職業。');return;}
    if(!auth('初始職業選擇'))return;
    const stu=student(activeActor()); if(!stu||!RPG_CLASSES[key])return;
    const r=rpgOf(stu); if(r.classKey){alert('你已經選擇初始職業；如需轉職，請聯絡老師。');return;}
    if(!confirm(`確定選擇「${RPG_CLASSES[key].name}」作為你的初始職業嗎？選擇後不能自行更改。`))return;
    r.classKey=key; log(`${stu.name} 自行選擇初始職業「${RPG_CLASSES[key].name}」。`); save();
  }
  function refundStatPoints(){
    if(!teacher()){alert('只有老師可以退還能力點。');return;}
    const stu=student($('v111-class-student')?.value||activeActor());if(!stu)return;
    const r=rpgOf(stu),stat=$('v111-refund-stat')?.value||'hp',count=Math.max(1,Math.floor(num($('v111-refund-count')?.value,1)));
    const key=stat==='hp'?'maxHp':stat==='atk'?'attack':'defense',step=stat==='hp'?12:stat==='atk'?2:1,base=stat==='hp'?100:stat==='atk'?10:5;
    const available=Math.max(0,Math.floor((num(r[key],base)-base)/step));
    if(count>available){alert(`此項最多只能退還 ${available} 點，避免低於原始基礎數值。`);return;}
    r[key]-=count*step;r.freePoints+=count;r.statRefundLog.push({date:nowKey(),stat,count,teacher:true});
    log(`導師退還 ${stu.name} 的${stat==='hp'?'生命':stat==='atk'?'攻擊':'防禦'}能力點 ${count} 點，返還至可用點數。`);
    save();alert(`已退還 ${count} 點能力點給 ${stu.name}。`);
  }
  function guildLevelNeed(level) { return 60 + Math.max(0,level-1)*40; }
  function addGuildClassProgress(g, stu, gainedStars) {
    if (!g || gainedStars <= 0) return 0;
    g.memberContribution[String(stu.id)] = money(num(g.memberContribution[String(stu.id)]) + gainedStars);
    g.classFundTotal = money(num(g.classFundTotal) + gainedStars);
    g.guildXp = num(g.guildXp) + gainedStars;
    while (g.guildXp >= guildLevelNeed(g.guildLevel)) {
      g.guildXp -= guildLevelNeed(g.guildLevel); g.guildLevel++;
      log(`「${esc(g.name)}」公會升級至 Lv.${g.guildLevel}！`);
    }
    return gainedStars;
  }
  function wrapSettlement() {
    if (settlementWrapped || typeof executeClassSettlement !== 'function') return;
    const original = executeClassSettlement;
    executeClassSettlement = function(...args) {
      let planned = [];
      try { planned = typeof calculateSettlementDeltas === 'function' ? calculateSettlementDeltas() : []; } catch(e) {}
      const debts = new Map();
      const memberships = new Map();
      students().forEach(s => { debts.set(String(s.id), Math.max(0,num(s.guildTaxDebt))); const g=guildOf(s.id); if(g) memberships.set(String(s.id),g); });
      const result = original.apply(this,args);
      const cfg = pointsData.guildSettings || {};
      const rate = Math.max(0,num(cfg.classFundRate,0.5));
      const mode = cfg.classFundRounding || 'floor';
      const xpRate = Math.max(0,num(cfg.expPerStar,2));
      const sumByGuild = new Map();
      let changed = false;
      (planned || []).forEach(item => {
        const stu = student(item.stu?.id);
        if (!stu) return;
        const positive = Math.max(0,num(item.delta));
        const debtAbsorbed = Math.min(positive, debts.get(String(stu.id)) || 0);
        const earned = Math.max(0,positive-debtAbsorbed);
        if (earned <= 0) return;
        const r = rpgOf(stu); r.contributionStars = money(r.contributionStars + earned);
        gainXp(stu, earned*xpRate, '課堂結算經驗'); changed = true;
        const g = memberships.get(String(stu.id));
        if (g) {
          sumByGuild.set(String(g.id), (sumByGuild.get(String(g.id)) || 0) + earned);
          addGuildClassProgress(g,stu,earned);
        }
      });
      sumByGuild.forEach((starSum,gid) => {
        const g = guilds().find(x => String(x.id) === gid); if (!g) return;
        const gained = Math.max(0,whole(starSum*rate,mode));
        g.guildFund = money(num(g.guildFund) + gained);
        log(`「${esc(g.name)}」本次課堂結算：會員實際新增 ${money(starSum)} ⭐，分潤倍率 ×${rate}，公會資金 +${gained}。`);
      });
      if (changed || sumByGuild.size) {
        savePointsData();
        if (typeof renderPointsSystem === 'function') renderPointsSystem();
        if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
      }
      return result;
    };
    settlementWrapped = true;
  }
  function htmlTitleOptions(stu) {
    const r = rpgOf(stu); const earned = titleDefs().filter(t => r.unlockedTitles.includes(t.id));
    return `<option value="">不佩戴公會稱號</option>${earned.map(t => `<option value="${esc(t.id)}" ${r.equippedTitle===t.id?'selected':''}>${esc(t.icon||'🏅')} ${esc(t.name)}</option>`).join('')}`;
  }
  function renderCharacter() {
    const sid = activeActor(), stu = student(sid);
    if (!stu) return '<section class="guild-panel"><h3>尚未匯入學生名單</h3></section>';
    const r = rpgOf(stu), effective = statsOf(stu), cls = RPG_CLASSES[r.classKey], g = guildOf(sid), hpPct = Math.min(100,effective.maxHp/235*100), xpPct = Math.min(100,r.xp/xpNeed(r.level)*100);
    const earned = titleDefs().filter(t => r.unlockedTitles.includes(t.id));
    const title = titleNameFor(stu);
    const progress = g ? num(g.memberContribution?.[sid]) : 0;
    return `<section class="v111-hero-card" style="--hero-accent:${esc(g?.color||'#2563eb')}">
      <div class="v111-hero-head"><div class="v111-avatar">${esc(g?.icon||'🧙')}</div><div class="v111-hero-name"><div class="v111-eyebrow">PERSONAL ADVENTURER</div><h2>${esc(stu.num ?? '')}號 ${esc(stu.name || stu.id)}</h2><p>${cls?`${cls.icon} ${esc(cls.name)}｜${cls.type}職業`: '尚未選擇職業'}${g ? `｜${esc(g.name)}｜${String(g.presidentId)===sid?'👑 會長':'公會會員'}` : '｜尚未加入公會'}</p>${title?`<span class="v111-title-pill">${esc(title.icon)} ${esc(title.name)}</span>`:''}</div><div class="v111-level">Lv.<strong>${r.level}</strong></div></div>
      <div class="v111-xp-line"><span>經驗值 ${money(r.xp)} / ${xpNeed(r.level)} EXP</span><span>升級可獲得 ${Math.floor(num(pointsData.guildSettings.pointsPerLevel,3))} 點能力點</span></div><div class="v111-progress"><i style="width:${xpPct}%"></i></div>
      <div class="v111-stat-grid"><div class="v111-stat hp"><span>❤️ 生命</span><strong>${effective.maxHp}</strong><small>每點能力 +12 HP</small></div><div class="v111-stat atk"><span>⚔️ 攻擊</span><strong>${effective.attack}</strong><small>每點能力 +2 ATK</small></div><div class="v111-stat def"><span>🛡️ 防禦</span><strong>${effective.defense}</strong><small>每點能力 +1 DEF</small></div><div class="v111-stat free"><span>✨ 可用點數</span><strong>${r.freePoints}</strong><small>升級取得</small></div></div>
      ${cls?`<div class="guild-rule-note"><strong>${cls.icon} ${esc(cls.name)}｜${cls.type}職業</strong><br>${esc(cls.desc)}<br><small>Lv.20 基準：HP ${cls.hp}／ATK ${cls.attack}／DEF ${cls.defense}</small></div>`:`<div class="guild-rule-note">選擇你的初始職業！選定後不能自行更換；未來轉職由老師協助。</div><div class="v111-class-picker">${Object.values(RPG_CLASSES).map(c=>`<button class="v111-class-choice" data-v111-action="student-choose-class" data-class="${c.key}"><b>${c.icon} ${c.name}</b><small>${c.type}｜HP ${c.hp} ATK ${c.attack} DEF ${c.defense}</small><span>${esc(c.desc)}</span></button>`).join('')}</div>`}
      <div class="v111-allocation"><strong>能力培養</strong><span>每次分配 1 點能力：</span><button class="guild-btn" data-v111-action="allocate" data-stat="hp" ${r.freePoints<1?'disabled':''}>❤️ +12 生命</button><button class="guild-btn" data-v111-action="allocate" data-stat="atk" ${r.freePoints<1?'disabled':''}>⚔️ +2 攻擊</button><button class="guild-btn" data-v111-action="allocate" data-stat="def" ${r.freePoints<1?'disabled':''}>🛡️ +1 防禦</button></div>
      <div class="v111-title-row"><label>佩戴公會冒險稱號<select id="v111-title-select">${htmlTitleOptions(stu)}</select></label><span>已解鎖 ${earned.length} / ${titleDefs().length} 種</span></div>
      <div class="v111-title-collection">${earned.map(t=>`<span class="v111-title-chip" title="${esc(t.desc)}">${esc(t.icon)} ${esc(t.name)}</span>`).join('')||'<span class="guild-muted">繼續累積經驗、參與戰鬥以解鎖稱號。</span>'}</div>
      <div class="v111-hero-foot"><span>正式結算貢獻：<b>${money(r.contributionStars)} ⭐</b></span><span>本公會貢獻：<b>${money(progress)} ⭐</b></span><span>競技勝敗：<b>${r.wins} 勝／${r.losses} 敗</b></span><span>累積 BOSS 傷害：<b>${Math.floor(r.bossDamage)}</b></span></div>
    </section>
    ${teacher()?`<section class="guild-panel"><div class="guild-panel-title">🎓 導師｜轉職與能力點退還</div><p class="guild-muted">學生自行選擇初始職業；只有導師能替已選職業的學生轉職。轉職不會返還已分配點數。能力點退還僅由導師執行，並會留下紀錄。</p><div class="v111-duel-selects"><label>學生<select id="v111-class-student">${students().map(x=>`<option value="${esc(x.id)}" ${String(x.id)===sid?'selected':''}>${esc(x.num)}號 ${esc(x.name)}（${classLabel(rpgOf(x).classKey)}）</option>`).join('')}</select></label><label>轉職為<select id="v111-class-choice">${Object.values(RPG_CLASSES).map(c=>`<option value="${c.key}" ${rpgOf(stu).classKey===c.key?'selected':''}>${c.icon} ${c.name}｜${c.type}</option>`).join('')}</select></label></div><button class="guild-btn primary" data-v111-action="assign-class">確認教師轉職</button><div class="v111-duel-selects"><label>退還哪一項能力點<select id="v111-refund-stat"><option value="hp">生命（每點 -12 HP）</option><option value="atk">攻擊（每點 -2 ATK）</option><option value="def">防禦（每點 -1 DEF）</option></select></label><label>退還點數<input id="v111-refund-count" type="number" min="1" max="99" value="1"></label></div><button class="guild-btn danger" data-v111-action="refund-stat">退還能力點</button></section>`:''}
    <section class="guild-panel"><div class="guild-panel-title">📊 公會個人貢獻榜</div>${renderContributionBoard(g)}</section>`;
  }
  function renderContributionBoard(g) {
    if (!g) return '<div class="guild-empty">加入公會後，這裡會顯示你與隊友的正式結算貢獻。</div>';
    const rows = memberList(g).map(s=>({s,v:num(g.memberContribution?.[String(s.id)])})).sort((a,b)=>b.v-a.v);
    return rows.length ? rows.map((x,i)=>`<div class="v111-rank-row"><span>${i===0?'🥇':i===1?'🥈':i===2?'🥉':`#${i+1}`} ${esc(x.s.name)}</span><b>${money(x.v)} ⭐</b></div>`).join('') : '<div class="guild-empty">尚無結算貢獻紀錄。</div>';
  }
  function guildOptions(except='') { return guilds().filter(g=>String(g.id)!==String(except)).map(g=>`<option value="${esc(g.id)}">${esc(g.icon||'🛡️')} ${esc(g.name)}</option>`).join(''); }
  function renderArena(g) {
    if (!g) return '<div class="guild-empty">目前操作角色尚未加入公會；加入後即可代表自己的公會出戰。</div>';
    const enemies = guilds().filter(x => String(x.id) !== String(g.id) && memberList(x).length);
    const options = enemies.map(eg => `<optgroup label="${esc(eg.icon || '🛡️')} ${esc(eg.name)}">${memberList(eg).map(s => {
      const st = statsOf(s);
      return `<option value="${esc(s.id)}">${esc(s.num)}號 ${esc(s.name)}｜Lv.${st.level}｜❤️${st.hp} ⚔️${st.attack} 🛡️${st.defense}</option>`;
    }).join('')}</optgroup>`).join('');
    const actor = student(activeActor());
    const ar = actor ? statsOf(actor) : {hp:100,attack:10,defense:5,level:1};
    const r = actor ? rpgOf(actor) : null;
    const used = r && r.arenaDate === nowKey() ? r.arenaUsed : 0;
    const limit = Math.max(1,Math.floor(num(pointsData.guildSettings.pvpDailyLimit,2)));
    const firstOpponent = enemies.flatMap(memberList)[0];
    const firstEnemyGuild = firstOpponent ? guildOf(firstOpponent.id) : null;
    const firstEnemyStats = firstOpponent ? statsOf(firstOpponent) : null;
    return `<section class="guild-panel"><div class="guild-panel-title">⚔️ 公會競技場｜角色對決</div>
      <p class="guild-muted">系統已自動使用「${esc(g.name)}」作為我方公會。只要選擇對手角色，對方所屬公會就會依會員資料自動判定，不需要另外選擇公會。</p>
      <div class="v111-duel-preview"><div><b>🛡️ 我方角色｜${esc(actor?.name || '未選擇')}</b><span>Lv.${ar.level}　${classLabel(ar.classKey)}　❤️ ${ar.hp}　⚔️ ${ar.attack}　🛡️ ${ar.defense}</span></div><div class="v111-duel-vs">VS</div><div><b>🎯 挑戰對手</b><span>${firstOpponent && firstEnemyGuild ? `${esc(firstEnemyGuild.name)}｜${esc(firstOpponent.name)}｜Lv.${firstEnemyStats.level} ❤️${firstEnemyStats.hp} ⚔️${firstEnemyStats.attack} 🛡️${firstEnemyStats.defense}` : '請選擇其他公會的角色'}</span></div></div>
      <label class="v111-opponent-picker">選擇挑戰對手<select id="v111-enemy-student">${options || '<option value="">目前沒有其他公會的可挑戰會員</option>'}</select></label>
      <div class="v111-duel-selects"><label>戰鬥模式<select id="v111-duel-mode"><option value="manual">🎮 手動逐回合</option><option value="auto">⚡ 自動結算</option></select></label><label>戰鬥策略<select id="v111-duel-style"><option value="balanced">⚖️ 穩健：攻守均衡</option><option value="fierce">🔥 猛攻：傷害提高，承受傷害也提高</option><option value="guard">🛡️ 防守：攻擊降低，承受傷害大幅降低</option></select></label><div class="v111-limit-box">今日已挑戰 <b>${used} / ${limit}</b> 次</div></div>
      <button class="guild-btn primary" data-v111-action="arena-fight" ${enemies.length===0||used>=limit?'disabled':''}>⚔️ 使用目前角色出戰</button>
      <p class="guild-hint">雙方都會依照實際攻擊、防禦與生命數值持續交鋒；最多 ${Math.max(1,Math.floor(num(pointsData.guildSettings.battleMaxRounds,20)))} 回合；回合上限判定：${pointsData.guildSettings.battleTiebreak==='damage'?'累積傷害較高者':'剩餘生命比例較高者'}。角色戰後恢復滿血，能力值與經驗保留。</p>
    </section>`;
  }
  function chooseAiStyle(hp,max) { const ratio=hp/max; return ratio<0.35?'guard':(Math.random()<0.25?'fierce':'balanced'); }
  function styleProfile(style) { return style==='fierce'?{attack:1.35,incoming:1.22}:style==='guard'?{attack:0.82,incoming:0.66}:{attack:1,incoming:1}; }
  function combatProfile(stu, style) {
    const st=statsOf(stu), r=rpgOf(stu);
    return {name:stu.name||'角色',...st,hp:st.maxHp,style:style||'balanced',classKey:r.classKey||'',cooldown:0,marks:0,armorBreakHits:0,counterCharges:0,counterCooldown:0,emergencyUsed:false};
  }
  function classDamage(att,def,skillMultiplier=1,ignoreDefense=0,physical=true) {
    const profile=styleProfile(att.style||'balanced');
    const targetDef=Math.max(0,def.defense*(1-ignoreDefense)-(def.armorBreakHits>0?def.defense*0.45:0));
    const effectiveDef=Math.max(0,targetDef);
    const raw=Math.max(1,att.attack*profile.attack*skillMultiplier*100/(100+effectiveDef*2));
    const critRate=att.classKey==='assassin'?0.20:0.05;
    const critDamage=att.classKey==='assassin'?1.90:1.50;
    const critical=Math.random()<critRate;
    const variance=0.9+Math.random()*0.2;
    let damage=Math.max(1,Math.round(raw*variance*(critical?critDamage:1)));
    if(att.classKey==='warrior') {
      const ratio=att.hp/att.maxHp;
      const bonus=ratio<=0.25?0.24:ratio<=0.5?0.16:ratio<=0.75?0.08:0;
      damage=Math.max(1,Math.round(damage*(1+bonus)));
    }
    const incoming=styleProfile(def.style||'balanced').incoming;
    damage=Math.max(1,Math.round(damage*incoming));
    if(def.classKey==='guardian') {
      damage=Math.max(1,Math.round(damage*0.90));
      damage=Math.min(damage,Math.max(1,Math.floor(def.maxHp*0.35)));
    }
    return {damage,critical,raw:Math.round(raw),effectiveDef,physical};
  }
  function simulateDuel(aStu,bStu,playerStyle) {
    const a=combatProfile(aStu,playerStyle||'balanced'), b=combatProfile(bStu,'balanced');
    const lines=[]; let round=0; const maxRounds=Math.max(1,Math.min(100,Math.floor(num(pointsData.guildSettings.battleMaxRounds,20))));
    const cdTick=x=>{if(x.cooldown>0)x.cooldown--;if(x.counterCooldown>0)x.counterCooldown--;};
    function takeAction(att,def,side) {
      if(att.hp<=0||def.hp<=0)return;
      cdTick(att);
      let multiplier=1,ignore=0,skill='',physical=['warrior','guardian','assassin'].includes(att.classKey);
      let heal=0,guaranteedCrit=false;
      if(att.classKey==='warrior') {
        if(att.cooldown<=0){multiplier=1.30;skill='重擊';att.cooldown=3;}
      } else if(att.classKey==='mage') {
        if(att.cooldown<=0){multiplier=1.25;ignore=1;skill='奧術爆發';att.cooldown=3;} else ignore=0.35;
        physical=false;
      } else if(att.classKey==='guardian') {
        if(att.counterCharges<=0&&att.counterCooldown<=0&&['warrior','guardian','assassin'].includes(def.classKey)){
          att.counterCharges=3;att.counterCooldown=4;skill='防禦反擊（啟動）';
        }
      } else if(att.classKey==='assassin') {
        if(att.cooldown<=0){skill='暗殺';guaranteedCrit=true;att.cooldown=3;}
      } else if(att.classKey==='priest') {
        if(att.cooldown<=0){multiplier=1.10;skill='聖療打擊';att.cooldown=4;heal=Math.round(att.maxHp*0.10);}
        physical=false;
      } else if(att.classKey==='demon') {
        physical=false;
        if(att.marks>=3&&att.cooldown<=0){multiplier=1.80;skill='深淵爆裂';att.cooldown=3;att.marks=0;}
      }
      // 迴避獨立判定；法術職業與物理職業沿用基礎5%，刺客18%。
      const evadeRate=def.classKey==='assassin'?0.18:0.05;
      if(Math.random()<evadeRate){lines.push(`${side}「${att.name}」${skill?`準備施展${skill}，但`:''}攻擊被「${def.name}」閃避。`);return;}
      let result=classDamage(att,def,multiplier,ignore,physical);
      if(guaranteedCrit&&!result.critical){result.critical=true;result.damage=Math.max(1,Math.round(result.damage*1.9));} else if(guaranteedCrit){result.critical=true;}
      const before=def.hp; def.hp=Math.max(0,def.hp-result.damage);
      lines.push(`${side}「${att.name}」${skill?`施展${skill}`:'發動攻擊'}${result.critical?'（暴擊！）':''}，對「${def.name}」造成 ${result.damage} 傷害；HP ${before} → ${def.hp}/${def.maxHp}。`);
      if(att.classKey==='warrior'&&att.hp>0){const recovered=Math.min(att.maxHp-att.hp,Math.max(0,Math.round(result.damage*0.08)));if(recovered>0){att.hp+=recovered;lines.push(`戰士「${att.name}」吸血恢復 ${recovered} HP。`);}}
      // 戰士重擊命中後，目標接下來三次攻擊承受45%破甲。
      if(att.classKey==='warrior'&&skill==='重擊'&&def.hp>0){def.armorBreakHits=3;lines.push(`「${def.name}」防禦遭破甲45%，持續對方接下來3次成功攻擊。`);}
      if(def.armorBreakHits>0&&att.classKey==='warrior'&&skill!=='重擊')def.armorBreakHits=Math.max(0,def.armorBreakHits-1);
      // 守護者只反擊物理攻擊；依當下有效防禦力的15%造成固定反傷，最多3次。
      if(def.classKey==='guardian'&&def.counterCharges>0&&physical&&def.hp>0){
        const reflectDef=Math.max(0,def.defense-(def.armorBreakHits>0?def.defense*0.45:0));
        const reflect=Math.max(1,Math.round(reflectDef*0.15));
        const attackerBefore=att.hp;att.hp=Math.max(0,att.hp-reflect);def.counterCharges--;
        lines.push(`守護者「${def.name}」防禦反擊，依防禦力反傷 ${reflect} 點；「${att.name}」HP ${attackerBefore} → ${att.hp}/${att.maxHp}。剩餘反擊 ${def.counterCharges} 次。`);
      }
      // 牧師緊急治療：單次傷害達最大生命18%，且受到攻擊後仍存活，每場一次。
      if(def.classKey==='priest'&&!def.emergencyUsed&&def.hp>0&&result.damage>=def.maxHp*0.18){
        const recovery=Math.max(1,Math.round(def.maxHp*0.06));const old=def.hp;def.hp=Math.min(def.maxHp,def.hp+recovery);def.emergencyUsed=true;
        lines.push(`牧師「${def.name}」觸發緊急治療，恢復 ${def.hp-old} HP（每場限一次）。`);
      }
      // 牧師主動治療與傷害同時結算。
      if(att.classKey==='priest'&&heal>0&&att.hp>0){const old=att.hp;att.hp=Math.min(att.maxHp,att.hp+heal);lines.push(`「${att.name}」聖療回復 ${att.hp-old} HP。`);}
      // 魔族普通攻擊命中累積印記；引爆時消耗三層。
      if(att.classKey==='demon'&&skill!=='深淵爆裂'&&def.hp>0){att.marks=Math.min(3,att.marks+1);lines.push(`「${att.name}」累積深淵印記 ${att.marks}/3。`);}
    }
    while(a.hp>0&&b.hp>0&&round<maxRounds){
      round++;b.style=chooseAiStyle(b.hp,b.maxHp);
      const order=Math.random()<0.5?[['我方',a,b],['對手',b,a]]:[['對手',b,a],['我方',a,b]];
      lines.push(`── 第 ${round} 回合 ──`);
      for(const [side,att,def] of order){if(att.hp<=0||def.hp<=0)continue;takeAction(att,def,side);}
      lines.push(`回合結束：我方 ${a.hp}/${a.maxHp} HP｜對手 ${b.hp}/${b.maxHp} HP。`);
    }
    let winner='draw';
    if(a.hp<=0&&b.hp>0)winner='B';else if(b.hp<=0&&a.hp>0)winner='A';
    else if(a.hp>0&&b.hp>0){const rule=pointsData.guildSettings.battleTiebreak||'hp';if(rule==='damage'){const da=a.maxHp-a.hp,db=b.maxHp-b.hp;if(da>db)winner='A';else if(db>da)winner='B';lines.push(`達到 ${maxRounds} 回合上限，依累積造成傷害判定${winner==='A'?'我方':winner==='B'?'對手':'平手'}。`);}else{const ar=a.hp/a.maxHp,br=b.hp/b.maxHp;if(ar>br+0.005)winner='A';else if(br>ar+0.005)winner='B';lines.push(`達到 ${maxRounds} 回合上限，依剩餘生命比例判定${winner==='A'?'我方':winner==='B'?'對手':'平手'}。`);}}
    if(a.hp<=0)lines.push(`我方「${a.name}」生命歸零，戰鬥結束。`);if(b.hp<=0)lines.push(`對手「${b.name}」生命歸零，戰鬥結束。`);
    return {winner,rounds:round,aHp:a.hp,bHp:b.hp,aMaxHp:a.maxHp,bMaxHp:b.maxHp,lines};
  }
  function arenaFight() {
    const sid = activeActor(), actor = student(sid), own = guildOf(sid);
    if (!actor || !own || !auth('公會競技場出戰')) { if (!own) alert('目前操作角色必須先加入公會。'); return; }
    const r = rpgOf(actor), today = nowKey();
    if (r.arenaDate !== today) { r.arenaDate = today; r.arenaUsed = 0; }
    const limit = Math.max(1, Math.floor(num(pointsData.guildSettings.pvpDailyLimit,2)));
    if (r.arenaUsed >= limit) { alert(`今日挑戰次數已達上限（${limit} 次）。`); return; }
    const target = student($('v111-enemy-student')?.value || '');
    const enemyGuild = target ? guildOf(target.id) : null;
    if (!target || !enemyGuild || String(enemyGuild.id) === String(own.id)) {
      alert('請從其他公會的對手名單中選擇一位有效角色。'); return;
    }
    const style = $('v111-duel-style')?.value || 'balanced';
    const manualMode=$('v111-duel-mode')?.value!=='auto';
    if(manualMode){
      const a=combatProfile(actor,style),b=combatProfile(target,'balanced');
      const maxRounds=Math.max(1,Math.min(100,Math.floor(num(pointsData.guildSettings.battleMaxRounds,20))));
      battlePlayback={title:'⚔️ 公會競技場',subtitle:`${actor.name} VS ${target.name}`,manual:true,lines:[],step:0,aName:actor.name,bName:target.name,aHp:a.hp,bHp:b.hp,aMaxHp:a.maxHp,bMaxHp:b.maxHp,session:{kind:'arena',actorId:sid,targetId:String(target.id),a,b,round:0,maxRounds,tie:pointsData.guildSettings.battleTiebreak||'hp',lines:[],done:false,enemyIntent:'等待你先發制人'}};
      lastBattleResult='';renderWrapper();return;
    }
    const result = simulateDuel(actor, target, style);
    // 只有確認對手與戰鬥結果有效後才扣除次數，避免操作錯誤消耗挑戰額度。
    r.arenaUsed++; r.duels++;
    const tr = rpgOf(target);
    let outcome = '平手';
    if (result.winner === 'A') {
      r.wins++; tr.losses++; outcome = '勝利';
      own.warPoints = num(own.warPoints) + Math.max(1,num(pointsData.guildSettings.arenaWinPoints,3));
      own.warWins = num(own.warWins) + 1; enemyGuild.warLosses = num(enemyGuild.warLosses) + 1;
      const levels = gainXp(actor,num(pointsData.guildSettings.arenaWinXp,12),'競技勝利');
      if (levels) log(`${actor.name} 競技勝利升級 ${levels} 級。`);
    } else if (result.winner === 'B') {
      r.losses++; tr.wins++; outcome = '落敗';
      gainXp(actor,num(pointsData.guildSettings.arenaLossXp,5),'競技參與');
    } else {
      gainXp(actor,Math.max(1,Math.floor(num(pointsData.guildSettings.arenaLossXp,5)/2)),'競技參與');
    }
    unlockTitles(actor); unlockTitles(target);
    const record = {
      id:`duel_${Date.now()}`, date:today,
      attackerId:sid, attackerName:actor.name, attackerClass:r.classKey||'', attackerGuildId:own.id, attackerGuild:own.name,
      targetId:target.id, targetName:target.name, targetClass:tr.classKey||'', targetGuildId:enemyGuild.id, targetGuild:enemyGuild.name,
      outcome, rounds:result.rounds, aHp:result.aHp, bHp:result.bHp,
      aMaxHp:result.aMaxHp, bMaxHp:result.bMaxHp, lines:result.lines
    };
    pointsData.guildBattleHistory.unshift(record);
    pointsData.guildBattleHistory.length = Math.min(pointsData.guildBattleHistory.length,100);
    const linesHtml = result.lines.map(line => `<li>${esc(line)}</li>`).join('');
    battlePlayback={title:'⚔️ 公會競技場',subtitle:`${actor.name} VS ${target.name}`,lines:result.lines.slice(),step:manualMode?0:result.lines.length,manual:manualMode,final:`${outcome==='勝利'?'🏆 勝利！':outcome==='落敗'?'⚔️ 戰鬥落敗':'🤝 平手'}｜${result.rounds} 回合`,aName:actor.name,bName:target.name,aHp:result.aHp,aMax:result.aMaxHp,bHp:result.bHp,bMax:result.bMaxHp};
    lastBattleResult = '';
    log(`「${own.name}」派出 ${actor.name} 挑戰「${enemyGuild.name}」的 ${target.name}，結果：${outcome}（${result.rounds} 回合）。`);
    save();
  }
  function createBoss() {
    if(!teacher()) { if(typeof toggleStarAdminMode==='function') toggleStarAdminMode(); return; }
    const name=String($('v111-boss-name')?.value||'').trim();
    const hp=Math.max(10,Math.floor(num($('v111-boss-hp')?.value,1000)));
    const atk=Math.max(1,Math.floor(num($('v111-boss-atk')?.value,12)));
    const def=Math.max(0,Math.floor(num($('v111-boss-def')?.value,4)));
    const reward=Math.max(0,Math.floor(num($('v111-boss-reward')?.value,50)));
    if(!name){alert('請輸入 BOSS 名稱。');return;}
    if(pointsData.guildBoss?.status==='active' && num(pointsData.guildBoss.currentHp)>0 && !confirm('目前仍有尚未討伐完成的 BOSS，確定要結束舊討伐並建立新 BOSS 嗎？')) return;
    pointsData.guildBoss={id:`boss_${Date.now()}`,name,maxHp:hp,currentHp:hp,attack:atk,defense:def,rewardFund:reward,status:'active',createdAt:nowKey(),damageByGuild:{},damageByStudent:{},records:[],defeatedAt:''};
    log(`導師發布集體 BOSS「${name}」：生命 ${hp}、攻擊 ${atk}、防禦 ${def}。`);
    save();
  }
  function renderBoss(g) {
    const b=pointsData.guildBoss;
    const teacherForm=teacher()?`<section class="guild-panel"><div class="guild-panel-title">🧙 導師｜發布集體 BOSS</div><div class="v111-boss-form"><label>BOSS 名稱<input id="v111-boss-name" placeholder="例如：混沌巨龍" value="${b&&b.status==='active'?'': '混沌巨龍'}"></label><label>生命 HP<input type="number" id="v111-boss-hp" min="10" value="1000"></label><label>攻擊 ATK<input type="number" id="v111-boss-atk" min="1" value="14"></label><label>防禦 DEF<input type="number" id="v111-boss-def" min="0" value="5"></label><label>擊敗獎勵公會資金<input type="number" id="v111-boss-reward" min="0" value="60"></label></div><button class="guild-btn primary" data-v111-action="create-boss">🐉 發布／重新設定 BOSS</button></section>`:'';
    if(!b) return `${teacherForm}<section class="guild-panel guild-empty"><h3>🐉 尚未發布集體 BOSS</h3><p>由導師發布後，全班各公會會員都能派出自己的角色參與討伐。</p></section>`;
    const pct=Math.max(0,Math.min(100,num(b.currentHp)/Math.max(1,num(b.maxHp))*100));
    const r=student(activeActor())?rpgOf(student(activeActor())):null;
    const gDamage=num(b.damageByGuild?.[g?.id]);
    const already=r && r.bossEventIds.includes(b.id);
    const ranking=Object.entries(b.damageByGuild||{}).map(([id,dmg])=>({g:guilds().find(x=>String(x.id)===String(id)),dmg})).filter(x=>x.g).sort((a,c)=>c.dmg-a.dmg);
    const recent=(b.records||[]).slice(-8).reverse();
    return `${teacherForm}<section class="v111-boss-card"><div class="v111-boss-title"><div><span>WORLD RAID</span><h2>🐉 ${esc(b.name)}</h2><p>${b.status==='defeated'?'🏆 已成功討伐！':'全班公會共同討伐中'}</p></div><strong>${b.status==='defeated'?'DEFEATED':'BOSS'}</strong></div><div class="v111-boss-hp"><div><b>❤️ ${Math.max(0,Math.ceil(num(b.currentHp)))}</b><span> / ${num(b.maxHp)} HP</span></div><div class="v111-boss-bar"><i style="width:${pct}%"></i></div><small>剩餘生命 ${pct.toFixed(1)}%</small></div><div class="v111-boss-stats"><span>⚔️ 攻擊 ${b.attack}</span><span>🛡️ 防禦 ${b.defense}</span><span>🏅 擊敗獎勵 ${b.rewardFund} 公會資金</span></div>
      <div class="v111-boss-action"><div><b>目前操作角色</b><span>${student(activeActor())?esc(student(activeActor()).name):'未選擇'}｜${g?esc(g.name):'尚未加入公會'}</span></div><label>戰鬥模式<select id="v111-boss-mode"><option value="manual">🎮 手動逐回合</option><option value="auto">⚡ 自動結算</option></select></label><label>戰鬥策略<select id="v111-boss-style"><option value="balanced">⚖️ 穩健</option><option value="fierce">🔥 猛攻</option><option value="guard">🛡️ 防守</option></select></label><button class="guild-btn primary" data-v111-action="boss-raid" ${!g||already||b.status!=='active'||num(b.currentHp)<=0?'disabled':''}>🐲 派出角色討伐</button></div><p class="guild-hint">每位學生對同一隻 BOSS 可出戰一次；單場結束後角色恢復滿血。造成的傷害會永久累計至全班 BOSS 血量。</p></section>
      <section class="guild-panel"><div class="guild-panel-title">🏅 公會討伐貢獻排行</div>${ranking.map((x,i)=>`<div class="v111-rank-row"><span>${i===0?'🥇':i===1?'🥈':i===2?'🥉':`#${i+1}`} ${esc(x.g.name)}</span><b>${Math.floor(x.dmg)} 傷害</b></div>`).join('')||'<div class="guild-empty">尚無討伐紀錄。</div>'}</section>
      <section class="guild-panel"><div class="guild-panel-title">📜 最近討伐紀錄</div>${recent.map(x=>`<div class="v111-rank-row"><span>${esc(x.studentName)}｜${esc(x.guildName)}</span><b>造成 ${x.damage} 傷害</b></div>`).join('')||'<div class="guild-empty">等待第一位勇者出戰。</div>'}</section>`;
  }
  function raidBoss() {
    const sid=activeActor(),stu=student(sid),g=guildOf(sid),b=pointsData.guildBoss;
    if(!stu||!g||!b||b.status!=='active'){alert('目前沒有可參與的有效 BOSS 討伐，或學生尚未加入公會。');return;}
    if(!auth('集體 BOSS 討伐')) return;
    const r=rpgOf(stu), heroStats=statsOf(stu);
    if(r.bossEventIds.includes(b.id)){alert('你已經參與過這隻 BOSS 的討伐，每人每隻 BOSS 限出戰一次。');return;}
    const style=$('v111-boss-style')?.value||'balanced',p=styleProfile(style);
    if($('v111-boss-mode')?.value!=='auto'){
      const hero=combatProfile(stu,style),boss={name:b.name,hp:num(b.currentHp),maxHp:num(b.maxHp),attack:num(b.attack),defense:num(b.defense),classKey:'boss',style:'balanced',cooldown:0,marks:0,armorBreakHits:0,counterCharges:0,counterCooldown:0,emergencyUsed:false};
      const maxRounds=Math.max(1,Math.min(100,Math.floor(num(pointsData.guildSettings.battleMaxRounds,20))));
      battlePlayback={title:'🐉 公會 BOSS 討伐',subtitle:`${stu.name} VS ${b.name}`,manual:true,lines:[],step:0,aName:stu.name,bName:b.name,aHp:hero.hp,bHp:boss.hp,aMaxHp:hero.maxHp,bMaxHp:boss.maxHp,session:{kind:'boss',actorId:String(sid),a:hero,b:boss,round:0,maxRounds,tie:pointsData.guildSettings.battleTiebreak||'hp',lines:[],damage:0,done:false,enemyIntent:'BOSS 正在蓄力'}};
      renderWrapper();return;
    }
    const autoHero=combatProfile(stu,style),autoBoss={name:b.name,hp:num(b.currentHp),maxHp:num(b.maxHp),attack:num(b.attack),defense:num(b.defense),classKey:'boss',style:'balanced',cooldown:0,marks:0,armorBreakHits:0,counterCharges:0,counterCooldown:0,emergencyUsed:false};
    let heroHp=autoHero.hp,bossHp=autoBoss.hp,damage=0,round=0; const lines=[];
    const autoMax=Math.max(1,Math.min(100,Math.floor(num(pointsData.guildSettings.battleMaxRounds,20))));
    while(heroHp>0 && bossHp>0 && round<autoMax) {
      round++;const before=autoBoss.hp;
      manualResolve(autoHero,autoBoss,'auto','勇者',lines);damage+=Math.max(0,before-autoBoss.hp);bossHp=autoBoss.hp;heroHp=autoHero.hp;
      if(bossHp<=0||heroHp<=0)break;
      const retaliation=Math.max(1,Math.round(Math.max(1,autoBoss.attack-autoHero.defense*0.58)*(0.9+Math.random()*0.15)*styleProfile(autoHero.style).incoming));
      const old=autoHero.hp;autoHero.hp=Math.max(0,autoHero.hp-retaliation);heroHp=autoHero.hp;lines.push(`🐉 BOSS 反擊，造成 ${retaliation} 傷害；勇者 HP ${old} → ${heroHp}/${autoHero.maxHp}。`);
    }
    const battleMax=Math.max(1,Math.min(100,Math.floor(num(pointsData.guildSettings.battleMaxRounds,20))));
    let timeoutVerdict='';
    if(heroHp>0&&bossHp>0&&round>=battleMax){
      if((pointsData.guildSettings.battleTiebreak||'hp')==='damage'){const received=heroStats.maxHp-heroHp;timeoutVerdict=damage>received?'勇者依累積傷害勝出':damage<received?'BOSS 依累積傷害勝出':'雙方平手';}
      else {const heroRatio=heroHp/heroStats.maxHp,bossRatio=bossHp/Math.max(1,num(b.maxHp));timeoutVerdict=heroRatio>bossRatio?'勇者依剩餘生命比例勝出':heroRatio<bossRatio?'BOSS 依剩餘生命比例勝出':'雙方平手';}
      lines.push(`達到 ${battleMax} 回合上限：${timeoutVerdict}。`);
    }
    const actualDamage=Math.min(num(b.currentHp),Math.floor(damage));
    b.currentHp=Math.max(0,num(b.currentHp)-actualDamage); b.damageByGuild[String(g.id)]=num(b.damageByGuild[String(g.id)])+actualDamage; b.damageByStudent[String(sid)]=num(b.damageByStudent[String(sid)])+actualDamage;
    b.records.push({studentId:sid,studentName:stu.name,guildId:g.id,guildName:g.name,damage:actualDamage,date:nowKey()});
    r.bossEventIds.push(b.id); r.bossDamage+=actualDamage; gainXp(stu,Math.max(5,Math.floor(actualDamage/20)+5),'BOSS 討伐經驗'); unlockTitles(stu); g.totalBossDamage=num(g.totalBossDamage)+actualDamage;
    if(b.currentHp<=0 && b.status!=='defeated') {
      b.status='defeated'; b.defeatedAt=nowKey();
      const contributed=Object.entries(b.damageByGuild||{}).map(([id,d])=>({g:guilds().find(x=>String(x.id)===String(id)),d:num(d)})).filter(x=>x.g&&x.d>0);
      const total=contributed.reduce((s,x)=>s+x.d,0); let paid=0;
      contributed.forEach(x=>{const share=total>0?Math.floor(num(b.rewardFund)*x.d/total):0;x.g.guildFund=money(num(x.g.guildFund)+share);paid+=share;log(`「${esc(x.g.name)}」依 BOSS 貢獻分配獲得 ${share} 公會資金。`);});
      const top=contributed.sort((a,c)=>c.d-a.d)[0]; if(top&&num(b.rewardFund)>paid) top.g.guildFund=money(num(top.g.guildFund)+num(b.rewardFund)-paid);
      (b.records||[]).forEach(rec=>{const member=student(rec.studentId);if(member){const rr=rpgOf(member);rr.bossKills++;unlockTitles(member);gainXp(member,10,'BOSS 擊敗獎勵');}});
      log(`全班成功擊敗集體 BOSS「${esc(b.name)}」！獎勵資金依各公會傷害比例分配。`);
    }
    battlePlayback={title:'🐉 公會 BOSS 討伐',subtitle:`${stu.name} VS ${b.name}`,lines:lines.slice(),step:$('v111-boss-mode')?.value==='auto'?lines.length:0,manual:$('v111-boss-mode')?.value!=='auto',final:`本次造成 ${actualDamage} 傷害｜勇者剩餘 HP ${heroHp}/${heroStats.maxHp}｜BOSS 剩餘 HP ${Math.max(0,b.currentHp)}${timeoutVerdict?'｜'+timeoutVerdict:''}${b.status==='defeated'?'｜全班討伐成功！':''}`,aName:stu.name,bName:b.name,aHp:heroHp,aMaxHp:heroStats.maxHp,bHp:Math.max(0,b.currentHp),bMaxHp:b.maxHp};
    lastBattleResult='';
    if(typeof savePointsData==='function') savePointsData();
    if(typeof window.renderGuildSystem==='function') window.renderGuildSystem();
  }
  function renderBattleHistory() {
    const actorIdNow = activeActor();
    const allHistory = Array.isArray(pointsData.guildBattleHistory) ? pointsData.guildBattleHistory : [];
    const visibleHistory = teacher() ? allHistory : allHistory.filter(h => String(h.attackerId) === String(actorIdNow) || String(h.targetId) === String(actorIdNow));
    const history = visibleHistory.slice(lastBattleResult ? 1 : 0, 5);
    if (!history.length) return lastBattleResult ? '' : '<section class="guild-panel"><div class="guild-panel-title">📚 近期競技紀錄</div><div class="guild-empty">尚無這位角色的競技場戰鬥紀錄。</div></section>';
    return `<section class="guild-panel"><div class="guild-panel-title">📚 近期競技紀錄</div>${history.map((h,i)=>`<details class="v111-history-item"><summary><b>${i+1}. ${esc(h.attackerName)}（${esc(h.attackerGuild)}）vs ${esc(h.targetName)}（${esc(h.targetGuild)}）</b><span>${esc(h.date||'')}｜${esc(h.outcome||'')}｜${num(h.rounds)} 回合</span></summary><div class="v111-history-hp">我方 HP：${num(h.aHp)}/${num(h.aMaxHp,100)}｜對手 HP：${num(h.bHp)}/${num(h.bMaxHp,100)}</div><ol>${(h.lines||[]).map(line=>`<li>${esc(line)}</li>`).join('')}</ol></details>`).join('')}</section>`;
  }
  function renderBattlePlayback(){
    if(!battlePlayback)return '';
    const x=battlePlayback,interactive=!!x.session,session=interactive?x.session:null,done=interactive?!!session.done:x.step>=x.lines.length;
    const pct=(v,m)=>Math.max(0,Math.min(100,100*num(v)/Math.max(1,num(m))));
    const aHp=interactive?session.a.hp:x.aHp,bHp=interactive?session.b.hp:x.bHp,aMax=interactive?session.a.maxHp:x.aMaxHp,bMax=interactive?session.b.maxHp:x.bMax;
    const lines=interactive?session.lines:x.lines.slice(0,x.step);
    return `<div class="v114-battle-overlay"><section class="v114-battle-stage v115-game-stage"><div class="v114-stage-head"><h2>${esc(x.title)}</h2><span>${interactive?`第 ${session.round}/${session.maxRounds} 回合`:`戰鬥紀錄 ${Math.min(x.step,x.lines.length)} / ${x.lines.length} 行`}</span></div><p class="v114-stage-sub">${esc(x.subtitle)}｜${interactive&&!done?'請選擇本回合行動':'戰鬥結算'}</p><div class="v114-stage-versus"><div class="v114-fighter"><b>🛡️ ${esc(x.aName)}</b><div class="v114-hp-track"><i style="width:${pct(aHp,aMax)}%"></i></div><small>❤️ HP ${aHp} / ${aMax}</small>${interactive?`<small>⚔️ ${session.a.attack}　🛡️ ${session.a.defense}${session.a.marks!==undefined?`　🌑 印記 ${session.a.marks}/3`:''}</small>`:''}</div><div class="v114-vs">VS</div><div class="v114-fighter"><b>⚔️ ${esc(x.bName)}</b><div class="v114-hp-track"><i style="width:${pct(bHp,bMax)}%"></i></div><small>❤️ HP ${bHp} / ${bMax}</small>${interactive?`<small>⚔️ ${session.b.attack}　🛡️ ${session.b.defense}${session.b.marks!==undefined?`　🌑 印記 ${session.b.marks}/3`:''}</small>`:''}</div></div>${interactive?`<div class="v115-turn-banner">${done?'🏆 戰鬥結束':`🎮 你的回合：${esc(session.a.name)}！`}</div><div class="v115-action-grid"><button class="v115-action primary" data-v111-action="manual-turn" data-skill="normal" ${done?'disabled':''}>⚔️ 普通攻擊<small>穩定輸出，累積職業被動</small></button>${session.kind==='arena'?manualSkillOptions(session.a):manualSkillOptions(session.a)}</div><div class="v115-battle-meta"><span>敵方狀態：${esc(session.enemyIntent||'準備迎戰')}</span><span>${session.kind==='boss'?'🐉 BOSS 討伐':'🏟️ 公會競技場'}</span></div>`:''}<div class="v114-turn-log">${lines.slice(-16).map((line,i)=>`<p><b>${Math.max(1,lines.length-15+i)}.</b> ${esc(line)}</p>`).join('')||'<p>戰鬥開始！雙方目前皆為滿血，請選擇第一個行動。</p>'}</div>${done?`<div class="v114-final"><b>🏁 戰鬥結算</b><p>${esc(x.final||'戰鬥結束。')}</p></div>`:''}<div class="v114-controls">${!interactive&&!done&&x.manual?'<button class="v114-next" data-v111-action="battle-next">▶ 推進下一步</button>':''}<button class="v114-close" data-v111-action="battle-close">${done?'完成並關閉':'離開戰鬥畫面'}</button></div></section></div>`;
  }
  function manualSkillOptions(a){
    const cd=num(a.cooldown),key=a.classKey;let label='';
    if(key==='warrior')label=`💥 重擊${cd>0?`（冷卻 ${cd}）`:'（130% 傷害＋破甲）'}`;
    if(key==='mage')label=`🔮 奧術爆發${cd>0?`（冷卻 ${cd}）`:'（無視防禦）'}`;
    if(key==='guardian')label=`🛡️ 防禦反擊${num(a.counterCooldown)>0?`（冷卻 ${a.counterCooldown}）`:'（啟動三次反擊）'}`;
    if(key==='assassin')label=`🗡️ 暗殺${cd>0?`（冷卻 ${cd}）`:'（必定暴擊）'}`;
    if(key==='priest')label=`✨ 聖療打擊${cd>0?`（冷卻 ${cd}）`:'（傷害＋回復）'}`;
    if(key==='demon')label=`🌑 深淵爆裂${num(a.marks)<3?'（需3層印記）':cd>0?`（冷卻 ${cd}）`:'（180% 爆發）'}`;
    const unavailable=key==='guardian'?(num(a.counterCooldown)>0||num(a.counterCharges)>0):(cd>0||(key==='demon'&&num(a.marks)<3));
    return label?`<button class="v115-action skill" data-v111-action="manual-turn" data-skill="class" ${unavailable?'disabled':''}>${esc(label)}<small>職業專屬技能</small></button>`:'';
  }
  function manualResolve(att,def,choice,side,lines){
    if(att.hp<=0||def.hp<=0)return;
    if(att.cooldown>0)att.cooldown--;if(att.counterCooldown>0)att.counterCooldown--;
    let multiplier=1,ignore=0,skill='',physical=['warrior','guardian','assassin'].includes(att.classKey),heal=0,guaranteedCrit=false,skipDamage=false;
    const key=att.classKey;
    if(choice==='class'||choice==='auto'){
      if(key==='warrior'&&att.cooldown<=0){multiplier=1.30;skill='重擊';att.cooldown=3;}
      else if(key==='mage'&&att.cooldown<=0){multiplier=1.25;ignore=1;skill='奧術爆發';att.cooldown=3;physical=false;}
      else if(key==='guardian'&&att.counterCooldown<=0&&att.counterCharges<=0){att.counterCharges=3;att.counterCooldown=4;skill='防禦反擊';skipDamage=true;}
      else if(key==='assassin'&&att.cooldown<=0){skill='暗殺';guaranteedCrit=true;att.cooldown=3;}
      else if(key==='priest'&&att.cooldown<=0){multiplier=1.10;skill='聖療打擊';att.cooldown=4;heal=Math.round(att.maxHp*.10);physical=false;}
      else if(key==='demon'&&att.cooldown<=0&&att.marks>=3){multiplier=1.80;skill='深淵爆裂';att.cooldown=3;att.marks=0;physical=false;}
      else {lines.push(`${side}「${att.name}」技能尚未準備完成，改以普通攻擊應戰。`);}
    }else{
      if(key==='mage')ignore=.35;
      physical=['warrior','guardian','assassin'].includes(key);
    }
    if(skipDamage){lines.push(`${side}「${att.name}」架起防禦反擊姿態，接下來三次物理攻擊將受到反傷！`);return;}
    const evade=def.classKey==='assassin'?.18:.05;
    if(Math.random()<evade){lines.push(`${side}「${att.name}」${skill?`施展${skill}，但`:''}攻擊被「${def.name}」閃避！`);return;}
    const result=classDamage(att,def,multiplier,ignore,physical);
    if(guaranteedCrit&&!result.critical){result.critical=true;result.damage=Math.max(1,Math.round(result.damage*1.9));}else if(guaranteedCrit)result.critical=true;
    const before=def.hp;def.hp=Math.max(0,def.hp-result.damage);
    if(att.classKey==='guardian'&&def.classKey==='boss'){};
    lines.push(`${side}「${att.name}」${skill?`使出【${skill}】`:'普通攻擊'}${result.critical?'💥 暴擊！':''}，造成 ${result.damage} 傷害。${def.name} HP ${before} → ${def.hp}/${def.maxHp}。`);
    if(key==='warrior'&&att.hp>0){const healAmt=Math.min(att.maxHp-att.hp,Math.round(result.damage*.08));if(healAmt>0){att.hp+=healAmt;lines.push(`戰士吸血恢復 ${healAmt} HP。`);}}
    if(key==='warrior'&&skill==='重擊'&&def.hp>0){def.armorBreakHits=3;lines.push(`${def.name} 防禦遭破甲45%，持續三次成功攻擊。`);}
    if(def.armorBreakHits>0&&key==='warrior'&&skill!=='重擊')def.armorBreakHits--;
    if(def.classKey==='guardian'&&def.counterCharges>0&&physical&&def.hp>0){const refl=Math.max(1,Math.round(def.defense*(def.armorBreakHits>0?.55:1)*.15));const old=att.hp;att.hp=Math.max(0,att.hp-refl);def.counterCharges--;lines.push(`守護者反傷 ${refl} 點，${att.name} HP ${old} → ${att.hp}。`);}
    if(def.classKey==='priest'&&!def.emergencyUsed&&def.hp>0&&result.damage>=def.maxHp*.18){const rec=Math.max(1,Math.round(def.maxHp*.06));const old=def.hp;def.hp=Math.min(def.maxHp,def.hp+rec);def.emergencyUsed=true;lines.push(`牧師緊急治療恢復 ${def.hp-old} HP。`);}
    if(key==='priest'&&heal>0&&att.hp>0){const old=att.hp;att.hp=Math.min(att.maxHp,att.hp+heal);lines.push(`聖療回復 ${att.hp-old} HP。`);}
    if(key==='demon'&&skill!=='深淵爆裂'&&def.hp>0){att.marks=Math.min(3,num(att.marks)+1);lines.push(`深淵印記累積至 ${att.marks}/3。`);}
  }
  function judgeManualSession(sess){
    let winner='draw';if(sess.a.hp<=0&&sess.b.hp>0)winner='B';else if(sess.b.hp<=0&&sess.a.hp>0)winner='A';
    else if(sess.a.hp>0&&sess.b.hp>0&&sess.round>=sess.maxRounds){if(sess.tie==='damage'){const da=sess.a.maxHp-sess.a.hp,db=sess.b.maxHp-sess.b.hp;winner=da>db?'A':db>da?'B':'draw';sess.lines.push(`達到 ${sess.maxRounds} 回合上限，依累積造成傷害判定。`);}else{const ra=sess.a.hp/sess.a.maxHp,rb=sess.b.hp/sess.b.maxHp;winner=ra>rb+.005?'A':rb>ra+.005?'B':'draw';sess.lines.push(`達到 ${sess.maxRounds} 回合上限，依剩餘生命比例判定。`);}}
    if(sess.a.hp<=0||sess.b.hp<=0||sess.round>=sess.maxRounds){sess.done=true;sess.winner=winner;if(sess.kind==='arena')finishArenaManual(sess);else finishBossManual(sess);}
  }
  function finishArenaManual(sess){
    const actor=student(sess.actorId),target=student(sess.targetId),own=guildOf(sess.actorId),enemy=guildOf(sess.targetId);if(!actor||!target||!own||!enemy)return;
    const r=rpgOf(actor),tr=rpgOf(target);let outcome='平手';r.arenaUsed++;r.duels++;
    if(sess.winner==='A'){r.wins++;tr.losses++;outcome='勝利';own.warPoints=num(own.warPoints)+Math.max(1,num(pointsData.guildSettings.arenaWinPoints,3));own.warWins=num(own.warWins)+1;enemy.warLosses=num(enemy.warLosses)+1;gainXp(actor,num(pointsData.guildSettings.arenaWinXp,12),'競技勝利');}
    else if(sess.winner==='B'){r.losses++;tr.wins++;outcome='落敗';gainXp(actor,num(pointsData.guildSettings.arenaLossXp,5),'競技參與');}else gainXp(actor,Math.max(1,Math.floor(num(pointsData.guildSettings.arenaLossXp,5)/2)),'競技參與');
    unlockTitles(actor);unlockTitles(target);
    const rec={id:`duel_${Date.now()}`,date:nowKey(),attackerId:sess.actorId,attackerName:actor.name,attackerClass:r.classKey||'',attackerGuildId:own.id,attackerGuild:own.name,targetId:sess.targetId,targetName:target.name,targetClass:tr.classKey||'',targetGuildId:enemy.id,targetGuild:enemy.name,outcome,rounds:sess.round,aHp:sess.a.hp,bHp:sess.b.hp,aMaxHp:sess.a.maxHp,bMaxHp:sess.b.maxHp,lines:sess.lines.slice()};
    pointsData.guildBattleHistory.unshift(rec);pointsData.guildBattleHistory.length=Math.min(100,pointsData.guildBattleHistory.length);
    battlePlayback.final=`${outcome==='勝利'?'🏆 勝利！':outcome==='落敗'?'⚔️ 戰鬥落敗':'🤝 平手'}｜${sess.round} 回合`;
    log(`「${own.name}」派出 ${actor.name} 挑戰「${enemy.name}」的 ${target.name}，結果：${outcome}（${sess.round} 回合）。`);savePointsData();
  }
  function finishBossManual(sess){
    const stu=student(sess.actorId),g=guildOf(sess.actorId),b=pointsData.guildBoss;if(!stu||!g||!b)return;
    const actual=Math.min(num(b.currentHp),Math.floor(sess.damage||0));b.currentHp=Math.max(0,num(b.currentHp)-actual);b.damageByGuild[String(g.id)]=num(b.damageByGuild[String(g.id)])+actual;b.damageByStudent[String(sess.actorId)]=num(b.damageByStudent[String(sess.actorId)])+actual;
    b.records.push({studentId:sess.actorId,studentName:stu.name,guildId:g.id,guildName:g.name,damage:actual,date:nowKey()});const r=rpgOf(stu);r.bossEventIds.push(b.id);r.bossDamage+=actual;gainXp(stu,Math.max(5,Math.floor(actual/20)+5),'BOSS 討伐經驗');g.totalBossDamage=num(g.totalBossDamage)+actual;
    if(b.currentHp<=0&&b.status!=='defeated'){b.status='defeated';b.defeatedAt=nowKey();const parts=Object.entries(b.damageByGuild||{}).map(([id,d])=>({g:guilds().find(z=>String(z.id)===String(id)),d:num(d)})).filter(x=>x.g&&x.d>0);const total=parts.reduce((a,x)=>a+x.d,0);let paid=0;parts.forEach(x=>{const share=total?Math.floor(num(b.rewardFund)*x.d/total):0;x.g.guildFund=money(num(x.g.guildFund)+share);paid+=share;});if(parts[0]&&num(b.rewardFund)>paid)parts.sort((a,c)=>c.d-a.d)[0].g.guildFund=money(num(parts.sort((a,c)=>c.d-a.d)[0].g.guildFund)+num(b.rewardFund)-paid);(b.records||[]).forEach(q=>{const m=student(q.studentId);if(m){rpgOf(m).bossKills++;gainXp(m,10,'BOSS 擊敗獎勵');}});}
    battlePlayback.final=`本次造成 ${actual} 傷害｜勇者剩餘 HP ${sess.a.hp}/${sess.a.maxHp}｜BOSS 剩餘 HP ${b.currentHp}/${b.maxHp}${b.status==='defeated'?'｜全班討伐成功！':''}`;savePointsData();
  }
  function advanceManualBattle(choice){
    const x=battlePlayback,s=x?.session;if(!s||s.done)return;
    s.round++;s.lines.push(`── 第 ${s.round} 回合 ──`);
    if(s.kind==='boss'){
      const before=s.b.hp;manualResolve(s.a,s.b,choice,'勇者',s.lines);s.damage+=Math.max(0,before-s.b.hp);
      if(s.b.hp>0&&s.a.hp>0){const retaliation=Math.max(1,Math.round(Math.max(1,s.b.attack-s.a.defense*.58)*(0.9+Math.random()*.15)));const old=s.a.hp;s.a.hp=Math.max(0,s.a.hp-retaliation);s.lines.push(`🐉 ${s.b.name} 反擊，造成 ${retaliation} 傷害；勇者 HP ${old} → ${s.a.hp}/${s.a.maxHp}。`);}
    }else{
      manualResolve(s.a,s.b,choice,'我方',s.lines);
      if(s.b.hp>0&&s.a.hp>0){s.b.style=chooseAiStyle(s.b.hp,s.b.maxHp);manualResolve(s.b,s.a,'auto','對手',s.lines);}
    }
    s.lines.push(`回合結束：${s.a.name} ${s.a.hp}/${s.a.maxHp} HP｜${s.b.name} ${s.b.hp}/${s.b.maxHp} HP。`);
    battlePlayback.aHp=s.a.hp;battlePlayback.bHp=s.b.hp;
    judgeManualSession(s);if(!s.done)s.enemyIntent=s.kind==='boss'?'巨型攻擊準備中':'對手正在尋找破綻';
    renderWrapper();
  }
  function renderBattle() {
    const sid=activeActor(),g=guildOf(sid);
    const standings=guilds().slice().sort((a,b)=>num(b.warPoints)-num(a.warPoints));
    const result=lastBattleResult?lastBattleResult:'';
    return `${renderArena(g)}${renderBoss(g)}${result}${renderBattleHistory()}${renderBattlePlayback()}<section class="guild-panel"><div class="guild-panel-title">🏆 ${esc(pointsData.guildWarSeasonName||'公會賽季')}｜公會戰績</div><p class="guild-muted">每次競技勝利為所屬公會增加戰績；此榜不以公會人數或資金多寡決定勝負。</p>${standings.map((x,i)=>`<div class="v111-rank-row"><span>${i===0?'🥇':i===1?'🥈':i===2?'🥉':`#${i+1}`} ${esc(x.icon||'🛡️')} ${esc(x.name)}｜Lv.${x.guildLevel||1}</span><b>${num(x.warPoints)} 分｜${num(x.warWins)} 勝</b></div>`).join('')||'<div class="guild-empty">尚無公會。</div>'}</section>${teacher()?`<section class="guild-panel"><div class="guild-panel-title">⚙️ 導師｜賽季管理</div><label>賽季名稱<input id="v111-season-name" value="${esc(pointsData.guildWarSeasonName||'第一賽季')}"></label><div class="guild-action-strip"><button class="guild-btn primary" data-v111-action="save-season">儲存賽季名稱</button><button class="guild-btn danger" data-v111-action="reset-season">結束賽季並重置公會戰績</button></div></section>`:''}`;
  }
  function renderExtraShop() {
    const g=window.getCurrentContextGuild?.() || guilds()[0];
    if(!g) return '';
    const manager=canLead(g),items=g.customShopItems||[];
    const purchases=pointsData.guildPurchaseRequests||[];
    const relevant=purchases.filter(x=>String(x.guildId)===String(g.id));
    const itemCards=items.filter(x=>x.active!==false).map(it=>{
      const count=num(g.customPurchaseCount?.[it.key]);
      const out=it.stock===0;
      return `<article class="guild-shop-item"><div class="guild-shop-icon">${esc(it.icon||'🎁')}</div><div class="guild-shop-info"><strong>${esc(it.name)}</strong><p>${esc(it.desc||'公會自訂商品')}</p><span>價格：${num(it.cost)} 公會資金｜${it.stock<0?'不限庫存':`剩餘 ${it.stock}`} ${it.limit>0?`｜已購 ${count}/${it.limit}`:''}</span></div><button class="guild-btn primary" data-v111-action="buy-custom" data-item="${esc(it.key)}" data-gid="${esc(g.id)}" ${!manager||out||(it.limit>0&&count>=it.limit)||num(g.guildFund)<num(it.cost)?'disabled':''}>${out?'已售完':it.limit>0&&count>=it.limit?'已達購買上限':'購買'}</button>${teacher()&&!it.builtin?`<button class="guild-btn danger small" data-v111-action="delete-custom" data-item="${esc(it.key)}" data-gid="${esc(g.id)}">下架</button>`:''}</article>`;
    }).join('');
    const requestRows=relevant.map(req=>`<div class="v111-rank-row"><span>${esc(req.itemName)}｜${esc(req.guildName)}｜${esc(req.buyerName)} <small>${esc(req.date)}</small></span><b>${req.status==='pending'?'待核發':req.status==='done'?'已核發':'已退款'}</b>${teacher()&&req.status==='pending'?`<button class="guild-btn small success" data-v111-action="fulfill-request" data-request="${esc(req.id)}">核發</button><button class="guild-btn small danger" data-v111-action="refund-request" data-request="${esc(req.id)}">退款</button>`:''}</div>`).join('');
    const builder=teacher()?`<section class="guild-panel"><div class="guild-panel-title">🧰 導師｜新增自訂公會商品</div><div class="v111-custom-form"><label>商品名稱<input id="v111-item-name" maxlength="28" placeholder="例如：班級特別活動券"></label><label>圖示<input id="v111-item-icon" maxlength="6" value="🎁"></label><label>商品說明<input id="v111-item-desc" maxlength="100" placeholder="購買後可以獲得什麼？"></label><label>價格<input id="v111-item-cost" type="number" min="0" value="20"></label><label>庫存（-1 為不限）<input id="v111-item-stock" type="number" min="-1" value="-1"></label><label>每公會購買上限（0 為不限）<input id="v111-item-limit" type="number" min="0" value="0"></label><label>商品效果<select id="v111-item-effect"><option value="manual">導師人工核發</option><option value="xp">全體會員角色經驗</option><option value="teamStars">下次結算全員加星</option><option value="slot">永久增加會員名額</option><option value="banner">解鎖公會旗幟</option></select></label><label>效果數值<input id="v111-item-amount" type="number" min="1" value="10"></label></div><button class="guild-btn primary" data-v111-action="create-custom">➕ 建立商品並上架</button><p class="guild-hint">人工核發商品會在購買後扣款並建立待辦；導師可以核發或退款。自動效果會立即執行。</p></section>`:'';
    return `<section class="guild-panel"><div class="guild-panel-title">🎁 更多公會商品｜${esc(g.name)}</div><div class="guild-shop-summary"><span>公會資金</span><strong>💰 ${money(g.guildFund)}</strong></div><div class="guild-shop-grid">${itemCards||'<div class="guild-empty">目前沒有額外商品。</div>'}</div><p class="guild-hint">只有會長或導師可以使用公會資金購買；所有購買都會留下紀錄。</p></section>${builder}<section class="guild-panel"><div class="guild-panel-title">📦 特別商品核發紀錄</div>${requestRows||'<div class="guild-empty">目前沒有待核發或已處理的特別商品。</div>'}</section>`;
  }
  function renderExtraSettings() {
    if(!teacher()) return '';
    const c=pointsData.guildSettings;
    const defs=titleDefs();
    return `<section class="guild-panel"><div class="guild-panel-title">⚔️ 角色成長與戰鬥設定</div><div class="guild-setting-grid">
      <label>正式結算星星分潤倍率<input type="number" id="v111-class-rate" min="0" max="5" step="0.05" value="${num(c.classFundRate,0.5)}"><small>學生實際新增星星 × 此倍率，折算為公會資金。欠稅抵免部分不計算。</small></label>
      <label>結算分潤取整<select id="v111-class-round"><option value="floor" ${c.classFundRounding==='floor'?'selected':''}>無條件捨去</option><option value="ceil" ${c.classFundRounding==='ceil'?'selected':''}>無條件進位</option></select></label>
      <label>每顆正式結算星星提供角色 EXP<input type="number" id="v111-exp-rate" min="0" max="20" step="0.5" value="${num(c.expPerStar,2)}"></label>
      <label>每次升級獲得能力點<input type="number" id="v111-level-points" min="1" max="20" step="1" value="${num(c.pointsPerLevel,3)}"></label>
      <label>每人每日競技場次數<input type="number" id="v111-pvp-limit" min="1" max="20" step="1" value="${num(c.pvpDailyLimit,2)}"></label>
      <label>競技勝利公會戰績<input type="number" id="v111-win-points" min="1" max="100" step="1" value="${num(c.arenaWinPoints,3)}"></label>
      <label>競技勝利 EXP<input type="number" id="v111-win-xp" min="0" max="100" step="1" value="${num(c.arenaWinXp,12)}"></label>
      <label>競技落敗參與 EXP<input type="number" id="v111-loss-xp" min="0" max="100" step="1" value="${num(c.arenaLossXp,5)}"></label>
      <label>單場戰鬥回合上限<input type="number" id="v111-battle-rounds" min="1" max="100" step="1" value="${num(c.battleMaxRounds,20)}"><small>同時套用競技場與公會 BOSS。</small></label>
      <label>達到回合上限時的勝負判定<select id="v111-battle-tiebreak"><option value="hp" ${(c.battleTiebreak||'hp')==='hp'?'selected':''}>剩餘生命比例較高者獲勝</option><option value="damage" ${c.battleTiebreak==='damage'?'selected':''}>累積造成傷害較高者獲勝</option></select></label>
    </div><button class="guild-btn primary" data-v111-action="save-rpg-settings">💾 儲存角色與分潤設定</button><div class="guild-rule-note"><strong>結算規則：</strong>只計入正式結算後，學生個人星星餘額實際增加的正向星星；用於抵免公會欠稅的星星不產生角色 EXP，也不折算公會資金。手動加星、商品加星、捐獻及補繳均不重複計算。</div></section>
    <section class="guild-panel"><div class="guild-panel-title">🧙 六大職業管理</div><p class="guild-muted">學生自行選擇初始職業，導師負責轉職。六職業以第一版 Lv.20 面板為基準，Lv.1 至 Lv.20 線性成長；能力點額外加成照常保留。</p><div class="v111-rank-row"><span>⚔️ 戰士｜HP170 ATK29 DEF24</span><b>物理｜重擊破甲、殘血增傷</b></div><div class="v111-rank-row"><span>🔮 法師｜HP120 ATK44 DEF12</span><b>法術｜35%穿透、主動完全穿防</b></div><div class="v111-rank-row"><span>🛡️ 守護者｜HP205 ATK15 DEF32</span><b>物理｜10%減傷、傷害上限、防禦反擊</b></div><div class="v111-rank-row"><span>🗡️ 刺客｜HP125 ATK37 DEF17</span><b>物理｜暴擊、迴避、必定暴擊</b></div><div class="v111-rank-row"><span>✨ 牧師｜HP235 ATK20 DEF17</span><b>法術｜攻擊治療、緊急治療</b></div><div class="v111-rank-row"><span>🌑 墮落魔族｜HP180 ATK33 DEF16</span><b>法術｜三層印記引爆</b></div><p class="guild-hint">職業流派尚未在本版開放；目前先整合六職業核心技能與戰鬥規則。</p></section>
    <section class="guild-panel"><div class="guild-panel-title">🏅 公會冒險稱號圖鑑（${defs.length} 種）</div><div class="v111-title-grid">${defs.map(t=>`<div class="v111-title-chip">${esc(t.icon)} <b>${esc(t.name)}</b><small>${esc(t.desc||'特殊榮譽')}</small></div>`).join('')}</div><div class="v111-custom-form"><label>自訂稱號名稱<input id="v111-title-name" maxlength="20" placeholder="例如：班級守護者"></label><label>稱號圖示<input id="v111-title-icon" maxlength="5" value="🌠"></label><label>取得方式<select id="v111-title-type"><option value="manual">導師手動頒發</option><option value="level">角色等級達標</option><option value="wins">競技勝場達標</option><option value="bossDamage">BOSS 累積傷害達標</option></select></label><label>達標數值<input id="v111-title-target" type="number" min="1" value="5"></label></div><button class="guild-btn primary" data-v111-action="create-title">新增自訂稱號</button><p class="guild-hint">可由導師新增專屬稱號；手動頒發類型可於下方學生角色頁授予。</p></section>`;
  }
  function saveRpgSettings() {
    const c=pointsData.guildSettings;
    c.classFundRate=Math.max(0,Math.min(5,num($('v111-class-rate')?.value,0.5)));
    c.classFundRounding=$('v111-class-round')?.value==='ceil'?'ceil':'floor';
    c.expPerStar=Math.max(0,Math.min(20,num($('v111-exp-rate')?.value,2)));
    c.pointsPerLevel=Math.max(1,Math.min(20,Math.floor(num($('v111-level-points')?.value,3))));
    c.pvpDailyLimit=Math.max(1,Math.min(20,Math.floor(num($('v111-pvp-limit')?.value,2))));
    c.arenaWinPoints=Math.max(1,Math.min(100,Math.floor(num($('v111-win-points')?.value,3))));
    c.arenaWinXp=Math.max(0,Math.min(100,num($('v111-win-xp')?.value,12)));
    c.arenaLossXp=Math.max(0,Math.min(100,num($('v111-loss-xp')?.value,5)));
    c.battleMaxRounds=Math.max(1,Math.min(100,Math.floor(num($('v111-battle-rounds')?.value,20))));
    c.battleTiebreak=$('v111-battle-tiebreak')?.value==='damage'?'damage':'hp';
    log('導師更新角色成長、課堂結算分潤、戰鬥回合上限與平手判定設定。'); save(); alert('角色與公會分潤設定已儲存。');
  }
  function createCustomItem() {
    if(!teacher()) return;
    const g=window.getCurrentContextGuild?.() || guilds()[0];
    if(!g){alert('請先建立公會。');return;}
    const name=String($('v111-item-name')?.value||'').trim(); if(!name){alert('請輸入商品名稱。');return;}
    const it={key:`v111_item_${Date.now()}`,name,icon:String($('v111-item-icon')?.value||'🎁').trim(),desc:String($('v111-item-desc')?.value||'').trim(),cost:Math.max(0,Math.floor(num($('v111-item-cost')?.value))),stock:Math.floor(num($('v111-item-stock')?.value,-1)),limit:Math.max(0,Math.floor(num($('v111-item-limit')?.value))),effect:$('v111-item-effect')?.value||'manual',amount:Math.max(1,Math.floor(num($('v111-item-amount')?.value,1))),active:true,builtin:false};
    g.customShopItems.push(it); log(`導師為「${g.name}」上架自訂商品「${name}」。`); save(); alert(`「${name}」已上架。`);
  }
  function buyCustomItem(gid,key) {
    const g=guilds().find(x=>String(x.id)===String(gid)); const it=g?.customShopItems?.find(x=>x.key===key); if(!g||!it)return;
    if(!canLead(g)||(!teacher()&&!auth('公會商店購買'))) {alert('只有會長或導師能購買公會商品。');return;}
    const count=num(g.customPurchaseCount?.[key]);
    if(num(g.guildFund)<num(it.cost)){alert('公會資金不足。');return;}
    if(it.stock===0||(it.limit>0&&count>=it.limit)){alert('此商品已售完或達到購買上限。');return;}
    if(!confirm(`確定以 ${it.cost} 公會資金購買「${it.name}」嗎？`))return;
    g.guildFund=money(num(g.guildFund)-num(it.cost)); g.customPurchaseCount[key]=count+1; if(it.stock>0)it.stock--;
    if(it.effect==='xp') memberList(g).forEach(s=>gainXp(s,it.amount,'公會訓練商品'));
    else if(it.effect==='teamStars') g.buffs.nextSettlementBonusStars=num(g.buffs.nextSettlementBonusStars)+it.amount;
    else if(it.effect==='slot') g.extraMemberSlots=Math.max(0,num(g.extraMemberSlots))+it.amount;
    else if(it.effect==='banner') g.buffs.banner=true;
    else if(it.effect==='manual') {
      pointsData.guildPurchaseRequests.unshift({id:`gpr_${Date.now()}`,guildId:g.id,guildName:g.name,itemKey:key,itemName:it.name,buyerId:activeActor(),buyerName:student(activeActor())?.name||'導師',date:nowKey(),cost:num(it.cost),status:'pending'});
    }
    log(`「${g.name}」購買自訂商品「${it.name}」，花費 ${it.cost} 公會資金。`); save();
  }
  function deleteCustomItem(gid,key) {
    if(!teacher())return; const g=guilds().find(x=>String(x.id)===String(gid)); if(!g)return;
    const it=g.customShopItems.find(x=>x.key===key); if(!it||it.builtin)return;
    if(!confirm(`確定下架「${it.name}」？歷史交易紀錄會保留。`))return;
    g.customShopItems=g.customShopItems.filter(x=>x.key!==key); log(`導師下架「${g.name}」商品「${it.name}」。`); save();
  }
  function handleRequest(id,refund) {
    if(!teacher())return; const req=pointsData.guildPurchaseRequests.find(x=>String(x.id)===String(id)); if(!req||req.status!=='pending')return;
    const g=guilds().find(x=>String(x.id)===String(req.guildId));
    if(refund&&g){g.guildFund=money(num(g.guildFund)+num(req.cost));const it=g.customShopItems?.find(x=>x.key===req.itemKey);if(it&&it.stock>=0)it.stock++;if(g.customPurchaseCount&&g.customPurchaseCount[req.itemKey]>0)g.customPurchaseCount[req.itemKey]--; }
    req.status=refund?'refunded':'done'; req.processedAt=nowKey(); log(`導師${refund?'退款':'核發'}特別商品「${req.itemName}」（${req.guildName}）。`); save();
  }
  function createTitle() {
    if(!teacher())return; const name=String($('v111-title-name')?.value||'').trim(); if(!name){alert('請輸入稱號名稱。');return;}
    const type=$('v111-title-type')?.value||'manual'; const def={id:`v111_custom_title_${Date.now()}`,name,icon:String($('v111-title-icon')?.value||'🌠'),desc:type==='manual'?'由導師特殊頒發':`條件：${type} 達 ${num($('v111-title-target')?.value,1)}`,type,target:Math.max(1,num($('v111-title-target')?.value,1))};
    pointsData.guildRpgTitleDefinitions.push(def); log(`導師新增公會稱號「${name}」。`); save();
  }
  function grantManualTitle() {
    if(!teacher())return; const sid=$('v111-title-student')?.value,tid=$('v111-title-grant')?.value; const stu=student(sid); const def=titleDefs().find(x=>x.id===tid); if(!stu||!def||def.type!=='manual')return;
    const r=rpgOf(stu); if(!r.unlockedTitles.includes(tid))r.unlockedTitles.push(tid); log(`導師授予 ${stu.name}「${def.name}」稱號。`); save();
  }
  function renderTeacherTitleGrant() {
    if(!teacher())return '';
    const manual=titleDefs().filter(t=>t.type==='manual'); if(!manual.length)return '';
    return `<section class="guild-panel"><div class="guild-panel-title">🎖️ 導師｜手動頒發特殊稱號</div><div class="v111-duel-selects"><label>學生<select id="v111-title-student">${students().map(s=>`<option value="${esc(s.id)}">${esc(s.num)}號 ${esc(s.name)}</option>`).join('')}</select></label><label>稱號<select id="v111-title-grant">${manual.map(t=>`<option value="${esc(t.id)}">${esc(t.icon)} ${esc(t.name)}</option>`).join('')}</select></label></div><button class="guild-btn primary" data-v111-action="grant-title">授予稱號</button></section>`;
  }
  function resetSeason() {
    if(!teacher())return; if(!confirm('確定結束目前賽季並將所有公會戰績歸零？歷史戰鬥紀錄會保留。'))return;
    pointsData.guildWarSeasonName=String($('v111-season-name')?.value||'新賽季').trim()||'新賽季';
    guilds().forEach(g=>{g.warPoints=0;g.warWins=0;g.warLosses=0;}); log(`公會賽季重置，新賽季「${pointsData.guildWarSeasonName}」開始。`); save();
  }
  function renderCustomShopAndSettings() {
    const root=$('guild-app'), content=root?.querySelector('.guild-content'); if(!content)return;
    const active=root.querySelector('.guild-tab.active')?.dataset.tab;
    if(active==='shop') content.insertAdjacentHTML('beforeend',renderExtraShop());
    if(active==='settings') content.insertAdjacentHTML('beforeend',renderExtraSettings());
    if(active==='overview') {
      const first=guilds()[0]; if(first) content.insertAdjacentHTML('beforeend',`<section class="guild-panel"><div class="guild-panel-title">⭐ 課堂結算分潤與貢獻</div><p class="guild-muted">正式結算中每位會員實際新增的正向星星，依導師設定倍率轉成公會資金。公會資金不會從個人星星扣除。角色經驗也依相同的有效星星成長。</p><div class="v111-rank-row"><span>結算折算倍率</span><b>×${num(pointsData.guildSettings.classFundRate,0.5)}（${pointsData.guildSettings.classFundRounding==='ceil'?'進位':'捨去'}）</b></div><div class="v111-rank-row"><span>角色經驗倍率</span><b>${num(pointsData.guildSettings.expPerStar,2)} EXP / ⭐</b></div>${guilds().map(g=>`<div class="v111-rank-row"><span>${esc(g.icon)} ${esc(g.name)}｜Lv.${g.guildLevel||1}</span><b>💰 ${money(g.guildFund)}｜貢獻 ${money(g.classFundTotal)} ⭐</b></div>`).join('')}</section>`);
    }
  }
  function renderExtensionPanel() {
    const content=$('guild-app')?.querySelector('.guild-content'); if(!content)return;
    if(extensionTab==='character') content.innerHTML=renderCharacter()+renderTeacherTitleGrant();
    else if(extensionTab==='battle') content.innerHTML=renderBattle();
  }
  function decorateRender() {
    const root=$('guild-app'); if(!root)return;
    const nav=root.querySelector('.guild-tabs'); if(nav) {
      nav.querySelector('[data-tab="battle"]')?.remove();
      nav.insertAdjacentHTML('beforeend',`<button class="guild-tab ${extensionTab==='character'?'active':''}" data-v111-tab="character">🧙 角色養成</button><button class="guild-tab ${extensionTab==='battle'?'active':''}" data-v111-tab="battle">⚔️ 戰鬥冒險</button>`);
      if(extensionTab){nav.querySelectorAll('.guild-tab').forEach(b=>b.classList.toggle('active',b.dataset.v111Tab===extensionTab));}
    }
    if(extensionTab) renderExtensionPanel(); else renderCustomShopAndSettings();
  }
  function renderWrapper() {
    ensureData();
    if(baseRender) baseRender();
    decorateRender();
  }
  function onClick(event) {
    const legacyTab=event.target.closest('[data-action="tab"]');
    if(legacyTab){extensionTab='';setTimeout(()=>renderWrapper(),0);return;}
    const tab=event.target.closest('[data-v111-tab]');
    if(tab){extensionTab=tab.dataset.v111Tab; renderWrapper(); return;}
    const action=event.target.closest('[data-v111-action]'); if(!action)return;
    const a=action.dataset.v111Action;
    if(a==='allocate') allocateStat(action.dataset.stat);
    else if(a==='assign-class') assignClass();
    else if(a==='student-choose-class') studentChooseClass(action.dataset.class);
    else if(a==='refund-stat') refundStatPoints();
    else if(a==='manual-turn') advanceManualBattle(action.dataset.skill||'normal');
    else if(a==='arena-fight') arenaFight();
    else if(a==='create-boss') createBoss();
    else if(a==='boss-raid') raidBoss();
    else if(a==='battle-next'){if(battlePlayback){battlePlayback.step=Math.min(battlePlayback.lines.length,battlePlayback.step+1);renderWrapper();}}
    else if(a==='battle-close'){if(battlePlayback?.session&&!battlePlayback.session.done&&!confirm('戰鬥尚未結束，離開將視為放棄本場且不會取得勝敗獎勵。確定離開？'))return;battlePlayback=null;renderWrapper();}
    else if(a==='save-rpg-settings') saveRpgSettings();
    else if(a==='create-custom') createCustomItem();
    else if(a==='buy-custom') buyCustomItem(action.dataset.gid,action.dataset.item);
    else if(a==='delete-custom') deleteCustomItem(action.dataset.gid,action.dataset.item);
    else if(a==='fulfill-request') handleRequest(action.dataset.request,false);
    else if(a==='refund-request') handleRequest(action.dataset.request,true);
    else if(a==='create-title') createTitle();
    else if(a==='grant-title') grantManualTitle();
    else if(a==='save-season') { if(teacher()){pointsData.guildWarSeasonName=String($('v111-season-name')?.value||'新賽季').trim()||'新賽季';save();} }
    else if(a==='reset-season') resetSeason();
  }
  function onChange(event) {
    const t=event.target;
    if(t.id==='v111-class-student') { const stu=student(t.value); const choice=$('v111-class-choice'); if(stu&&choice) choice.value=rpgOf(stu).classKey||''; return; }
    if(t.id==='guild-actor-select') { lastBattleResult=''; setTimeout(()=>renderWrapper(),0); return; }
    if(t.id==='guild-context-select'){setTimeout(()=>renderWrapper(),0);return;}
    if(t.id==='v111-title-select') {const stu=student(activeActor());if(stu){rpgOf(stu).equippedTitle=t.value||'';save();}}
    if(t.id==='v111-enemy-student' && extensionTab==='battle') {
      const selected = student(t.value), targetGuild = selected ? guildOf(selected.id) : null;
      const preview = document.querySelector('.v111-duel-preview>div:last-child span');
      if(preview) {
        const st = selected ? statsOf(selected) : null;
        preview.textContent = selected && targetGuild ? `${targetGuild.name}｜${selected.name}｜Lv.${st.level} ${classLabel(st.classKey)} ❤️${st.hp} ⚔️${st.attack} 🛡️${st.defense}` : '請選擇對手';
      }
    }
  }
  function enhanceTitleBadge() {
    if(typeof getTitleBadgeHtml!=='function'||window.__v111RpgBadgeWrapped)return;
    const original=getTitleBadgeHtml;
    getTitleBadgeHtml=function(stu,...args){
      const base=original.call(this,stu,...args)||''; if(!stu)return base;
      const t=titleNameFor(stu); return t?`${base}<span class="guild-president-title-badge v111-rpg-title-badge" title="公會冒險稱號">${esc(t.icon)} ${esc(t.name)}</span>`:base;
    };
    window.__v111RpgBadgeWrapped=true;
  }
  function install() {
    ensureData();
    baseRender=window.renderGuildSystem;
    if(typeof baseRender==='function') window.renderGuildSystem=renderWrapper;
    const root=$('guild-app');
    if(root&&!root.dataset.v111Bound){root.addEventListener('click',onClick);root.addEventListener('change',onChange);root.dataset.v111Bound='1';}
    wrapSettlement(); enhanceTitleBadge();
    if(typeof window.renderGuildSystem==='function') window.renderGuildSystem();
  }
  // Small public API for diagnostics / future integration.
  window.GuildRPGV111={
    render:renderWrapper, ensure:ensureData, version:'11.5',
    openTab:(tab='')=>{extensionTab=['character','battle'].includes(tab)?tab:'';renderWrapper();},
    resetClassContext:()=>{extensionTab='';lastBattleResult='';},
    diagnostics:()=>({students:students().length,guilds:guilds().length,battles:(pointsData.guildBattleHistory||[]).length,logs:(pointsData.guildLogs||[]).length,classes:Object.keys(RPG_CLASSES).length})
  };
  install();
  // Settlement may have become available after this extension is evaluated in older browser engines.
  if(!settlementWrapped) setTimeout(wrapSettlement,0);
})();
