
    function safeJsonParse(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            return parsed !== null ? parsed : fallback;
        } catch (e) {
            console.warn('Reset corrupted storage key:', key);
            return fallback;
        }
    }

    let timeOffset = parseInt(localStorage.getItem('time_offset'), 10) || 0;
    if (isNaN(timeOffset)) timeOffset = 0;

    const WEEKDAY_NAMES = { 1: '禮拜一', 2: '禮拜二', 3: '禮拜三', 4: '禮拜四', 5: '禮拜五' };
    function getAutoDetectWeekday() {
        const now = new Date(Date.now() + timeOffset);
        const d = now.getDay();
        return (d >= 1 && d <= 5) ? d : 1;
    }

    let weeklyTasks = safeJsonParse('teacher_weekly_tasks', null);
    if (!weeklyTasks || typeof weeklyTasks !== 'object' || Array.isArray(weeklyTasks)) {
        const legacyTasks = safeJsonParse('teacher_tasks', []);
        weeklyTasks = { 1: [], 2: [], 3: [], 4: [], 5: [] };
        if (Array.isArray(legacyTasks) && legacyTasks.length > 0) {
            const initDay = getAutoDetectWeekday();
            weeklyTasks[initDay] = legacyTasks;
        }
        try { localStorage.setItem('teacher_weekly_tasks', JSON.stringify(weeklyTasks)); } catch (e) {}
    }
    for (let d = 1; d <= 5; d++) {
        if (!Array.isArray(weeklyTasks[d])) weeklyTasks[d] = [];
    }

    let autoTodayWeekday = getAutoDetectWeekday();
    let selectedTaskWeekday = autoTodayWeekday;
    let isManualTaskDayView = false;
    let tasks = weeklyTasks[selectedTaskWeekday];

    function saveWeeklyTasks() {
        try { localStorage.setItem('teacher_weekly_tasks', JSON.stringify(weeklyTasks)); } catch (e) {}
        tasks = weeklyTasks[selectedTaskWeekday];
    }

    function updateWeekTabsUI() {
        autoTodayWeekday = getAutoDetectWeekday();
        document.querySelectorAll('.week-tab-btn').forEach(btn => {
            const d = parseInt(btn.getAttribute('data-day'), 10);
            btn.classList.toggle('active', d === selectedTaskWeekday);
            btn.classList.toggle('is-today', d === autoTodayWeekday);
        });
        const backBtn = document.getElementById('btn-back-today');
        if (backBtn) {
            backBtn.style.display = (selectedTaskWeekday !== autoTodayWeekday) ? 'inline-block' : 'none';
        }
    }

    function selectTaskDay(dayNum) {
        selectedTaskWeekday = dayNum;
        isManualTaskDayView = (dayNum !== getAutoDetectWeekday());
        tasks = weeklyTasks[selectedTaskWeekday];
        updateWeekTabsUI();
        renderTasks(lastMinute);
    }

    function jumpToTodayTaskDay() {
        selectedTaskWeekday = getAutoDetectWeekday();
        isManualTaskDayView = false;
        tasks = weeklyTasks[selectedTaskWeekday];
        updateWeekTabsUI();
        renderTasks(lastMinute);
    }

    let scheduledNotes = safeJsonParse('scheduled_notes', []);
    if (!Array.isArray(scheduledNotes)) scheduledNotes = [];

    let ballList = safeJsonParse('ball_list', []);
    if (!Array.isArray(ballList)) ballList = [];
    if (ballList.length > 500) ballList = ballList.slice(0, 500);

    let litBalls = safeJsonParse('lit_balls', []);
    if (!Array.isArray(litBalls)) litBalls = [];

    let winnerBalls = []; 
    let themeData = safeJsonParse('theme_data', { p: '#2c3e50', a: '#e67e22' });
    let wbFontSize = parseInt(localStorage.getItem('wb_font_size'), 10) || 32;
    let wbColumns = parseInt(localStorage.getItem('wb_columns'), 10) || 1;
    let isWbVertical = Boolean(safeJsonParse('wb_vertical', false));
    let isMemoCollapsed = Boolean(safeJsonParse('memo_collapsed', false));
    let lastMinute = "";
    let lastDateKey = "";
    let currentMainMode = 'whiteboard';

    // ⭐ 課堂加分與星星系統狀態變數
    const TITLE_RARITY_PRESETS = {
        common:    { label: '普通', color: '#10b981', badgeBg: '#10b981', cls: 'rarity-common' },
        rare:      { label: '稀有', color: '#2563eb', badgeBg: '#2563eb', cls: 'rarity-rare' },
        epic:      { label: '史詩', color: '#7c3aed', badgeBg: '#7c3aed', cls: 'rarity-epic' },
        legendary: { label: '傳說', color: '#f59e0b', badgeBg: 'linear-gradient(135deg,#f59e0b,#ef4444)', cls: 'rarity-legendary' },
        mythic:    { label: '神話', color: '#dc2626', badgeBg: 'linear-gradient(135deg,#dc2626,#7f1d1d)', cls: 'rarity-mythic' },
        custom:    { label: '自訂', color: '#6366f1', badgeBg: '#6366f1', cls: '' }
    };

    const DEFAULT_TITLE_DEFINITIONS = [
        { id: 'title_star_1', name: '摘星達人 #1', icon: '⭐', rarity: 'common', color: '#10b981', condType: 'stars_reach', targetVal: 20, desc: '持有星星數量達到 20 顆' },
        { id: 'title_star_2', name: '摘星達人 #2', icon: '🌟', rarity: 'rare', color: '#2563eb', condType: 'stars_reach', targetVal: 40, desc: '持有星星數量達到 40 顆' },
        { id: 'title_star_3', name: '摘星達人 #3', icon: '💫', rarity: 'epic', color: '#7c3aed', condType: 'stars_reach', targetVal: 60, desc: '持有星星數量達到 60 顆' },
        { id: 'title_mvp_1', name: '常勝軍 #1', icon: '🏅', rarity: 'rare', color: '#2563eb', condType: 'mvp_streak', targetVal: 2, desc: '連續 2 次結算獲得本節 MVP' },
        { id: 'title_mvp_2', name: '三冠王 #2', icon: '👑', rarity: 'legendary', color: '#f59e0b', condType: 'mvp_streak', targetVal: 3, desc: '連續 3 次結算獲得本節 MVP' },
        { id: 'title_shop_1', name: '小小買家 #1', icon: '🛒', rarity: 'common', color: '#10b981', condType: 'redeem_count', targetVal: 2, desc: '累計成功兌換獎品達 2 次' },
        { id: 'title_shop_2', name: '購物王 #2', icon: '🛍️', rarity: 'epic', color: '#7c3aed', condType: 'redeem_count', targetVal: 5, desc: '累計成功兌換獎品達 5 次' },
        { id: 'title_slacker_1', name: '划水新手 #1', icon: '🦥', rarity: 'common', color: '#64748b', condType: 'no_change_streak', targetVal: 3, desc: '連續 3 次結算後，星星數量均未改變' },
        { id: 'title_slacker_2', name: '摸魚大師 #2', icon: '💤', rarity: 'rare', color: '#475569', condType: 'no_change_streak', targetVal: 5, desc: '連續 5 次結算後，星星數量均未改變' },
        { id: 'title_meteor_1', name: '流星', icon: '🌠', rarity: 'rare', color: '#2563eb', condType: 'stars_below', targetVal: 10, desc: '持有星星數量達到 -10 顆（或更低）' },
        { id: 'title_meteor_2', name: '墜星者', icon: '☄️', rarity: 'epic', color: '#7c3aed', condType: 'stars_below', targetVal: 20, desc: '持有星星數量達到 -20 顆（或更低）' },
        { id: 'title_meteor_3', name: '星之殞滅', icon: '💥', rarity: 'legendary', color: '#f59e0b', condType: 'stars_below', targetVal: 40, desc: '持有星星數量達到 -40 顆（或更低）' },
        { id: 'title_meteor_4', name: '群星不待', icon: '🌑', rarity: 'mythic', color: '#dc2626', condType: 'stars_below', targetVal: 100, desc: '持有星星數量達到 -100 顆（或更低）' }
    ];

    const DEFAULT_DEPOSIT_PLANS = [
        { id: 'dp_1', name: '短期體驗定存', days: 3, rate: 10 },
        { id: 'dp_2', name: '一週穩健定存', days: 5, rate: 20 }
    ];

    const DEFAULT_LOTTERY_PRESETS = [
        {
            id: 'lpreset_regular',
            presetName: '🎟️ 平日小確幸樂透',
            title: '本週班級幸運樂透',
            ticketPrice: 2,
            totalTickets: 16,
            prizes: [
                { id: 'lp_reg_1', label: '頭獎 (+5⭐)', reward: 5, count: 1 },
                { id: 'lp_reg_2', label: '普獎 (+3⭐)', reward: 3, count: 4 }
            ]
        },
        {
            id: 'lpreset_exam_super',
            presetName: '🔥 考前加碼超級樂透',
            title: '考前衝刺加碼超級樂透',
            ticketPrice: 4,
            totalTickets: 16,
            prizes: [
                { id: 'lp_sup_1', label: '特等超級大獎 (+12⭐)', reward: 12, count: 1 },
                { id: 'lp_sup_2', label: '頭獎翻倍 (+8⭐)', reward: 8, count: 3 },
                { id: 'lp_sup_3', label: '幸運回本獎 (+4⭐)', reward: 4, count: 5 }
            ]
        },
        {
            id: 'lpreset_festival',
            presetName: '🎉 期末人人有獎狂歡樂透',
            title: '期末歡樂大放送樂透',
            ticketPrice: 3,
            totalTickets: 16,
            prizes: [
                { id: 'lp_fes_1', label: '金星大獎 (+10⭐)', reward: 10, count: 2 },
                { id: 'lp_fes_2', label: '銀星好禮 (+5⭐)', reward: 5, count: 6 },
                { id: 'lp_fes_3', label: '參加安慰獎 (+2⭐)', reward: 2, count: 8 }
            ]
        }
    ];

    function createDefaultLotteryState() {
        return {
            title: '本週班級幸運樂透',
            ticketPrice: 2,
            totalTickets: 16,
            prizes: [
                { id: 'lp_1', label: '頭獎 (+5⭐)', reward: 5, count: 1 },
                { id: 'lp_2', label: '普獎 (+3⭐)', reward: 3, count: 4 }
            ],
            presets: JSON.parse(JSON.stringify(DEFAULT_LOTTERY_PRESETS)),
            tickets: [],
            isDrawn: false
        };
    }

    let pointsData = safeJsonParse('classroom_points_data', null);
    if (!pointsData || typeof pointsData !== 'object') {
        pointsData = {
            students: [],
            seatCols: 6,
            seatRows: 5,
            seatAssignments: {},
            teacherBottomView: false,
            adminPassword: '1234',
            rewards: [],
            vouchers: [],
            depositPlans: JSON.parse(JSON.stringify(DEFAULT_DEPOSIT_PLANS)),
            deposits: [],
            funds: [],
            lottery: createDefaultLotteryState(),
            titles: JSON.parse(JSON.stringify(DEFAULT_TITLE_DEFINITIONS))
        };
    }
    if (!Array.isArray(pointsData.students)) pointsData.students = [];
    if (!Array.isArray(pointsData.scoreHistory)) pointsData.scoreHistory = [];
    if (!pointsData.seatAssignments || typeof pointsData.seatAssignments !== 'object') pointsData.seatAssignments = {};
    if (!pointsData.adminPassword) pointsData.adminPassword = '1234';
    if (!Array.isArray(pointsData.rewards)) pointsData.rewards = [];
    if (!Array.isArray(pointsData.vouchers)) pointsData.vouchers = [];
    if (!Array.isArray(pointsData.depositPlans)) pointsData.depositPlans = JSON.parse(JSON.stringify(DEFAULT_DEPOSIT_PLANS));
    if (!Array.isArray(pointsData.deposits)) pointsData.deposits = [];
    if (!Array.isArray(pointsData.funds)) pointsData.funds = [];
    if (!pointsData.lottery || typeof pointsData.lottery !== 'object') pointsData.lottery = createDefaultLotteryState();
	if (!Array.isArray(pointsData.titles)) {
		pointsData.titles = JSON.parse(JSON.stringify(DEFAULT_TITLE_DEFINITIONS));
	}

    pointsData.rewards.forEach(r => {
        if (typeof r.isLimited !== 'boolean') r.isLimited = false;
        if (typeof r.maxStock !== 'number') r.maxStock = 5;
        if (typeof r.currentStock !== 'number') r.currentStock = r.maxStock;
        if (!Array.isArray(r.buyers)) r.buyers = [];
    });

    function ensureStudentExtendedFields(stu) {
        if (!Array.isArray(stu.titles)) stu.titles = [];
        if (typeof stu.equippedTitle !== 'string') stu.equippedTitle = '';
        if (typeof stu.mvpStreak !== 'number') stu.mvpStreak = 0;
        if (typeof stu.noChangeStreak !== 'number') stu.noChangeStreak = 0;
        if (typeof stu.redeemCount !== 'number') stu.redeemCount = 0;
        return stu;
    }
    pointsData.students.forEach(ensureStudentExtendedFields);

    let currentPointsStep = 1;
    let quickScorePiPWindow = null;
    let quickScoreFilter = 'all';
    let quickScoreSort = 'num';
    let currentPointsView = 'grid';
    let isStarAdminUnlocked = false;
    let selectedSeatKey = null;
    let selectedUnassignedId = null;

    // 倒數計時功能變數
    let customTimerInterval = null;
    let ctEndAt = null;
    let ctTotalSeconds = 60;
    let ctRemainingSeconds = 60;
    let isCtRunning = false;

    // 跑馬燈功能變數
    let mqState = Object.assign({
        text: "歡迎來到智慧教室！\n請保持安靜，準備上課。\n記得檢查今日作業是否完成！",
        color: "#fde047",
        bgColor: "#0f172a",
        speed: 120,
        fontSize: 80
    }, safeJsonParse('marquee_state', {}));

    let mqPosX = null;
    let mqLastFrameTime = null;
    let isMqPlaying = true;
    let isMqFullscreen = false;
    let mqRafId = null;

    // 📆 倒數日功能變數
    let targetDaysList = safeJsonParse('target_days_list', []);
    if (!Array.isArray(targetDaysList)) targetDaysList = [];
    let selectedTdColor = '#e67e22';

    let globalCurrentTimeSec = 0; 
    let globalCurrentMs = 0;

    let studentMemos = safeJsonParse('student_memos', {});
    if (typeof studentMemos !== 'object' || Array.isArray(studentMemos)) studentMemos = {};
    let activeMemoInputNumber = null; 

    let systemAudioCtx = null;
    let noiseAnalyser = null;
    let noiseStream = null;
    let currentVolume = 0;
    let smoothedNoiseVolume = 0;
    let noiseIsOverThreshold = false;
    let statusString = "環境舒適 👍";
    let isNoiseLoopRunning = false; 

    let rollTimer = null;
    let isRolling = false;
    
    let noiseParticles = [];
    const totalParticles = 60;
    const cycles = 8;

    for (let i = 0; i < totalParticles; i++) {
        const angleRatio = (i / totalParticles) * Math.PI * 2;
        const smoothSize = 3.5 + Math.sin(angleRatio * cycles) * 1.5;
        noiseParticles.push({
            angle: angleRatio,
            distance: 100,
            size: smoothSize
        });
    }

    const lunchInputIds = [
        'l-carry-1', 'l-carry-2', 'l-carry-3', 'l-carry-4', 'l-carry-5', 'l-carry-6',
        'l-serve-1', 'l-serve-2', 'l-serve-3', 'l-serve-4', 'l-serve-5',
        'l-clean-1', 'l-clean-2', 'l-clean-3', 'l-clean-4'
    ];

    function toggleThemePopover(e) {
        if (e) e.stopPropagation();
        const pop = document.getElementById('theme-popover');
        if (pop) pop.classList.toggle('show');
    }
    document.addEventListener('click', () => {
        const pop = document.getElementById('theme-popover');
        if (pop) pop.classList.remove('show');
    });

    function renderTimerRedLights() {
        const container = document.getElementById('ct-red-lights-display');
        if (!container) return;

        const sortedLit = [...litBalls]
            .map(Number)
            .filter(n => !isNaN(n))
            .sort((a, b) => a - b);

        container.innerHTML = '';
        if (sortedLit.length === 0) {
            container.innerHTML = `<span class="cd-red-empty">目前全班皆無紅燈 🌟</span>`;
        } else {
            const frag = document.createDocumentFragment();
            sortedLit.forEach(num => {
                const badge = document.createElement('span');
                badge.className = 'cd-red-badge';
                badge.textContent = num;
                frag.appendChild(badge);
            });
            container.appendChild(frag);
        }
    }

    function initAudioContext() {
        try {
            if (!systemAudioCtx) systemAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (systemAudioCtx.state === 'suspended') systemAudioCtx.resume();
        } catch (e) {}
    }

    function playWinnerTone() {
        try {
            initAudioContext();
            if (!systemAudioCtx) return;
            const now = systemAudioCtx.currentTime;
            const playNote = (f, s, d) => {
                const o = systemAudioCtx.createOscillator(); const g = systemAudioCtx.createGain();
                o.type = 'triangle'; o.frequency.setValueAtTime(f, s);
                g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.2, s + 0.02); g.gain.exponentialRampToValueAtTime(0.01, s + d);
                o.connect(g); g.connect(systemAudioCtx.destination); o.start(s); o.stop(s + d);
            };
            playNote(880, now, 0.4); playNote(698.46, now + 0.15, 0.5);
        } catch (e) {}
    }

    function playPointTone(isPositive) {
        try {
            initAudioContext();
            if (!systemAudioCtx) return;
            const now = systemAudioCtx.currentTime;
            const o = systemAudioCtx.createOscillator();
            const g = systemAudioCtx.createGain();
            o.type = 'sine';
            if (isPositive) {
                o.frequency.setValueAtTime(587.33, now);
                o.frequency.setValueAtTime(880, now + 0.07);
            } else {
                o.frequency.setValueAtTime(349.23, now);
                o.frequency.setValueAtTime(261.63, now + 0.08);
            }
            g.gain.setValueAtTime(0.15, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            o.connect(g);
            g.connect(systemAudioCtx.destination);
            o.start(now);
            o.stop(now + 0.23);
        } catch (e) {}
    }

    function playRollTickTone() {
        try {
            initAudioContext();
            if (!systemAudioCtx) return;
            const now = systemAudioCtx.currentTime;
            const o = systemAudioCtx.createOscillator(); const g = systemAudioCtx.createGain();
            o.type = 'sine'; o.frequency.setValueAtTime(260 + Math.random() * 180, now);
            g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
            o.connect(g); g.connect(systemAudioCtx.destination); o.start(now); o.stop(now + 0.04);
        } catch (e) {}
    }

    /* =========================================================================
       ⭐ 課堂加分與星星獎勵系統核心邏輯
       ========================================================================= */
    function savePointsData() {
        const status = document.getElementById('global-save-status');
        try {
            localStorage.setItem('classroom_points_data', JSON.stringify(pointsData));
            if (status) {
                const now = new Date();
                status.textContent = `已儲存 ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
                status.style.color = '#15803d';
                status.title = '班級加分資料已寫入目前瀏覽器的本機儲存空間';
            }
        } catch (e) {
            if (status) {
                status.textContent = '儲存失敗';
                status.style.color = '#dc2626';
                status.title = '瀏覽器可能已達儲存上限或限制本機資料存取，請立即匯出備份';
            }
            console.error('班級加分資料儲存失敗：', e);
        }
        renderQuickScorePiP();
    }

    function recordScoreAction(label, entries) {
        const cleanEntries = (entries || []).filter(x => x && x.studentId && Number.isFinite(Number(x.before)) && Number.isFinite(Number(x.after)));
        if (!cleanEntries.length) return;
        if (!Array.isArray(pointsData.scoreHistory)) pointsData.scoreHistory = [];
        pointsData.scoreHistory.push({
            id: `score_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
            time: new Date().toLocaleTimeString('zh-TW', {hour: '2-digit', minute: '2-digit', second: '2-digit'}),
            label: String(label || '課堂加扣分'),
            entries: cleanEntries
        });
        if (pointsData.scoreHistory.length > 100) pointsData.scoreHistory.splice(0, pointsData.scoreHistory.length - 100);
    }

    function undoLastScoreAction() {
        if (!Array.isArray(pointsData.scoreHistory) || !pointsData.scoreHistory.length) {
            if (quickScorePiPWindow && !quickScorePiPWindow.closed) renderQuickScorePiP();
            return;
        }
        const action = pointsData.scoreHistory.pop();
        let restored = 0;
        (action.entries || []).forEach(entry => {
            const stu = pointsData.students.find(s => s.id === entry.studentId);
            if (stu) { stu.score = Number(entry.before) || 0; restored++; }
        });
        if (!restored) {
            savePointsData();
            alert('找不到這筆操作所對應的學生，可能名單已更新。');
            return;
        }
        savePointsData();
        playPointTone(false);
        renderPointsSystem();
    }

    function setPointsStep(step) {
        currentPointsStep = step;
        document.querySelectorAll('.pts-step-btn').forEach(btn => {
            btn.classList.toggle('active', parseInt(btn.getAttribute('data-step'), 10) === step);
        });
        document.querySelectorAll('.step-label').forEach(el => {
            el.textContent = step;
        });
        renderPointsSystem();
    }

    let selectedRedeemStudentId = null;

    function setPointsCardWidth(val) {
        const w = Math.max(110, Math.min(280, parseInt(val, 10) || 165));
        pointsData.cardMinWidth = w;
        document.documentElement.style.setProperty('--pts-card-min-w', w + 'px');
        const slider = document.getElementById('pts-card-width-slider');
        const label = document.getElementById('pts-card-width-val');
        if (slider) slider.value = w;
        if (label) label.innerText = w + ' px';
        savePointsData();
    }

    /* =========================================================================
       V10.5：觸控懸浮加分側欄（Document Picture-in-Picture）
       - 直式學生名單，觸控大按鈕，名單超出高度可直接滑動。
       - 沿用同一份 pointsData 與 adjustStudentScore，不另建分數資料。
       ========================================================================= */
    function getQuickScorePiPInitialHeight() {
        let saved = 0;
        try { saved = parseInt(localStorage.getItem('teacher_quickscore_pip_height_v106'), 10) || 0; } catch (e) {}
        const available = (window.screen && window.screen.availHeight) ? window.screen.availHeight : 900;
        const target = saved || Math.round(available * 0.88);
        return Math.max(520, Math.min(1180, available - 70, target));
    }

    function resizeQuickScorePiP(delta) {
        const win = quickScorePiPWindow;
        if (!win || win.closed) return;
        const available = (window.screen && window.screen.availHeight) ? window.screen.availHeight : 900;
        const next = Math.max(500, Math.min(1180, available - 55, (win.innerHeight || getQuickScorePiPInitialHeight()) + delta));
        try {
            if (typeof win.resizeTo === 'function') win.resizeTo(win.innerWidth || 410, next);
            else if (typeof win.resizeBy === 'function') win.resizeBy(0, delta);
            localStorage.setItem('teacher_quickscore_pip_height_v106', String(next));
        } catch (err) { console.warn('目前瀏覽器限制懸浮視窗尺寸調整。', err); }
    }

    function toggleQuickScorePiP() {
        if (quickScorePiPWindow && !quickScorePiPWindow.closed) {
            quickScorePiPWindow.close();
            quickScorePiPWindow = null;
            return;
        }
        if (!('documentPictureInPicture' in window)) {
            alert('目前瀏覽器不支援「文件畫中畫懸浮視窗」。請使用桌面版 Chrome 或 Edge 的近期版本；也可先在本工具的加分頁直接操作。');
            return;
        }
        if (!window.isSecureContext) {
            alert('瀏覽器目前不允許此頁面開啟懸浮視窗。請改用桌面版 Chrome／Edge，並以本機檔案或安全來源開啟。');
            return;
        }
        window.documentPictureInPicture.requestWindow({ width: 410, height: getQuickScorePiPInitialHeight() })
            .then(pipWin => {
                quickScorePiPWindow = pipWin;
                buildQuickScorePiP(pipWin);
                pipWin.addEventListener('pagehide', () => {
                    if (quickScorePiPWindow === pipWin) quickScorePiPWindow = null;
                });
                renderQuickScorePiP();
            })
            .catch(err => {
                console.error('無法開啟懸浮加分面板：', err);
                alert('無法開啟懸浮面板。請確認瀏覽器允許畫中畫視窗，並由本工具頁面上的按鈕直接啟動。');
            });
    }

    function buildQuickScorePiP(pipWin) {
        const doc = pipWin.document;
        doc.documentElement.lang = 'zh-TW';
        doc.title = '課堂快速加分';
        doc.head.innerHTML = `
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
                * { box-sizing: border-box; }
                html, body { margin:0; width:100%; height:100%; overflow:hidden; font-family: system-ui, "Microsoft JhengHei", sans-serif; background:#eef2f7; color:#172033; }
                body { display:flex; flex-direction:column; padding:9px; gap:8px; }
                .q-head { background:#1e293b; color:#fff; border-radius:12px; padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-shrink:0; }
                .q-title { font-weight:900; font-size:17px; letter-spacing:.2px; }
                .q-sub { font-size:11px; color:#cbd5e1; margin-top:2px; }
                .q-head-actions { display:flex; align-items:center; gap:4px; flex-shrink:0; }
                .q-size { border:1px solid #475569; border-radius:8px; background:#334155; color:#fff; font-size:18px; font-weight:900; width:34px; height:36px; }
                .q-close { border:0; border-radius:8px; background:#475569; color:#fff; font-size:20px; width:36px; height:36px; }
                .q-stepbar { display:flex; align-items:center; justify-content:space-between; gap:6px; background:#fff; border:1px solid #d7dee8; border-radius:11px; padding:7px; flex-shrink:0; }
                .q-steps { display:flex; gap:4px; }
                .q-step { border:1px solid #cbd5e1; background:#f8fafc; color:#334155; border-radius:8px; min-width:43px; height:38px; font-size:14px; font-weight:900; }
                .q-step.active { background:#f59e0b; color:#fff; border-color:#d97706; }
                .q-undo { border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; height:38px; background:#f8fafc; color:#334155; font-weight:900; font-size:13px; }
                .q-filter { display:flex; gap:5px; flex-shrink:0; }
                .q-filter button { flex:1; height:38px; border:1px solid #cbd5e1; border-radius:8px; background:#fff; color:#475569; font-weight:800; font-size:13px; }
                .q-filter button.active { background:#dbeafe; border-color:#60a5fa; color:#1d4ed8; }
                .q-list { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; display:flex; flex-direction:column; gap:6px; padding:1px 2px 4px 1px; touch-action:pan-y; }
                .q-student { flex-shrink:0; background:#fff; border:1px solid #dbe2ea; border-radius:10px; min-height:62px; padding:7px 7px 7px 9px; display:grid; grid-template-columns:minmax(0,1fr) 45px 48px 48px; align-items:center; gap:5px; box-shadow:0 1px 2px rgba(15,23,42,.05); }
                .q-info { min-width:0; }
                .q-name { font-weight:900; font-size:15px; line-height:1.2; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
                .q-num { color:#64748b; font-size:11px; font-weight:800; margin-top:3px; }
                .q-score { text-align:center; font-size:17px; font-weight:900; font-variant-numeric:tabular-nums; color:#334155; }
                .q-score.pos { color:#15803d; } .q-score.neg { color:#b91c1c; }
                .q-action { height:46px; border:0; border-radius:9px; font-size:23px; font-weight:900; touch-action:manipulation; }
                .q-minus { background:#fee2e2; color:#b91c1c; border:1px solid #fecaca; }
                .q-plus { background:#dcfce7; color:#15803d; border:1px solid #bbf7d0; }
                .q-empty { background:#fff; border:1px dashed #cbd5e1; border-radius:10px; padding:25px 14px; text-align:center; color:#64748b; line-height:1.6; font-size:14px; }
                .q-foot { flex-shrink:0; display:flex; justify-content:space-between; gap:8px; color:#64748b; font-size:11px; padding:1px 3px; }
                button { cursor:pointer; -webkit-tap-highlight-color:transparent; }
                button:active { transform:scale(.97); }
            </style>`;
        doc.body.innerHTML = `
            <div class="q-head">
                <div><div class="q-title">⭐ 課堂快速加分</div><div class="q-sub">可拖曳至螢幕左／右側 · 名單上下滑動</div></div>
                <div class="q-head-actions"><button class="q-size" id="q-size-down" aria-label="縮小面板">−</button><button class="q-size" id="q-size-up" aria-label="加高面板">＋</button><button class="q-close" id="q-close" aria-label="關閉面板">×</button></div>
            </div>
            <div class="q-stepbar">
                <div class="q-steps" aria-label="每次加扣分級距">
                    <button class="q-step" data-step="1">1分</button>
                    <button class="q-step" data-step="2">2分</button>
                    <button class="q-step" data-step="3">3分</button>
                    <button class="q-step" data-step="5">5分</button>
                </div>
                <button class="q-undo" id="q-undo">↶ 撤銷</button>
            </div>
            <div class="q-filter">
                <button data-filter="all" class="active">全班名單</button>
                <button data-filter="active">本節有分數</button>
            </div>
            <div id="q-last" style="flex-shrink:0; color:#64748b; font-size:12px; padding:1px 3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">最近操作：尚無紀錄</div>
            <div class="q-list" id="q-list"></div>
            <div class="q-foot"><span id="q-count">0 位學生</span><span id="q-state">與主頁即時同步</span></div>`;

        doc.getElementById('q-close').addEventListener('click', () => pipWin.close());
        doc.getElementById('q-size-down').addEventListener('click', () => resizeQuickScorePiP(-80));
        doc.getElementById('q-size-up').addEventListener('click', () => resizeQuickScorePiP(80));
        pipWin.addEventListener('resize', () => {
            try { localStorage.setItem('teacher_quickscore_pip_height_v106', String(pipWin.innerHeight)); } catch (e) {}
        });
        doc.getElementById('q-undo').addEventListener('click', () => undoLastScoreAction());
        doc.querySelectorAll('[data-step]').forEach(btn => btn.addEventListener('click', () => setPointsStep(Number(btn.dataset.step))));
        doc.querySelectorAll('[data-filter]').forEach(btn => btn.addEventListener('click', () => {
            quickScoreFilter = btn.dataset.filter;
            renderQuickScorePiP();
        }));
        doc.getElementById('q-list').addEventListener('click', event => {
            const button = event.target.closest('[data-student-id][data-direction]');
            if (!button) return;
            adjustStudentScore(button.dataset.studentId, Number(button.dataset.direction));
        });
    }

    function renderQuickScorePiP() {
        const pipWin = quickScorePiPWindow;
        if (!pipWin || pipWin.closed || !pipWin.document || !pipWin.document.getElementById('q-list')) return;
        const doc = pipWin.document;
        const list = doc.getElementById('q-list');
        const previousScrollTop = list.scrollTop;
        const students = [...(pointsData.students || [])];
        if (quickScoreSort === 'scoreHigh') students.sort((a,b) => (Number(b.score)||0) - (Number(a.score)||0) || String(a.num).localeCompare(String(b.num), 'zh-Hant', {numeric:true}));
        else if (quickScoreSort === 'scoreLow') students.sort((a,b) => (Number(a.score)||0) - (Number(b.score)||0) || String(a.num).localeCompare(String(b.num), 'zh-Hant', {numeric:true}));
        else students.sort((a,b) => String(a.num).localeCompare(String(b.num), 'zh-Hant', {numeric:true}));
        const visible = quickScoreFilter === 'active' ? students.filter(s => (Number(s.score)||0) !== 0) : students;
        list.innerHTML = visible.length ? visible.map(stu => {
            const score = Number(stu.score) || 0;
            const scoreClass = score > 0 ? 'pos' : (score < 0 ? 'neg' : '');
            const scoreText = score > 0 ? `+${score}` : `${score}`;
            return `<div class="q-student">
                <div class="q-info"><div class="q-name">${escapeHtml(stu.name)}</div><div class="q-num">${escapeHtml(String(stu.num))} 號</div></div>
                <div class="q-score ${scoreClass}">${scoreText}</div>
                <button class="q-action q-minus" data-student-id="${escapeHtml(stu.id)}" data-direction="-1" aria-label="${escapeHtml(stu.name)} 扣分">−</button>
                <button class="q-action q-plus" data-student-id="${escapeHtml(stu.id)}" data-direction="1" aria-label="${escapeHtml(stu.name)} 加分">＋</button>
            </div>`;
        }).join('') : (students.length ? '<div class="q-empty">目前沒有本節分數異動的學生。<br>切換「全班名單」即可查看所有學生。</div>' : '<div class="q-empty">尚未建立學生名單。<br>請回到主頁的「加分」頁面匯入學生名單。</div>');
        list.scrollTop = previousScrollTop;
        doc.querySelectorAll('[data-step]').forEach(btn => btn.classList.toggle('active', Number(btn.dataset.step) === currentPointsStep));
        doc.querySelectorAll('[data-filter]').forEach(btn => btn.classList.toggle('active', btn.dataset.filter === quickScoreFilter));
        doc.getElementById('q-count').textContent = `顯示 ${visible.length}／${students.length} 位學生`;
        const history = Array.isArray(pointsData.scoreHistory) ? pointsData.scoreHistory : [];
        const undo = doc.getElementById('q-undo');
        if (undo) {
            undo.disabled = !history.length;
            undo.style.opacity = undo.disabled ? '.45' : '1';
            undo.title = history.length ? `撤銷：${history[history.length - 1].label}` : '目前沒有可撤銷的操作';
        }
        const lastAction = doc.getElementById('q-last');
        if (lastAction) lastAction.textContent = history.length ? `最近操作：${history[history.length - 1].time} · ${history[history.length - 1].label}` : '最近操作：尚無紀錄';
        const status = doc.getElementById('q-state');
        if (status) status.textContent = `每次 ${currentPointsStep} 分 · 與主頁即時同步`;
    }

    let isPointsExpanded = false;
    function togglePointsExpandMode() {
        isPointsExpanded = !isPointsExpanded;
        document.body.classList.toggle('points-expanded', isPointsExpanded);
        const btn = document.getElementById('pts-expand-btn');
        if (btn) {
            btn.innerText = isPointsExpanded ? '🗗 還原視窗' : '⛶ 放大視窗';
            btn.className = isPointsExpanded ? 'btn btn-orange' : 'btn btn-gray';
        }
    }

    function switchPointsView(view) {
        currentPointsView = view;
        const viewBtnMap = {
            grid: 'pts-view-grid-btn',
            seat: 'pts-view-seat-btn',
            rewards: 'pts-view-rewards-btn',
            finance: 'pts-view-finance-btn',
            honor: 'pts-view-honor-btn'
        };
        Object.keys(viewBtnMap).forEach(k => {
            const btn = document.getElementById(viewBtnMap[k]);
            if (btn) btn.classList.toggle('active', k === view);
        });

        const gridToolbar = document.getElementById('pts-grid-toolbar');
        if (gridToolbar) gridToolbar.style.display = view === 'grid' ? 'flex' : 'none';
        document.getElementById('pts-cards-container').style.display = view === 'grid' ? 'grid' : 'none';
        document.getElementById('pts-seating-container').style.display = view === 'seat' ? 'flex' : 'none';
        document.getElementById('pts-rewards-container').style.display = view === 'rewards' ? 'flex' : 'none';
        document.getElementById('pts-finance-container').style.display = view === 'finance' ? 'flex' : 'none';
        document.getElementById('pts-honor-container').style.display = view === 'honor' ? 'flex' : 'none';

        selectedSeatKey = null;
        selectedUnassignedId = null;
        renderPointsSystem();
    }

    function adjustStudentScore(studentId, direction) {
        const stu = pointsData.students.find(s => s.id === studentId);
        if (!stu) return;
        const delta = direction * currentPointsStep;
        const before = Number(stu.score) || 0;
        stu.score = before + delta;
        recordScoreAction(`${stu.num}號 ${stu.name} ${delta > 0 ? '+' : ''}${delta} 分`, [{studentId: stu.id, before, after: stu.score}]);
        savePointsData();
        playPointTone(delta > 0);
        renderPointsSystem();
    }

    function adjustAllClassPoints(direction) {
        if (pointsData.students.length === 0) {
            alert("請先匯入學生名單！");
            return;
        }
        const delta = direction * currentPointsStep;
        const entries = [];
        pointsData.students.forEach(stu => {
            const before = Number(stu.score) || 0;
            stu.score = before + delta;
            entries.push({studentId: stu.id, before, after: stu.score});
        });
        recordScoreAction(`全班 ${delta > 0 ? '+' : ''}${delta} 分`, entries);
        savePointsData();
        playPointTone(delta > 0);
        renderPointsSystem();
    }

    function adjustGroupRowOrColPoints(type, index, direction) {
        const cols = pointsData.seatCols || 6;
        const rows = pointsData.seatRows || 5;
        const delta = direction * currentPointsStep;
        let affectedCount = 0;
        const entries = [];

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const match = (type === 'col' && c === index) || (type === 'row' && r === index);
                if (match) {
                    const stuId = pointsData.seatAssignments[`${r}-${c}`];
                    if (stuId) {
                        const stu = pointsData.students.find(s => s.id === stuId);
                        if (stu) {
                            const before = Number(stu.score) || 0;
                            stu.score = before + delta;
                            entries.push({studentId: stu.id, before, after: stu.score});
                            affectedCount++;
                        }
                    }
                }
            }
        }

        if (affectedCount === 0) {
            alert(type === 'col' ? `第 ${index + 1} 行目前沒有安排學生！` : `第 ${index + 1} 列目前沒有安排學生！`);
            return;
        }

        recordScoreAction(`${type === 'col' ? '座位直排' : '座位橫排'} ${index + 1} ${delta > 0 ? '+' : ''}${delta} 分`, entries);
        savePointsData();
        playPointTone(delta > 0);
        renderPointsSystem();
    }

    function toggleStarAdminMode() {
        const btn = document.getElementById('pts-star-admin-toggle-btn');
        if (isStarAdminUnlocked) {
            isStarAdminUnlocked = false;
            if (btn) {
                btn.innerText = '🔐 教師登入';
                btn.className = 'btn btn-purple';
            }
            renderPointsSystem();
            return;
        }

        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('admin-pwd-modal').style.display = 'flex';
        const inp = document.getElementById('admin-pwd-verify-input');
        if (inp) {
            inp.value = '';
            setTimeout(() => inp.focus(), 50);
        }
    }

    function closeAdminPwdModal() {
        const m = document.getElementById('admin-pwd-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function submitAdminPwdLogin() {
        const inp = document.getElementById('admin-pwd-verify-input');
        const pwd = inp ? inp.value : '';
        if (pwd === pointsData.adminPassword) {
            isStarAdminUnlocked = true;
            const btn = document.getElementById('pts-star-admin-toggle-btn');
            if (btn) {
                btn.innerText = '🔓 登出教師';
                btn.className = 'btn btn-red';
            }
            closeAdminPwdModal();
            playWinnerTone();
            renderPointsSystem();
        } else {
            alert("❌ 密碼錯誤，無法解鎖教師後台！");
            if (inp) { inp.value = ''; inp.focus(); }
        }
    }

    function adjustStudentStarsManually(studentId, delta) {
        if (!isStarAdminUnlocked) return;
        const stu = pointsData.students.find(s => s.id === studentId);
        if (!stu) return;
        stu.stars = (Number(stu.stars) || 0) + delta;
        evaluateAutoTitlesForAllStudents();
        savePointsData();
        playPointTone(delta > 0);
        renderPointsSystem();
    }

    function getMaxPositiveScore() {
        let maxVal = 0;
        pointsData.students.forEach(s => {
            const sc = Number(s.score) || 0;
            if (sc > maxVal) maxVal = sc;
        });
        return maxVal;
    }

    function renderPointsSystem() {
        pointsData.students.forEach(ensureStudentExtendedFields);
        if (currentPointsView === 'grid') {
            renderPointsCardsGrid();
        } else if (currentPointsView === 'seat') {
            renderPointsSeatingMatrix();
        } else if (currentPointsView === 'rewards') {
            renderRewardsShop();
        } else if (currentPointsView === 'finance') {
            renderFinanceSystem();
        } else if (currentPointsView === 'honor') {
            renderHonorAndTitles();
        }
        renderQuickScorePiP();
    }

    function getTitleBadgeHtml(stu, extraStyle = '') {
        ensureStudentExtendedFields(stu);
        if (!stu.equippedTitle) return '';
        const tDef = pointsData.titles.find(t => t.id === stu.equippedTitle);
        if (!tDef) return '';
        const rarityKey = tDef.rarity || 'custom';
        const rarityPreset = TITLE_RARITY_PRESETS[rarityKey] || TITLE_RARITY_PRESETS.custom;
        const clsName = rarityPreset.cls || '';
        return `<span class="pts-equipped-title-badge ${clsName}" style="--title-color:${escapeHtml(tDef.color || rarityPreset.color)}; ${extraStyle}" title="[${rarityPreset.label}] ${escapeHtml(tDef.desc || tDef.name)}">${escapeHtml(tDef.icon || '🏅')} ${escapeHtml(tDef.name)}</span>`;
    }

    function evaluateAutoTitlesForAllStudents() {
        const newlyUnlocked = [];
        pointsData.students.forEach(stu => {
            ensureStudentExtendedFields(stu);
            const stars = Number(stu.stars) || 0;
            pointsData.titles.forEach(tDef => {
                if (stu.titles.includes(tDef.id)) return;
                let qualified = false;
                const target = Number(tDef.targetVal) || 1;
                if (tDef.condType === 'mvp_streak' && stu.mvpStreak >= target) qualified = true;
                else if (tDef.condType === 'no_change_streak' && stu.noChangeStreak >= target) qualified = true;
                else if (tDef.condType === 'redeem_count' && stu.redeemCount >= target) qualified = true;
                else if (tDef.condType === 'stars_reach' && stars >= target) qualified = true;
                else if (tDef.condType === 'stars_below' && stars <= -Math.abs(target)) qualified = true;

                if (qualified) {
                    stu.titles.push(tDef.id);
                    if (!stu.equippedTitle) {
                        stu.equippedTitle = tDef.id;
                    }
                    newlyUnlocked.push(`${stu.num}號 ${stu.name} 獲得稱號【${tDef.icon} ${tDef.name}】`);
                }
            });
        });
        return newlyUnlocked;
    }

    function renderPointsCardsGrid() {
        const container = document.getElementById('pts-cards-container');
        if (!container) return;
        container.innerHTML = '';

        if (pointsData.students.length === 0) {
            container.style.display = 'flex';
            container.style.alignItems = 'center';
            container.style.justifyContent = 'center';
            container.innerHTML = `
                <div style="text-align:center; color:#64748b; padding:40px 20px;">
                    <div style="font-size:3rem; margin-bottom:10px;">⭐</div>
                    <div style="font-size:1.25rem; font-weight:bold;">尚未建立學生加分名單</div>
                    <div style="font-size:0.95rem; margin:8px 0 16px 0;">點擊上方「👥 匯入名單」可貼上全班名單或依座號快速建立！</div>
                    <button class="btn btn-blue" style="padding:9px 20px; font-size:1rem;" onclick="openRosterImportModal()">➕ 立即匯入學生名單</button>
                </div>
            `;
            return;
        }

        container.style.display = 'grid';
        const maxPosScore = getMaxPositiveScore();
        const frag = document.createDocumentFragment();

        pointsData.students.forEach(stu => {
            const score = Number(stu.score) || 0;
            const stars = Number(stu.stars) || 0;
            const isLeading = maxPosScore > 0 && score === maxPosScore;
            const eqTitle = stu.equippedTitle ? pointsData.titles.find(t => t.id === stu.equippedTitle) : null;
            const eqRarityCls = (eqTitle && eqTitle.rarity && eqTitle.rarity !== 'custom') ? `has-rarity-${eqTitle.rarity}` : '';

            const card = document.createElement('div');
            card.className = `pts-student-card ${isLeading ? 'is-leading' : ''} ${eqRarityCls}`;

            let scoreClass = '';
            let scoreText = `${score}`;
            if (score > 0) {
                scoreClass = 'positive';
                scoreText = `+${score}`;
            } else if (score < 0) {
                scoreClass = 'negative';
            }

            const adminHtml = isStarAdminUnlocked ? `
                <div class="pts-star-admin-bar">
                    <span>兌換調整：</span>
                    <div style="display:flex; gap:4px;">
                        <button type="button" class="pts-star-adj-btn" onclick="adjustStudentStarsManually('${stu.id}', -1)">-1⭐</button>
                        <button type="button" class="pts-star-adj-btn" onclick="adjustStudentStarsManually('${stu.id}', 1)">+1⭐</button>
                    </div>
                </div>
            ` : '';

            const titleBadgeHtml = getTitleBadgeHtml(stu, 'margin-top:2px; align-self:flex-start;');
            card.innerHTML = `
                <div class="pts-card-top">
                    <div class="pts-stu-info">
                        <span class="pts-stu-num">${escapeHtml(String(stu.num))}</span>
                        <span class="pts-stu-name" title="${escapeHtml(stu.name)}">${escapeHtml(stu.name)}</span>
                    </div>
                    <span class="pts-star-pill ${stars < 0 ? 'negative' : ''}" title="累計星星數量">⭐ ${stars}</span>
                </div>
                ${titleBadgeHtml}
                <div class="pts-score-display ${scoreClass}">${scoreText}</div>
                <div class="pts-card-actions">
                    <button type="button" class="pts-btn-minus" onclick="adjustStudentScore('${stu.id}', -1)">-${currentPointsStep}</button>
                    <button type="button" class="pts-btn-plus" onclick="adjustStudentScore('${stu.id}', 1)">+${currentPointsStep}</button>
                </div>
                ${adminHtml}
            `;
            frag.appendChild(card);
        });

        container.appendChild(frag);
    }

    /* 🪑 座位表排座位與行／列加減分 */
    function updateSeatDimensions() {
        const cols = Math.max(1, Math.min(12, parseInt(document.getElementById('seat-cols-input').value, 10) || 6));
        const rows = Math.max(1, Math.min(10, parseInt(document.getElementById('seat-rows-input').value, 10) || 5));
        pointsData.seatCols = cols;
        pointsData.seatRows = rows;
        savePointsData();
        renderPointsSeatingMatrix();
    }

    function autoFillSeatsByOrder() {
        if (pointsData.students.length === 0) {
            alert("請先匯入學生名單！");
            return;
        }
        const cols = pointsData.seatCols || 6;
        const rows = pointsData.seatRows || 5;
        pointsData.seatAssignments = {};
        let idx = 0;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (idx < pointsData.students.length) {
                    pointsData.seatAssignments[`${r}-${c}`] = pointsData.students[idx].id;
                    idx++;
                }
            }
        }
        selectedSeatKey = null;
        selectedUnassignedId = null;
        savePointsData();
        renderPointsSeatingMatrix();
    }

    function toggleSeatPerspective() {
        pointsData.teacherBottomView = !pointsData.teacherBottomView;
        savePointsData();
        renderPointsSeatingMatrix();
    }

    function handleSeatCellClick(r, c) {
        const key = `${r}-${c}`;
        if (selectedUnassignedId) {
            pointsData.seatAssignments[key] = selectedUnassignedId;
            selectedUnassignedId = null;
            selectedSeatKey = null;
            savePointsData();
            renderPointsSeatingMatrix();
            return;
        }

        if (!selectedSeatKey) {
            selectedSeatKey = key;
            renderPointsSeatingMatrix();
        } else if (selectedSeatKey === key) {
            selectedSeatKey = null;
            renderPointsSeatingMatrix();
        } else {
            const temp = pointsData.seatAssignments[selectedSeatKey] || null;
            const target = pointsData.seatAssignments[key] || null;
            if (target) pointsData.seatAssignments[selectedSeatKey] = target;
            else delete pointsData.seatAssignments[selectedSeatKey];

            if (temp) pointsData.seatAssignments[key] = temp;
            else delete pointsData.seatAssignments[key];

            selectedSeatKey = null;
            savePointsData();
            renderPointsSeatingMatrix();
        }
    }

    function unassignSeat(e, r, c) {
        e.stopPropagation();
        delete pointsData.seatAssignments[`${r}-${c}`];
        selectedSeatKey = null;
        savePointsData();
        renderPointsSeatingMatrix();
    }

    function selectUnassignedStudent(stuId) {
        selectedSeatKey = null;
        selectedUnassignedId = (selectedUnassignedId === stuId) ? null : stuId;
        renderPointsSeatingMatrix();
    }

    function renderPointsSeatingMatrix() {
        const matrix = document.getElementById('seat-matrix');
        const tray = document.getElementById('seat-unassigned-tray');
        const colsInput = document.getElementById('seat-cols-input');
        const rowsInput = document.getElementById('seat-rows-input');
        const topBanner = document.getElementById('seat-stage-top');
        const bottomBanner = document.getElementById('seat-stage-bottom');
        const perspLabel = document.getElementById('seat-perspective-label');

        if (!matrix) return;

        const cols = pointsData.seatCols || 6;
        const rows = pointsData.seatRows || 5;
        const isBottomStage = Boolean(pointsData.teacherBottomView);

        if (colsInput) colsInput.value = cols;
        if (rowsInput) rowsInput.value = rows;
        if (topBanner) topBanner.style.display = isBottomStage ? 'none' : 'block';
        if (bottomBanner) bottomBanner.style.display = isBottomStage ? 'block' : 'none';
        if (perspLabel) perspLabel.innerText = isBottomStage ? '講台在下方' : '講台在上方';

        const validIds = new Set(pointsData.students.map(s => s.id));
        const assignedIds = new Set();
        Object.keys(pointsData.seatAssignments).forEach(k => {
            const sid = pointsData.seatAssignments[k];
            if (!validIds.has(sid)) {
                delete pointsData.seatAssignments[k];
            } else {
                const [rr, cc] = k.split('-').map(Number);
                if (rr < rows && cc < cols) assignedIds.add(sid);
            }
        });

        const unassignedStudents = pointsData.students.filter(s => !assignedIds.has(s.id));
        if (tray) {
            if (unassignedStudents.length > 0) {
                tray.style.display = 'flex';
                tray.innerHTML = `<strong style="color:#92400e;">🪑 未入座 (${unassignedStudents.length}人，點選後再點空位入座)：</strong>` +
                    unassignedStudents.map(s => `<span class="unassigned-chip ${selectedUnassignedId === s.id ? 'selected' : ''}" onclick="selectUnassignedStudent('${s.id}')">${escapeHtml(String(s.num))} ${escapeHtml(s.name)}</span>`).join('');
            } else {
                tray.style.display = 'none';
            }
        }

        const colOrder = [];
        for (let c = 0; c < cols; c++) colOrder.push(isBottomStage ? (cols - 1 - c) : c);
        const rowOrder = [];
        for (let r = 0; r < rows; r++) rowOrder.push(isBottomStage ? (rows - 1 - r) : r);

        matrix.style.gridTemplateColumns = `88px repeat(${cols}, minmax(126px, 1fr))`;
        matrix.innerHTML = '';

        const maxPosScore = getMaxPositiveScore();
        const frag = document.createDocumentFragment();

        const corner = document.createElement('div');
        corner.className = 'seat-header-cell';
        corner.style.background = '#cbd5e1';
        corner.innerHTML = `<span>行 ＼ 列</span>`;
        frag.appendChild(corner);

        colOrder.forEach(cIdx => {
            const hCell = document.createElement('div');
            hCell.className = 'seat-header-cell';
            hCell.innerHTML = `
                <span>第 ${cIdx + 1} 行</span>
                <div class="seat-header-btns">
                    <button type="button" style="background:#fecaca; color:#b91c1c;" onclick="adjustGroupRowOrColPoints('col', ${cIdx}, -1)">-${currentPointsStep}</button>
                    <button type="button" style="background:#bbf7d0; color:#15803d;" onclick="adjustGroupRowOrColPoints('col', ${cIdx}, 1)">+${currentPointsStep}</button>
                </div>
            `;
            frag.appendChild(hCell);
        });

        rowOrder.forEach(rIdx => {
            const rHeader = document.createElement('div');
            rHeader.className = 'seat-header-cell';
            rHeader.innerHTML = `
                <span>第 ${rIdx + 1} 列</span>
                <div class="seat-header-btns">
                    <button type="button" style="background:#fecaca; color:#b91c1c;" onclick="adjustGroupRowOrColPoints('row', ${rIdx}, -1)">-${currentPointsStep}</button>
                    <button type="button" style="background:#bbf7d0; color:#15803d;" onclick="adjustGroupRowOrColPoints('row', ${rIdx}, 1)">+${currentPointsStep}</button>
                </div>
            `;
            frag.appendChild(rHeader);

            colOrder.forEach(cIdx => {
                const key = `${rIdx}-${cIdx}`;
                const stuId = pointsData.seatAssignments[key];
                const stu = stuId ? pointsData.students.find(s => s.id === stuId) : null;
                const cell = document.createElement('div');
                const isSelected = selectedSeatKey === key;

                if (!stu) {
                    cell.className = `seat-cell seat-empty ${isSelected ? 'seat-selected' : ''}`;
                    cell.innerHTML = `<span>空位</span>`;
                    cell.onclick = () => handleSeatCellClick(rIdx, cIdx);
                } else {
                    const score = Number(stu.score) || 0;
                    const stars = Number(stu.stars) || 0;
                    const isLeading = maxPosScore > 0 && score === maxPosScore;
                    let scoreColor = '#334155';
                    let scoreText = `${score}`;
                    if (score > 0) { scoreColor = '#15803d'; scoreText = `+${score}`; }
                    else if (score < 0) { scoreColor = '#b91c1c'; }

                    const eqSeatTitle = stu.equippedTitle ? pointsData.titles.find(t => t.id === stu.equippedTitle) : null;
                    const eqSeatRarityCls = (eqSeatTitle && eqSeatTitle.rarity && eqSeatTitle.rarity !== 'custom') ? `has-rarity-${eqSeatTitle.rarity}` : '';
                    cell.className = `seat-cell ${isSelected ? 'seat-selected' : ''} ${eqSeatRarityCls}`;
                    if (isLeading && !isSelected && !eqSeatRarityCls) {
                        cell.style.background = '#fffbeb';
                        cell.style.borderColor = '#f59e0b';
                    }
                    cell.onclick = () => handleSeatCellClick(rIdx, cIdx);
                    cell.innerHTML = `
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:3px;">
                            <span style="font-weight:900; font-size:0.86rem; color:#1e293b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(String(stu.num))} ${escapeHtml(stu.name)}</span>
                            <button type="button" onclick="unassignSeat(event, ${rIdx}, ${cIdx})" title="移出座位" style="border:none; background:transparent; color:#94a3b8; cursor:pointer; font-weight:bold; padding:0 2px;">✕</button>
                        </div>
                       <div style="display:flex; justify-content:space-between; align-items:center; margin:2px 0;">
                            <span style="font-size:0.78rem; font-weight:bold; color:${stars < 0 ? '#dc2626' : '#b45309'};">⭐${stars}</span>
                            <span style="font-family:'Courier New', monospace; font-size:1.35rem; font-weight:900; color:${scoreColor};">${scoreText}</span>
                        </div>
                        <div style="display:flex; gap:4px;" onclick="event.stopPropagation()">
                            <button type="button" class="pts-btn-minus" style="padding:3px 0; font-size:0.85rem;" onclick="adjustStudentScore('${stu.id}', -1)">-${currentPointsStep}</button>
                            <button type="button" class="pts-btn-plus" style="padding:3px 0; font-size:0.85rem;" onclick="adjustStudentScore('${stu.id}', 1)">+${currentPointsStep}</button>
                        </div>
                    `;
                }
                frag.appendChild(cell);
            });
        });

        matrix.appendChild(frag);
    }

    /* 👥 名單匯入視窗控制 */
    function openRosterImportModal() {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('roster-import-modal').style.display = 'flex';
        const ta = document.getElementById('roster-paste-textarea');
        if (ta) {
            if (pointsData.students.length > 0) {
                ta.value = pointsData.students.map(s => `${s.num}\t${s.name}`).join('\n');
            } else {
                ta.value = '';
            }
            ta.focus();
        }
    }

    function closeRosterImportModal() {
        const m = document.getElementById('roster-import-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function fillQuickRosterText() {
        let s = Math.max(1, Math.min(200, parseInt(document.getElementById('roster-quick-start').value, 10) || 1));
        let e = Math.max(1, Math.min(200, parseInt(document.getElementById('roster-quick-end').value, 10) || 28));
        if (e < s) [s, e] = [e, s];
        const lines = [];
        for (let i = s; i <= e; i++) {
            lines.push(`${i}\t${i}號同學`);
        }
        document.getElementById('roster-paste-textarea').value = lines.join('\n');
    }

    function executeRosterImport() {
        const raw = document.getElementById('roster-paste-textarea').value;
        const keepStars = document.getElementById('roster-keep-stars-chk').checked;
        const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

        if (lines.length === 0) {
            alert("請先輸入或貼上學生名單！");
            return;
        }

        const oldDataByNum = {};
        const oldSeatAssignments = Object.assign({}, pointsData.seatAssignments || {});
        if (keepStars) {
            pointsData.students.forEach(s => {
                ensureStudentExtendedFields(s);
                // 保留整個學生物件，包含原 ID、個人存摺及其他延伸欄位，避免關聯資料斷裂。
                oldDataByNum[String(s.num)] = s;
            });
        }

        const newStudents = [];
        lines.forEach((line, idx) => {
            if (/^(座號|編號|號碼)\s*(姓名|名字)?$/.test(line)) return;

            let numVal = '';
            let nameVal = '';
            const tabParts = line.split('\t').map(p => p.trim()).filter(Boolean);
            if (tabParts.length >= 2) {
                numVal = tabParts[0];
                nameVal = tabParts.slice(1).join(' ');
            } else {
                const spaceMatch = line.match(/^(\d+)[號、.,\s]+(.+)$/);
                if (spaceMatch) {
                    numVal = spaceMatch[1];
                    nameVal = spaceMatch[2].trim();
                } else {
                    numVal = String(idx + 1);
                    nameVal = line;
                }
            }

            const prev = keepStars && (numVal in oldDataByNum) ? oldDataByNum[numVal] : null;
            const student = prev
                ? Object.assign({}, prev, { num: numVal, name: nameVal, score: 0 })
                : {
                    id: `stu_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
                    num: numVal,
                    name: nameVal,
                    score: 0,
                    stars: 0,
                    titles: [],
                    equippedTitle: '',
                    mvpStreak: 0,
                    noChangeStreak: 0,
                    redeemCount: 0,
                    passbook: []
                };
            ensureStudentExtendedFields(student);
            newStudents.push(student);
        });

        if (newStudents.length === 0) {
            alert("未辨識到有效學生資料！");
            return;
        }

        const numberSet = new Set();
        const duplicateNumbers = [];
        newStudents.forEach(stu => {
            const key = String(stu.num);
            if (numberSet.has(key)) duplicateNumbers.push(key);
            numberSet.add(key);
        });
        if (duplicateNumbers.length) {
            alert(`名單中有重複座號：${[...new Set(duplicateNumbers)].join('、')}。請修正後再匯入。`);
            return;
        }

        if (pointsData.students.length > 0) {
            const oldByNum = new Map(pointsData.students.map(stu => [String(stu.num), stu]));
            const newByNum = new Map(newStudents.map(stu => [String(stu.num), stu]));
            const addedCount = newStudents.filter(stu => !oldByNum.has(String(stu.num))).length;
            const removedCount = pointsData.students.filter(stu => !newByNum.has(String(stu.num))).length;
            const updatedCount = newStudents.filter(stu => oldByNum.has(String(stu.num))).length;
            const preservationNote = keepStars
                ? '已勾選保留星星：相同座號會沿用原學生 ID、個人存摺、角色與公會紀錄，視為原班級延續。'
                : '未勾選保留星星：既有學生將建立新資料；除了星星與舊存摺不延續，也會清除舊公會、角色、戰鬥及操作紀錄，視為切換新班級。';
            const detail = `即將更新班級名單：\n新增 ${addedCount} 位、沿用座號 ${updatedCount} 位、移除 ${removedCount} 位。\n\n${preservationNote}\n\n座位表會保留仍在名單中的學生位置，新增學生依序補入空位。\n確定繼續嗎？`;
            if (!confirm(detail)) return;
        }

        if (!keepStars) {
            // 未保留原學生資料即視為切換新班級：連同舊公會、角色戰鬥與活動紀錄一併清空。
            clearGuildClassDataForNewClass();
        }
        pointsData.students = newStudents;
        pointsData.scoreHistory = []; // 名單調整後清除舊的可撤銷操作，避免撤銷到已移除學生。
        const cols = pointsData.seatCols || 6;
        const rows = pointsData.seatRows || 5;
        const validIds = new Set(newStudents.map(stu => stu.id));
        const nextAssignments = {};
        if (keepStars) {
            Object.entries(oldSeatAssignments).forEach(([seatKey, studentId]) => {
                if (validIds.has(studentId)) nextAssignments[seatKey] = studentId;
            });
        }
        const assignedIds = new Set(Object.values(nextAssignments));
        const unseated = newStudents.filter(stu => !assignedIds.has(stu.id));
        let uIdx = 0;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const seatKey = `${r}-${c}`;
                if (!nextAssignments[seatKey] && uIdx < unseated.length) {
                    nextAssignments[seatKey] = unseated[uIdx++].id;
                }
            }
        }
        pointsData.seatAssignments = nextAssignments;

        savePointsData();
        renderPointsSystem();
        if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
        closeRosterImportModal();
        playWinnerTone();
        alert(`✅ 成功建立 ${newStudents.length} 位學生的加分模塊！`);
    }

    /* 🏆 一鍵結算與 MVP 公告 */
    function openSettleModal() {
        if (pointsData.students.length === 0) {
            alert("目前沒有學生名單，無法進行結算！");
            return;
        }
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('settle-modal').style.display = 'flex';
        renderSettlePreview();
    }

    function closeSettleModal() {
        const m = document.getElementById('settle-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function calculateSettlementDeltas() {
        const modeEl = document.querySelector('input[name="settle-mode"]:checked');
        const mode = modeEl ? modeEl.value : 'rank';
        const maxPosScore = getMaxPositiveScore();

        const topStars = parseInt(document.getElementById('sr-rank-top-stars').value, 10) || 0;
        const posStars = parseInt(document.getElementById('sr-rank-pos-stars').value, 10) || 0;
        const negStars = parseInt(document.getElementById('sr-rank-neg-stars').value, 10) || 0;

        const thHighScore = parseInt(document.getElementById('sr-th-high-score').value, 10) || 0;
        const thHighStars = parseInt(document.getElementById('sr-th-high-stars').value, 10) || 0;
        const thLowScore = parseInt(document.getElementById('sr-th-low-score').value, 10) || 0;
        const thLowStars = parseInt(document.getElementById('sr-th-low-stars').value, 10) || 0;

        return pointsData.students.map(stu => {
            const score = Number(stu.score) || 0;
            const oldStars = Number(stu.stars) || 0;
            let delta = 0;

            if (mode === 'rank') {
                if (maxPosScore > 0 && score === maxPosScore) {
                    delta = topStars;
                } else if (score > 0) {
                    delta = posStars;
                } else if (score < 0) {
                    delta = -negStars;
                }
            } else {
                if (score >= thHighScore) {
                    delta = thHighStars;
                } else if (score <= thLowScore) {
                    delta = -thLowStars;
                }
            }

            const newStars = oldStars + delta;
            return { stu, score, oldStars, delta, newStars };
        });
    }

    function renderSettlePreview() {
        const tbody = document.getElementById('settle-preview-tbody');
        if (!tbody) return;
        const results = calculateSettlementDeltas();
        tbody.innerHTML = results.map(r => {
            const deltaStr = r.delta > 0 ? `<span style="color:#16a34a; font-weight:900;">+${r.delta} ⭐</span>` :
                             r.delta < 0 ? `<span style="color:#dc2626; font-weight:900;">${r.delta} ⭐</span>` :
                             `<span style="color:#64748b;">0</span>`;
            return `
                <tr>
                    <td><strong>${escapeHtml(String(r.stu.num))}</strong></td>
                    <td><strong>${escapeHtml(r.stu.name)}</strong></td>
                    <td style="font-weight:bold; color:${r.score > 0 ? '#16a34a' : (r.score < 0 ? '#dc2626' : '#334155')};">${r.score > 0 ? '+' + r.score : r.score}</td>
                    <td style="color:${r.oldStars < 0 ? '#dc2626' : 'inherit'};">⭐ ${r.oldStars}</td>
                    <td>${deltaStr}</td>
                    <td style="color:${r.newStars < 0 ? '#dc2626' : 'inherit'};"><strong>⭐ ${r.newStars}</strong></td>
                </tr>
            `;
        }).join('');
    }

    function executeClassSettlement() {
        const results = calculateSettlementDeltas();
        const maxPosScore = getMaxPositiveScore();
        const mvpStudents = maxPosScore > 0
            ? pointsData.students.filter(s => (Number(s.score) || 0) === maxPosScore)
            : [];

        const mvpIdSet = new Set(mvpStudents.map(s => s.id));

        results.forEach(r => {
            ensureStudentExtendedFields(r.stu);
            r.stu.stars = r.newStars;
            r.stu.score = 0;

            if (mvpIdSet.has(r.stu.id)) {
                r.stu.mvpStreak = (r.stu.mvpStreak || 0) + 1;
            } else {
                r.stu.mvpStreak = 0;
            }

            if (r.delta === 0) {
                r.stu.noChangeStreak = (r.stu.noChangeStreak || 0) + 1;
            } else {
                r.stu.noChangeStreak = 0;
            }
        });

        const unlockedTitles = evaluateAutoTitlesForAllStudents();
        // 結算代表本節課結束，不允許將上一節的加扣分操作撤銷回來。
        pointsData.scoreHistory = [];

        savePointsData();
        renderPointsSystem();
        closeSettleModal();

        const mvpModal = document.getElementById('mvp-celebration-modal');
        const mvpNamesBox = document.getElementById('mvp-winners-display');
        const mvpSub = document.getElementById('mvp-score-subtitle');

        const unlockNotice = unlockedTitles.length > 0
            ? `\n🎉 稱號解鎖：${unlockedTitles.join('、')}`
            : '';

        if (mvpStudents.length > 0) {
            mvpNamesBox.innerText = mvpStudents.map(s => `${s.num}號 ${s.name}`).join('、');
            mvpSub.innerText = `本節最高得分：+${maxPosScore} 分（課堂分數已歸零，星星已保存）${unlockNotice}`;
        } else {
            mvpNamesBox.innerText = "本節 MVP 從缺";
            mvpSub.innerText = `本節無人獲得正分（課堂分數已歸零）${unlockNotice}`;
        }

        document.getElementById('modal-overlay').style.display = 'block';
        mvpModal.style.display = 'flex';
        playWinnerTone();
    }

    function closeMvpModal() {
        const m = document.getElementById('mvp-celebration-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    /* =========================================================================
       🎁 獎品兌換系統（限量搶購 ＋ 售罄補貨 ＋ 兩階段票券核銷 ＋ 團體集氣）
       ========================================================================= */
    let currentRewardsSubTab = 'shop';
    let voucherStatusFilter = 'pending';

    function switchRewardsSubTab(tab) {
        currentRewardsSubTab = tab;
        renderRewardsShop();
    }

    function setVoucherStatusFilter(filter) {
        voucherStatusFilter = filter;
        renderRewardsShop();
    }

    function onRewardTypeSelectChange() {
        const type = document.getElementById('sr-item-type').value;
        const box = document.getElementById('sr-stock-config-box');
        if (box) box.style.display = (type === 'individual') ? 'flex' : 'none';
    }

    function onRewardLimitedToggle() {
        const isLim = document.getElementById('sr-is-limited').checked;
        const inp = document.getElementById('sr-stock-inputs');
        if (inp) inp.style.display = isLim ? 'flex' : 'none';
    }

    function restockSingleReward(rewardId, addAmount = null) {
        if (!isStarAdminUnlocked) {
            alert("請先點擊右上角「🔐 教師登入」後再進行補貨！");
            return;
        }
        const item = pointsData.rewards.find(r => r.id === rewardId);
        if (!item || item.type === 'group') return;
        if (addAmount === null) {
            item.currentStock = item.maxStock || 1;
        } else {
            item.currentStock = Math.max(0, (item.currentStock || 0) + addAmount);
        }
        savePointsData();
        playPointTone(true);
        renderRewardsShop();
    }

    function restockAllLimitedRewards() {
        if (!isStarAdminUnlocked) {
            alert("請先點擊右上角「🔐 教師登入」後再進行一鍵補貨！");
            return;
        }
        const limitedItems = pointsData.rewards.filter(r => r.type !== 'group' && r.isLimited);
        if (limitedItems.length === 0) {
            alert("目前沒有設定任何「個人限量商品」！\n（團體集氣商品不受數量限制）");
            return;
        }
        if (!confirm(`確定要將全部 ${limitedItems.length} 項「個人限量商品」補滿至設定數量嗎？\n（團體集氣獎勵與不限量商品不受影響）`)) return;

        limitedItems.forEach(item => {
            item.currentStock = item.maxStock || 1;
        });
        savePointsData();
        playWinnerTone();
        renderRewardsShop();
        alert(`✅ 已將全部 ${limitedItems.length} 項個人限量商品一鍵補滿！`);
    }

    function verifyVoucherTicket(voucherId) {
        if (!isStarAdminUnlocked) {
            alert("請先點擊右上角「🔐 教師登入」解鎖後，再為學生核銷票券！");
            return;
        }
        const v = pointsData.vouchers.find(x => x.id === voucherId);
        if (!v || v.status === 'used') return;
        if (!confirm(`確認為【${v.studentNum}號 ${v.studentName}】核銷票券「${v.rewardName}」（序號 #${v.code}）嗎？\n核銷後即代表學生已領取／使用該獎勵。`)) return;

        const now = new Date(Date.now() + timeOffset);
        v.status = 'used';
        v.usedAt = formatDateTimeShort(now);
        savePointsData();
        playWinnerTone();
        renderRewardsShop();
    }

    function verifyAllPendingVouchers() {
        if (!isStarAdminUnlocked) return;
        const pendings = pointsData.vouchers.filter(v => v.status === 'pending');
        if (pendings.length === 0) return;
        if (!confirm(`確定要將目前全部 ${pendings.length} 張「待核銷」票券一次標記為【已核銷】嗎？`)) return;
        const nowStr = formatDateTimeShort(new Date(Date.now() + timeOffset));
        pendings.forEach(v => {
            v.status = 'used';
            v.usedAt = nowStr;
        });
        savePointsData();
        playWinnerTone();
        renderRewardsShop();
    }

    function deleteVoucherRecord(voucherId) {
        if (!isStarAdminUnlocked) return;
        if (!confirm("確定要刪除此筆兌獎紀錄嗎？（不會退還星星）")) return;
        pointsData.vouchers = pointsData.vouchers.filter(v => v.id !== voucherId);
        savePointsData();
        renderRewardsShop();
    }

    function formatDateTimeShort(dateObj) {
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        const hh = String(dateObj.getHours()).padStart(2, '0');
        const mm = String(dateObj.getMinutes()).padStart(2, '0');
        return `${m}/${d} ${hh}:${mm}`;
    }

    function moveRewardItem(rewardId, direction) {
        const idx = pointsData.rewards.findIndex(r => r.id === rewardId);
        if (idx === -1) return;
        const targetType = pointsData.rewards[idx].type === 'group' ? 'group' : 'individual';
        let swapIdx = -1;
        if (direction === 'left') {
            for (let i = idx - 1; i >= 0; i--) {
                const t = pointsData.rewards[i].type === 'group' ? 'group' : 'individual';
                if (t === targetType) { swapIdx = i; break; }
            }
        } else {
            for (let i = idx + 1; i < pointsData.rewards.length; i++) {
                const t = pointsData.rewards[i].type === 'group' ? 'group' : 'individual';
                if (t === targetType) { swapIdx = i; break; }
            }
        }
        if (swapIdx === -1) return;
        const tmp = pointsData.rewards[idx];
        pointsData.rewards[idx] = pointsData.rewards[swapIdx];
        pointsData.rewards[swapIdx] = tmp;
        savePointsData();
        renderRewardsShop();
    }

    function sortRewardsBy(mode) {
        if (pointsData.rewards.length === 0) return;
        pointsData.rewards.sort((a, b) => {
            if (mode === 'price_asc') return (Number(a.price) || 0) - (Number(b.price) || 0);
            if (mode === 'price_desc') return (Number(b.price) || 0) - (Number(a.price) || 0);
            if (mode === 'eligible_desc') {
                const getScore = (item) => {
                    if (item.type === 'group') {
                        const validIds = new Set(pointsData.students.map(s => s.id));
                        return (Array.isArray(item.contributors) ? item.contributors : []).filter(id => validIds.has(id)).length;
                    }
                    return pointsData.students.filter(s => (Number(s.stars) || 0) >= item.price).length;
                };
                return getScore(b) - getScore(a);
            }
            if (mode === 'name_asc') return String(a.name).localeCompare(String(b.name), 'zh-Hant');
            return 0;
        });
        savePointsData();
        renderRewardsShop();
    }

    function formatBuyersPreview(buyersList) {
        if (!Array.isArray(buyersList) || buyersList.length === 0) return '';
        const names = buyersList.map(b => b.name);
        if (names.length <= 3) return `已兌換：${names.join('、')}`;
        return `已兌換：${names.slice(0, 3).join('、')} 等 ${names.length} 人次`;
    }

    function renderRewardsShop() {
        const container = document.getElementById('pts-rewards-container');
        if (!container) return;

        const totalStudents = pointsData.students.length;
        const individualRewards = pointsData.rewards.filter(r => r.type !== 'group');
        const groupRewards = pointsData.rewards.filter(r => r.type === 'group');
        const pendingVouchersCount = pointsData.vouchers.filter(v => v.status === 'pending').length;

        const topBarHtml = `
            <div class="rewards-banner-bar">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <div class="pts-view-switch" style="background:#fde68a;">
                        <button type="button" class="pts-view-btn ${currentRewardsSubTab === 'shop' ? 'active' : ''}" onclick="switchRewardsSubTab('shop')">🛍️ 獎品商店</button>
                        <button type="button" class="pts-view-btn ${currentRewardsSubTab === 'vouchers' ? 'active' : ''}" onclick="switchRewardsSubTab('vouchers')">
                            🎟️ 兌獎紀錄與票券 ${pendingVouchersCount > 0 ? `<span style="background:#ef4444; color:#fff; padding:1px 6px; border-radius:999px; font-size:0.76rem; margin-left:3px;">${pendingVouchersCount} 待核銷</span>` : ''}
                        </button>
                    </div>
                    <span style="font-weight:bold; font-size:0.86rem; color:#92400e;">
                        ${isStarAdminUnlocked ? '🔓 教師已登入（可進行兌換、補貨與票券核銷）' : '🔒 檢視模式（兌換／補貨／核銷請點右上角「🔐 教師登入」）'}
                    </span>
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                    ${isStarAdminUnlocked && currentRewardsSubTab === 'shop' ? `<button type="button" class="btn btn-purple" style="padding:5px 11px; font-size:0.85rem;" onclick="restockAllLimitedRewards()">🔄 一鍵補滿限量商品</button>` : ''}
                    ${currentRewardsSubTab === 'shop' ? `
                        <select onchange="if(this.value){ sortRewardsBy(this.value); this.value=''; }" style="padding:5px 8px; border-radius:7px; border:1px solid #cbd5e1; font-weight:bold; font-size:0.83rem; background:#fff; color:#334155; cursor:pointer;">
                            <option value="">🔃 快速排序...</option>
                            <option value="price_asc">⭐ 價格：由低到高</option>
                            <option value="price_desc">⭐ 價格：由高到低</option>
                            <option value="eligible_desc">🎯 可兌換／參與人數</option>
                            <option value="name_asc">🔤 名稱排序</option>
                        </select>
                        <button type="button" class="btn btn-green" style="padding:5px 11px; font-size:0.85rem;" onclick="openSingleRewardModal()">➕ 新增獎品</button>
                        <button type="button" class="btn btn-blue" style="padding:5px 11px; font-size:0.85rem;" onclick="openRewardsImportModal()">📥 批次匯入</button>
                    ` : ''}
                </div>
            </div>
        `;

        if (currentRewardsSubTab === 'vouchers') {
            const allVouchers = [...pointsData.vouchers].reverse();
            const filtered = allVouchers.filter(v => {
                if (voucherStatusFilter === 'pending') return v.status === 'pending';
                if (voucherStatusFilter === 'used') return v.status === 'used';
                return true;
            });

            const filterBar = `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:#f8fafc; padding:8px 12px; border-radius:10px; border:1px solid #cbd5e1;">
                    <div style="display:flex; gap:6px; align-items:center;">
                        <button type="button" class="btn ${voucherStatusFilter === 'pending' ? 'btn-orange' : 'btn-gray'}" style="padding:5px 12px; font-size:0.85rem;" onclick="setVoucherStatusFilter('pending')">⏳ 待核銷票券 (${pointsData.vouchers.filter(v => v.status === 'pending').length})</button>
                        <button type="button" class="btn ${voucherStatusFilter === 'used' ? 'btn-blue' : 'btn-gray'}" style="padding:5px 12px; font-size:0.85rem;" onclick="setVoucherStatusFilter('used')">✅ 已核銷紀錄 (${pointsData.vouchers.filter(v => v.status === 'used').length})</button>
                        <button type="button" class="btn ${voucherStatusFilter === 'all' ? 'btn-active' : 'btn-gray'}" style="padding:5px 12px; font-size:0.85rem;" onclick="setVoucherStatusFilter('all')">📋 全部紀錄 (${pointsData.vouchers.length})</button>
                    </div>
                    <div style="display:flex; gap:8px; align-items:center;">
                        <span style="font-size:0.82rem; color:#64748b;">💡 學生購買後產生「待核銷票券」，實際領取或使用特權時再由老師按核銷</span>
                        ${isStarAdminUnlocked && pendingVouchersCount > 0 ? `<button type="button" class="btn btn-green" style="padding:5px 11px; font-size:0.83rem;" onclick="verifyAllPendingVouchers()">✅ 全部一鍵核銷</button>` : ''}
                    </div>
                </div>
            `;

            let listHtml = '';
            if (filtered.length === 0) {
                listHtml = `
                    <div style="text-align:center; padding:40px 20px; color:#64748b;">
                        <div style="font-size:2.6rem; margin-bottom:8px;">🎟️</div>
                        <div style="font-size:1.1rem; font-weight:bold;">目前沒有符合條件的兌獎票券紀錄</div>
                    </div>
                `;
            } else {
                listHtml = `<div style="display:flex; flex-direction:column; gap:8px;">` + filtered.map(v => {
                    const isPending = v.status === 'pending';
                    return `
                        <div class="voucher-card ${isPending ? '' : 'used'}">
                            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                                <span style="font-family:monospace; font-weight:900; font-size:0.95rem; background:#1e293b; color:#fde047; padding:3px 8px; border-radius:6px;">#${escapeHtml(v.code)}</span>
                                <span class="pts-stu-num">${escapeHtml(String(v.studentNum))}</span>
                                <span style="font-weight:900; font-size:1.05rem; color:#0f172a;">${escapeHtml(v.studentName)}</span>
                                <span style="font-weight:900; font-size:1.05rem; color:#b45309;">🎁 ${escapeHtml(v.rewardName)}</span>
                                <span class="reward-price-tag">花費 ⭐ ${v.price}</span>
                            </div>
                            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                                <div style="font-size:0.82rem; color:#475569; text-align:right;">
                                    <div>🕒 購買時間：${escapeHtml(v.boughtAt)}</div>
                                    ${v.usedAt ? `<div style="color:#059669; font-weight:bold;">✔️ 核銷時間：${escapeHtml(v.usedAt)}</div>` : ''}
                                </div>
                                ${isPending
                                    ? `<span class="voucher-badge-pending">⏳ 待核銷（未使用）</span>`
                                    : `<span class="voucher-badge-used">✅ 已核銷</span>`}
                                ${isPending && isStarAdminUnlocked
                                    ? `<button type="button" class="btn btn-green" style="padding:6px 14px; font-size:0.88rem;" onclick="verifyVoucherTicket('${v.id}')">✔️ 確認核銷</button>`
                                    : ''}
                                ${isStarAdminUnlocked
                                    ? `<button type="button" class="btn btn-gray" style="padding:4px 8px; font-size:0.8rem; color:#dc2626;" onclick="deleteVoucherRecord('${v.id}')" title="刪除紀錄">✕</button>`
                                    : ''}
                            </div>
                        </div>
                    `;
                }).join('') + `</div>`;
            }

            container.innerHTML = topBarHtml + filterBar + listHtml;
            return;
        }

        if (!isStarAdminUnlocked) {
            if (pointsData.rewards.length === 0) {
                container.innerHTML = topBarHtml + `
                    <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; color:#64748b; padding:30px;">
                        <div style="font-size:3rem; margin-bottom:8px;">🎁</div>
                        <div style="font-size:1.2rem; font-weight:bold;">尚未設定任何獎品</div>
                        <div style="font-size:0.92rem; margin:6px 0 14px 0;">點擊上方「➕ 新增獎品」或「📥 批次匯入」建立班級獎勵商店！</div>
                    </div>
                `;
                return;
            }

            let htmlOut = topBarHtml;

            if (groupRewards.length > 0) {
                htmlOut += `<div class="rewards-section-header"><span>👥 團體共同集氣獎品（全班全員參與即可解鎖，無數量限制）</span><span style="font-size:0.84rem; color:#64748b;">全班共 ${totalStudents} 人</span></div>`;
                htmlOut += `<div class="rewards-grid">`;
                groupRewards.forEach((item, gIdx) => {
                    const contributors = Array.isArray(item.contributors) ? item.contributors : [];
                    const validSet = new Set(pointsData.students.map(s => s.id));
                    const activeContribCount = contributors.filter(id => validSet.has(id)).length;
                    const pct = totalStudents > 0 ? Math.min(100, Math.round((activeContribCount / totalStudents) * 100)) : 0;
                    const isCompleted = totalStudents > 0 && activeContribCount >= totalStudents;
                    const unboughtEligible = pointsData.students.filter(s => !contributors.includes(s.id) && (Number(s.stars) || 0) >= item.price).length;

                    htmlOut += `
                        <div class="reward-card group-card ${isCompleted ? 'group-completed' : ''}">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                                <div style="font-weight:900; font-size:1.08rem; color:#1e293b;">${escapeHtml(item.name)}</div>
                                <span class="reward-price-tag">每人 ⭐ ${item.price}</span>
                            </div>
                            ${item.desc ? `<div style="font-size:0.84rem; color:#475569;">${escapeHtml(item.desc)}</div>` : ''}
                            <div>
                                <div style="display:flex; justify-content:space-between; font-size:0.84rem; font-weight:900; color:${isCompleted ? '#059669' : '#1d4ed8'}; margin-bottom:4px;">
                                    <span>${isCompleted ? '🎉 全班集氣完成！已解鎖' : `集氣進度：${activeContribCount} / ${totalStudents} 人`}</span>
                                    <span>${pct}%</span>
                                </div>
                                <div class="group-progress-wrap">
                                    <div class="group-progress-fill" style="width:${pct}%;"></div>
                                </div>
                            </div>
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-top:2px; flex-wrap:wrap;">
                                <span style="font-size:0.78rem; font-weight:bold; color:#0369a1;">
                                    ${isCompleted ? '✅ 全班達標' : `可參與：${unboughtEligible} 人`}
                                </span>
                                <div style="display:flex; gap:3px;">
                                    <button type="button" class="btn btn-gray" style="padding:2px 6px; font-size:0.75rem;" ${gIdx === 0 ? 'disabled' : ''} onclick="moveRewardItem('${item.id}', 'left')" title="往前移">◀</button>
                                    <button type="button" class="btn btn-gray" style="padding:2px 6px; font-size:0.75rem;" ${gIdx === groupRewards.length - 1 ? 'disabled' : ''} onclick="moveRewardItem('${item.id}', 'right')" title="往後移">▶</button>
                                    <button type="button" class="btn btn-gray" style="padding:2px 7px; font-size:0.75rem;" onclick="inspectGroupContributors('${item.id}')" title="查看名單">名單</button>
                                    <button type="button" class="btn btn-gray" style="padding:2px 7px; font-size:0.75rem; color:#2563eb;" onclick="openEditRewardModal('${item.id}')" title="修改">✏️</button>
                                    <button type="button" class="btn btn-gray" style="padding:2px 7px; font-size:0.75rem; color:#dc2626;" onclick="deleteRewardItem('${item.id}')" title="刪除">✕</button>
                                </div>
                            </div>
                        </div>
                    `;
                });
                htmlOut += `</div>`;
            }

            if (individualRewards.length > 0) {
                htmlOut += `<div class="rewards-section-header"><span>👤 個人兌換獎品（常態展示）</span><span style="font-size:0.84rem; color:#64748b;">共 ${individualRewards.length} 項</span></div>`;
                htmlOut += `<div class="rewards-grid">`;
                individualRewards.forEach((item, iIdx) => {
                    const eligibleCount = pointsData.students.filter(s => (Number(s.stars) || 0) >= item.price).length;
                    const isLimited = Boolean(item.isLimited);
                    const curStock = Number(item.currentStock) || 0;
                    const maxStock = Number(item.maxStock) || 1;
                    const isSoldOut = isLimited && curStock <= 0;
                    const buyersText = formatBuyersPreview(item.buyers);

                    htmlOut += `
                        <div class="reward-card ${isSoldOut ? 'sold-out-card' : ''}">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                                <div style="font-weight:900; font-size:1.08rem; color:#1e293b;">${escapeHtml(item.name)}</div>
                                <span class="reward-price-tag">⭐ ${item.price}</span>
                            </div>
                            ${item.desc ? `<div style="font-size:0.84rem; color:#475569;">${escapeHtml(item.desc)}</div>` : ''}
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                                ${isLimited
                                    ? (isSoldOut
                                        ? `<span class="sold-out-stamp">🚫 已售罄（0 / ${maxStock}）</span>`
                                        : `<span style="background:#dbeafe; color:#1e40af; font-weight:900; font-size:0.8rem; padding:2px 8px; border-radius:6px;">🔥 限量剩餘：${curStock} / ${maxStock}</span>`)
                                    : `<span style="background:#f1f5f9; color:#475569; font-weight:bold; font-size:0.78rem; padding:2px 8px; border-radius:6px;">♾️ 不限數量</span>`
                                }
                                <span style="font-size:0.78rem; font-weight:bold; color:#15803d;">可換：${eligibleCount}人</span>
                            </div>
                            ${buyersText ? `<div style="font-size:0.78rem; color:#64748b; background:#f8fafc; padding:3px 7px; border-radius:6px; border:1px dashed #cbd5e1;">🧾 ${escapeHtml(buyersText)}</div>` : ''}
                            <div style="display:flex; justify-content:flex-end; gap:4px;">
                                <button type="button" class="btn btn-gray" style="padding:2px 6px; font-size:0.75rem;" ${iIdx === 0 ? 'disabled' : ''} onclick="moveRewardItem('${item.id}', 'left')" title="往前移">◀</button>
                                <button type="button" class="btn btn-gray" style="padding:2px 6px; font-size:0.75rem;" ${iIdx === individualRewards.length - 1 ? 'disabled' : ''} onclick="moveRewardItem('${item.id}', 'right')" title="往後移">▶</button>
                                <button type="button" class="btn btn-gray" style="padding:2px 7px; font-size:0.75rem; color:#2563eb;" onclick="openEditRewardModal('${item.id}')" title="修改獎品">✏️ 修改</button>
                                <button type="button" class="btn btn-gray" style="padding:2px 7px; font-size:0.75rem; color:#dc2626;" onclick="deleteRewardItem('${item.id}')" title="刪除獎品">✕</button>
                            </div>
                        </div>
                    `;
                });
                htmlOut += `</div>`;
            }

            container.innerHTML = htmlOut;
            return;
        }

        if (pointsData.students.length === 0) {
            container.innerHTML = topBarHtml + `<div style="text-align:center; padding:30px; color:#64748b; font-weight:bold;">請先匯入學生名單後再進行兌換！</div>`;
            return;
        }

        if (!selectedRedeemStudentId || !pointsData.students.some(s => s.id === selectedRedeemStudentId)) {
            selectedRedeemStudentId = pointsData.students[0].id;
        }
        const activeStu = pointsData.students.find(s => s.id === selectedRedeemStudentId);
        const stuStars = Number(activeStu.stars) || 0;

        const sidebarHtml = pointsData.students.map(s => {
            const st = Number(s.stars) || 0;
            const isAct = s.id === activeStu.id;
            return `
                <button type="button" class="redeem-stu-btn ${isAct ? 'active' : ''}" onclick="selectRedeemStudent('${s.id}')">
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(String(s.num))} ${escapeHtml(s.name)}</span>
                    <span style="font-size:0.84rem; color:${isAct ? '#fde047' : (st < 0 ? '#dc2626' : '#b45309')};">⭐${st}</span>
                </button>
            `;
        }).join('');

        let shelfCardsHtml = '';
        if (pointsData.rewards.length === 0) {
            shelfCardsHtml = `<div style="text-align:center; padding:40px; color:#64748b; font-weight:bold;">尚未建立任何獎品，請點擊上方新增或匯入獎品！</div>`;
        } else {
            const enrichedRewards = pointsData.rewards.map((item, origIdx) => {
                const isGroup = item.type === 'group';
                const contributors = Array.isArray(item.contributors) ? item.contributors : [];
                const alreadyJoined = isGroup && contributors.includes(activeStu.id);
                const isLimited = !isGroup && Boolean(item.isLimited);
                const curStock = Number(item.currentStock) || 0;
                const isSoldOut = isLimited && curStock <= 0;
                const enoughStars = stuStars >= item.price;
                const canRedeem = !alreadyJoined && !isSoldOut && enoughStars;
                return { item, origIdx, isGroup, contributors, alreadyJoined, isLimited, curStock, isSoldOut, enoughStars, canRedeem };
            });

            enrichedRewards.sort((a, b) => {
                if (a.canRedeem !== b.canRedeem) return a.canRedeem ? -1 : 1;
                return a.origIdx - b.origIdx;
            });

            shelfCardsHtml = `<div class="rewards-grid">` + enrichedRewards.map(entry => {
                const { item, isGroup, contributors, alreadyJoined, isLimited, curStock, isSoldOut, enoughStars, canRedeem } = entry;
                const buyersText = !isGroup ? formatBuyersPreview(item.buyers) : '';

                let btnText = `🎁 兌換產生票券 (-${item.price}⭐)`;
                let statusHint = '';
                if (alreadyJoined) {
                    btnText = '🔒 已出星參與';
                    statusHint = `<div style="font-size:0.8rem; color:#059669; font-weight:bold;">✅ ${escapeHtml(activeStu.name)} 已完成本項團體集氣</div>`;
                } else if (isSoldOut) {
                    btnText = '🚫 已售罄（請補貨）';
                    statusHint = `<div style="font-size:0.8rem; color:#dc2626; font-weight:bold;">庫存已歸零（0 / ${item.maxStock}）</div>`;
                } else if (!enoughStars) {
                    btnText = `🔒 星星不足 (差 ${item.price - stuStars}⭐)`;
                    statusHint = `<div style="font-size:0.8rem; color:#64748b; font-weight:bold;">目前持有 ${stuStars}⭐，需 ${item.price}⭐</div>`;
                } else if (isGroup) {
                    statusHint = `<div style="font-size:0.8rem; color:#1d4ed8; font-weight:bold;">👥 團體集氣進度：${contributors.length} / ${totalStudents} 人</div>`;
                } else if (isLimited) {
                    statusHint = `<div style="font-size:0.8rem; color:#1d4ed8; font-weight:bold;">🔥 限量剩餘：${curStock} / ${item.maxStock}</div>`;
                }

                const restockControls = isLimited ? `
                    <div style="display:flex; justify-content:space-between; align-items:center; background:#eff6ff; padding:4px 8px; border-radius:6px; border:1px dashed #93c5fd; font-size:0.78rem; font-weight:bold; color:#1e40af;">
                        <span>庫存管理 (${curStock}/${item.maxStock})：</span>
                        <div style="display:flex; gap:4px;">
                            <button type="button" class="btn btn-blue" style="padding:2px 7px; font-size:0.75rem;" onclick="restockSingleReward('${item.id}', 1)">+1</button>
                            <button type="button" class="btn btn-purple" style="padding:2px 7px; font-size:0.75rem;" onclick="restockSingleReward('${item.id}', null)">補滿</button>
                        </div>
                    </div>
                ` : '';

                return `
                    <div class="redeem-item-card ${canRedeem ? 'can-buy' : 'locked-item'}">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                            <div>
                                <span style="font-size:0.75rem; font-weight:900; padding:2px 6px; border-radius:5px; background:${isGroup ? '#dbeafe' : '#f1f5f9'}; color:${isGroup ? '#1e40af' : '#475569'};">
                                    ${isGroup ? '👥 團體集氣' : (isLimited ? '🔥 個人限量' : '👤 個人獎品')}
                                </span>
                                <div style="font-weight:900; font-size:1.05rem; color:#0f172a; margin-top:4px;">${escapeHtml(item.name)}</div>
                            </div>
                            <span class="reward-price-tag">⭐ ${item.price}</span>
                        </div>
                        ${item.desc ? `<div style="font-size:0.82rem; color:#475569;">${escapeHtml(item.desc)}</div>` : ''}
                        ${statusHint}
                        ${buyersText ? `<div style="font-size:0.76rem; color:#475569;">🧾 ${escapeHtml(buyersText)}</div>` : ''}
                        ${restockControls}
                        <button type="button" class="btn ${canRedeem ? 'btn-green' : 'btn-gray'}" style="width:100%; padding:7px;" ${canRedeem ? '' : 'disabled'} onclick="redeemRewardForStudent('${activeStu.id}', '${item.id}')">
                            ${btnText}
                        </button>
                    </div>
                `;
            }).join('') + `</div>`;
        }

        container.innerHTML = topBarHtml + `
            <div class="redeem-checkout-layout">
                <div class="redeem-student-sidebar">
                    <div style="font-weight:900; font-size:0.88rem; color:#475569; padding:2px 4px;">👤 選擇兌換學生：</div>
                    ${sidebarHtml}
                </div>
                <div class="redeem-shelf-area">
                    <div style="background:#ffffff; border:2px solid var(--primary-color); border-radius:12px; padding:10px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="background:var(--primary-color); color:#fff; font-weight:900; padding:3px 9px; border-radius:7px;">${escapeHtml(String(activeStu.num))}</span>
                            <span style="font-size:1.25rem; font-weight:900; color:#0f172a;">${escapeHtml(activeStu.name)}</span>
                            ${getTitleBadgeHtml(activeStu)}
                        </div>
                        <div style="font-size:1.2rem; font-weight:900; color:${stuStars < 0 ? '#dc2626' : '#b45309'};">
                            目前持有：⭐ ${stuStars} 顆
                        </div>
                    </div>
                    ${shelfCardsHtml}
                </div>
            </div>
        `;
    }

    function selectRedeemStudent(stuId) {
        selectedRedeemStudentId = stuId;
        renderRewardsShop();
    }

    function redeemRewardForStudent(stuId, rewardId) {
        if (!isStarAdminUnlocked) return;
        const stu = pointsData.students.find(s => s.id === stuId);
        const item = pointsData.rewards.find(r => r.id === rewardId);
        if (!stu || !item) return;

        ensureStudentExtendedFields(stu);
        const currentStars = Number(stu.stars) || 0;
        if (currentStars < item.price) {
            alert("❌ 該生星星數量不足！");
            return;
        }

        if (item.type === 'group') {
            if (!Array.isArray(item.contributors)) item.contributors = [];
            if (item.contributors.includes(stu.id)) {
                alert("該生已經參與過此團體獎品囉！");
                return;
            }
            if (!confirm(`確定讓【${stu.num}號 ${stu.name}】花費 ${item.price} 顆⭐ 參與團體獎品「${item.name}」嗎？`)) return;

            stu.stars = currentStars - item.price;
            stu.redeemCount = (stu.redeemCount || 0) + 1;
            item.contributors.push(stu.id);

            const unlockedTitles = evaluateAutoTitlesForAllStudents();
            savePointsData();
            renderRewardsShop();

            const validIds = new Set(pointsData.students.map(s => s.id));
            const validCount = item.contributors.filter(id => validIds.has(id)).length;
            const totalCount = pointsData.students.length;

            if (totalCount > 0 && validCount >= totalCount) {
                playWinnerTone();
                const mvpModal = document.getElementById('mvp-celebration-modal');
                document.getElementById('mvp-winners-display').innerText = `🎁 ${item.name}`;
                document.getElementById('mvp-score-subtitle').innerText = `🎉 全班 ${totalCount} 位同學全數出星達標（100%）！團體獎勵正式解鎖！` +
                    (unlockedTitles.length > 0 ? `\n🏅 同時解鎖稱號：${unlockedTitles.join('、')}` : '');
                document.getElementById('modal-overlay').style.display = 'block';
                mvpModal.style.display = 'flex';
            } else {
                playPointTone(true);
                let msg = `✅ 【${stu.num}號 ${stu.name}】已出星 ${item.price}⭐ 參與「${item.name}」！\n目前集氣進度：${validCount} / ${totalCount} 人`;
                if (unlockedTitles.length > 0) msg += `\n🎉 稱號解鎖：${unlockedTitles.join('、')}`;
                alert(msg);
            }
        } else {
            if (item.isLimited && (Number(item.currentStock) || 0) <= 0) {
                alert("❌ 此限量商品已售罄，請先補貨！");
                return;
            }
            if (!confirm(`確定讓【${stu.num}號 ${stu.name}】花費 ${item.price} 顆⭐ 兌換「${item.name}」嗎？\n（購買後將產生一張「待核銷票券」，實際使用時再至兌獎紀錄核銷）`)) return;

            stu.stars = currentStars - item.price;
            stu.redeemCount = (stu.redeemCount || 0) + 1;

            if (item.isLimited) {
                item.currentStock = Math.max(0, (Number(item.currentStock) || 0) - 1);
            }
            if (!Array.isArray(item.buyers)) item.buyers = [];
            item.buyers.push({ id: stu.id, num: stu.num, name: stu.name });

            const now = new Date(Date.now() + timeOffset);
            const ticketCode = String(pointsData.vouchers.length + 1).padStart(3, '0');
            pointsData.vouchers.push({
                id: `vch_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                code: ticketCode,
                studentId: stu.id,
                studentNum: stu.num,
                studentName: stu.name,
                rewardId: item.id,
                rewardName: item.name,
                price: item.price,
                boughtAt: formatDateTimeShort(now),
                status: 'pending',
                usedAt: ''
            });

            const unlockedTitles = evaluateAutoTitlesForAllStudents();
            savePointsData();
            playPointTone(true);
            renderRewardsShop();

            let msg = `🎟️ 兌換成功！已產生票券 #${ticketCode}（待核銷）\n【${stu.num}號 ${stu.name}】購買「${item.name}」，剩餘 ${stu.stars} 顆⭐。`;
            if (unlockedTitles.length > 0) msg += `\n🎉 稱號解鎖：${unlockedTitles.join('、')}`;
            alert(msg);
        }
    }

    function inspectGroupContributors(rewardId) {
        const item = pointsData.rewards.find(r => r.id === rewardId);
        if (!item) return;
        const contribs = new Set(Array.isArray(item.contributors) ? item.contributors : []);
        const doneStudents = pointsData.students.filter(s => contribs.has(s.id));
        const pendingStudents = pointsData.students.filter(s => !contribs.has(s.id));
        const total = pointsData.students.length;
        const pct = total > 0 ? Math.min(100, Math.round((doneStudents.length / total) * 100)) : 0;

        document.getElementById('gc-reward-id').value = item.id;
        document.getElementById('gc-modal-title').innerText = `👥 團體獎品【${item.name}】參與明細`;
        document.getElementById('gc-summary-bar').innerText = `每人需出星 ⭐ ${item.price} ｜ 目前集氣進度：${doneStudents.length} / ${total} 人（${pct}%）`;

        document.getElementById('gc-done-header').innerText = `✅ 已出星參與 (${doneStudents.length}人)`;
        document.getElementById('gc-done-list').innerHTML = doneStudents.length === 0
            ? `<span style="color:#64748b; font-size:0.86rem;">尚無同學出星</span>`
            : doneStudents.map(s => `<span style="background:#dcfce7; border:1px solid #86efac; color:#166534; font-weight:bold; font-size:0.86rem; padding:4px 9px; border-radius:7px;">${escapeHtml(String(s.num))}號 ${escapeHtml(s.name)}</span>`).join('');

        document.getElementById('gc-pending-header').innerText = `⏳ 尚未出星 (${pendingStudents.length}人)`;
        document.getElementById('gc-pending-list').innerHTML = pendingStudents.length === 0
            ? `<span style="color:#15803d; font-weight:bold; font-size:0.88rem;">🎉 全班皆已完成出星！</span>`
            : pendingStudents.map(s => {
                const st = Number(s.stars) || 0;
                const enough = st >= item.price;
                return `<span style="background:#ffffff; border:1px solid ${enough ? '#f59e0b' : '#cbd5e1'}; color:${enough ? '#92400e' : '#64748b'}; font-weight:bold; font-size:0.86rem; padding:4px 9px; border-radius:7px;">${escapeHtml(String(s.num))}號 ${escapeHtml(s.name)} <small>(⭐${st})</small></span>`;
            }).join('');

        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('group-contrib-modal').style.display = 'flex';
    }

    function closeGroupContribModal() {
        const m = document.getElementById('group-contrib-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function resetGroupContribFromModal() {
        const rewardId = document.getElementById('gc-reward-id').value;
        const item = pointsData.rewards.find(r => r.id === rewardId);
        if (!item) return;
        if (!confirm(`確定要重置【${item.name}】的集氣進度，開啟新一輪集氣嗎？`)) return;
        item.contributors = [];
        savePointsData();
        inspectGroupContributors(rewardId);
        renderRewardsShop();
    }

    function deleteRewardItem(rewardId) {
        if (!confirm("確定要刪除此獎品項目嗎？")) return;
        pointsData.rewards = pointsData.rewards.filter(r => r.id !== rewardId);
        savePointsData();
        renderRewardsShop();
    }

    function openSingleRewardModal() {
        document.getElementById('sr-edit-id').value = '';
        document.getElementById('sr-modal-title').innerText = '➕ 新增獎品項目';
        document.getElementById('sr-submit-btn').innerText = '✅ 新增獎品';
        document.getElementById('sr-item-name').value = '';
        document.getElementById('sr-item-price').value = 10;
        document.getElementById('sr-item-type').value = 'individual';
        document.getElementById('sr-is-limited').checked = false;
        document.getElementById('sr-max-stock').value = 3;
        document.getElementById('sr-cur-stock').value = 3;
        document.getElementById('sr-item-desc').value = '';
        onRewardTypeSelectChange();
        onRewardLimitedToggle();
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('single-reward-modal').style.display = 'flex';
        document.getElementById('sr-item-name').focus();
    }

    function openEditRewardModal(rewardId) {
        const item = pointsData.rewards.find(r => r.id === rewardId);
        if (!item) return;
        document.getElementById('sr-edit-id').value = item.id;
        document.getElementById('sr-modal-title').innerText = '✏️ 修改獎品內容';
        document.getElementById('sr-submit-btn').innerText = '💾 儲存修改';
        document.getElementById('sr-item-name').value = item.name || '';
        document.getElementById('sr-item-price').value = item.price || 1;
        document.getElementById('sr-item-type').value = item.type === 'group' ? 'group' : 'individual';
        document.getElementById('sr-is-limited').checked = Boolean(item.isLimited);
        document.getElementById('sr-max-stock').value = item.maxStock || 3;
        document.getElementById('sr-cur-stock').value = (typeof item.currentStock === 'number') ? item.currentStock : (item.maxStock || 3);
        document.getElementById('sr-item-desc').value = item.desc || '';
        onRewardTypeSelectChange();
        onRewardLimitedToggle();
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('single-reward-modal').style.display = 'flex';
        document.getElementById('sr-item-name').focus();
    }

    function closeSingleRewardModal() {
        const m = document.getElementById('single-reward-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function saveSingleReward() {
        const editId = document.getElementById('sr-edit-id').value;
        const name = document.getElementById('sr-item-name').value.trim();
        const price = Math.max(1, parseInt(document.getElementById('sr-item-price').value, 10) || 1);
        const type = document.getElementById('sr-item-type').value;
        const isLimited = (type === 'individual') && document.getElementById('sr-is-limited').checked;
        const maxStock = Math.max(1, parseInt(document.getElementById('sr-max-stock').value, 10) || 1);
        const curStock = Math.max(0, parseInt(document.getElementById('sr-cur-stock').value, 10) || 0);
        const desc = document.getElementById('sr-item-desc').value.trim();
        if (!name) {
            alert("請輸入獎品名稱！");
            return;
        }

        if (editId) {
            const existing = pointsData.rewards.find(r => r.id === editId);
            if (existing) {
                existing.name = name;
                existing.price = price;
                existing.type = type;
                existing.isLimited = isLimited;
                existing.maxStock = maxStock;
                existing.currentStock = curStock;
                existing.desc = desc;
                if (!Array.isArray(existing.contributors)) existing.contributors = [];
                if (!Array.isArray(existing.buyers)) existing.buyers = [];
            }
        } else {
            pointsData.rewards.push({
                id: `rew_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                name,
                price,
                type,
                isLimited,
                maxStock,
                currentStock: isLimited ? maxStock : 0,
                desc,
                contributors: [],
                buyers: []
            });
        }
        savePointsData();
        closeSingleRewardModal();
        renderRewardsShop();
        playWinnerTone();
    }

    function openRewardsImportModal() {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('rewards-import-modal').style.display = 'flex';
        const ta = document.getElementById('rewards-paste-textarea');
        if (ta) { ta.value = ''; ta.focus(); }
    }

    function closeRewardsImportModal() {
        const m = document.getElementById('rewards-import-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function executeRewardsImport() {
        const raw = document.getElementById('rewards-paste-textarea').value;
        const overwrite = document.getElementById('rewards-overwrite-chk').checked;
        const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) {
            alert("請先貼上獎品清單！");
            return;
        }

        const imported = [];
        lines.forEach((line, idx) => {
            if (/^(獎品|商品|名稱)\s*(星星|價格|所需)/.test(line)) return;
            const parts = line.includes('\t')
                ? line.split('\t').map(p => p.trim()).filter(Boolean)
                : line.split(/\s+/);
            if (parts.length < 2) return;

            const name = parts[0];
            const priceNum = parseInt(parts[1].replace(/[^\d]/g, ''), 10);
            if (!name || isNaN(priceNum) || priceNum <= 0) return;

            const restParts = parts.slice(2);
            const restText = restParts.join(' ');
            const isGroup = /團體|全班|共同/.test(restText);

            let isLimited = false;
            let maxStock = 5;
            let descParts = [];

            if (!isGroup && restParts.length > 0) {
                restParts.forEach(p => {
                    if (/^\d+$/.test(p) && parseInt(p, 10) > 0 && !isLimited) {
                        isLimited = true;
                        maxStock = parseInt(p, 10);
                    } else {
                        descParts.push(p);
                    }
                });
            } else {
                descParts = [restText.replace(/團體|全班|共同/g, '').trim()];
            }

            imported.push({
                id: `rew_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
                name,
                price: priceNum,
                type: isGroup ? 'group' : 'individual',
                isLimited,
                maxStock,
                currentStock: isLimited ? maxStock : 0,
                desc: descParts.join(' ').trim(),
                contributors: [],
                buyers: []
            });
        });

        if (imported.length === 0) {
            alert("未能辨識出有效獎品，請確認格式為「獎品名稱 [Tab] 星星數量」！\n範例：免寫作業一次\t10");
            return;
        }

        if (overwrite) {
            pointsData.rewards = imported;
        } else {
            pointsData.rewards = pointsData.rewards.concat(imported);
        }

        savePointsData();
        closeRewardsImportModal();
        renderRewardsShop();
        playWinnerTone();
        alert(`✅ 成功匯入 ${imported.length} 項獎品！`);
    }

    /* =========================================================================
       💰 星星理財投資系統（A 星星定存銀行 ＋ B 班級主題基金 ＋ C 班級幸運樂透）
       ========================================================================= */
    let currentFinanceSubTab = 'deposit';

    function switchFinanceSubTab(tab) {
        currentFinanceSubTab = tab;
        renderFinanceSystem();
    }

    function computeDepositUnlockTimestamp(nowMs, days) {
        const base = new Date(nowMs);
        const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 8, 0, 0, 0);
        return target.getTime();
    }

    function formatTimestampDateTime(ts) {
        const d = new Date(ts);
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return `${m}/${day} ${hh}:${mm}`;
    }

    function renderFinanceSystem() {
        const container = document.getElementById('pts-finance-container');
        if (!container) return;

        const nowMs = Date.now() + timeOffset;
        const maturedCount = pointsData.deposits.filter(d => nowMs >= d.unlockAt).length;

        const subTabsHtml = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div class="fin-subtabs" style="flex:1;">
                    <button type="button" class="fin-subtab-btn ${currentFinanceSubTab === 'deposit' ? 'active' : ''}" onclick="switchFinanceSubTab('deposit')">
                        🏦 A. 星星定存銀行 ${maturedCount > 0 ? `<span style="background:#10b981; color:#fff; padding:1px 6px; border-radius:999px; font-size:0.75rem;">${maturedCount} 到期</span>` : ''}
                    </button>
                    <button type="button" class="fin-subtab-btn ${currentFinanceSubTab === 'funds' ? 'active' : ''}" onclick="switchFinanceSubTab('funds')">
                        📈 B. 班級主題基金 (${pointsData.funds.length})
                    </button>
                    <button type="button" class="fin-subtab-btn ${currentFinanceSubTab === 'lottery' ? 'active' : ''}" onclick="switchFinanceSubTab('lottery')">
                        🎰 C. 班級幸運樂透
                    </button>
                </div>
                <span style="font-size:0.84rem; font-weight:bold; color:${isStarAdminUnlocked ? '#15803d' : '#64748b'};">
                    ${isStarAdminUnlocked ? '🔓 教師已登入（可新增方案／結算／開獎）' : '🔒 學生操作模式（設定與開獎需右上角教師登入）'}
                </span>
            </div>
        `;

        if (currentFinanceSubTab === 'deposit') {
            container.innerHTML = subTabsHtml + buildDepositTabHtml(nowMs);
            updateDepositPreview();
        } else if (currentFinanceSubTab === 'funds') {
            container.innerHTML = subTabsHtml + buildFundsTabHtml();
        } else {
            container.innerHTML = subTabsHtml + buildLotteryTabHtml();
        }
    }

    /* --- 方案 A：星星定存銀行 --- */
    function buildDepositTabHtml(nowMs) {
        const stuOptions = pointsData.students.map(s => `<option value="${s.id}">${escapeHtml(String(s.num))}號 ${escapeHtml(s.name)}（持有 ⭐${Number(s.stars) || 0}）</option>`).join('');
        const planOptions = pointsData.depositPlans.map(p => `<option value="${p.id}">${escapeHtml(p.name)}（存 ${p.days} 天 ｜ 利率 +${p.rate}%）</option>`).join('');

        const adminPlanHtml = isStarAdminUnlocked ? `
            <div class="fin-box" style="background:#fffbeb; border-color:#f59e0b;">
                <div style="font-weight:900; color:#92400e; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <span>⚙️ 教師定存方案設定（登入專屬）</span>
                    <span style="font-size:0.8rem; font-weight:normal;">💡 測試時可點擊下方契約的「⚡ 測試立即到期」直接驗證領息！</span>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                    <input type="text" id="dp-new-name" placeholder="方案名稱 (如: 3天衝刺存)" style="flex:1.2; min-width:130px; padding:6px 10px; border:1.5px solid #cbd5e1; border-radius:7px; font-weight:bold;">
                    <label style="font-size:0.88rem; font-weight:bold;">天數：<input type="number" id="dp-new-days" value="3" min="1" max="60" style="width:55px; padding:6px; border:1.5px solid #cbd5e1; border-radius:7px; text-align:center; font-weight:bold;"> 天</label>
                    <label style="font-size:0.88rem; font-weight:bold;">利率：<input type="number" id="dp-new-rate" value="15" min="1" max="500" style="width:60px; padding:6px; border:1.5px solid #cbd5e1; border-radius:7px; text-align:center; font-weight:bold;"> %</label>
                    <button type="button" class="btn btn-orange" style="padding:6px 14px;" onclick="addDepositPlan()">➕ 新增方案</button>
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    ${pointsData.depositPlans.map(p => `
                        <span style="background:#ffffff; border:1px solid #f59e0b; padding:4px 10px; border-radius:999px; font-size:0.84rem; font-weight:bold; color:#78350f; display:inline-flex; align-items:center; gap:6px;">
                            ${escapeHtml(p.name)}（${p.days}天 / +${p.rate}%）
                            <button type="button" onclick="deleteDepositPlan('${p.id}')" style="border:none; background:none; color:#dc2626; font-weight:900; cursor:pointer; padding:0;">✕</button>
                        </span>
                    `).join('')}
                </div>
            </div>
        ` : '';

        const signFormHtml = `
            <div class="fin-box" style="border-color:#93c5fd; background:linear-gradient(145deg, #ffffff 0%, #eff6ff 100%);">
                <div style="font-weight:900; font-size:1.05rem; color:#1e3a8a;">📝 簽訂星星定存契約（到期日早上 08:00 開放領回本金＋利息）</div>
                ${pointsData.students.length === 0 || pointsData.depositPlans.length === 0
                    ? `<div style="color:#64748b; font-weight:bold;">請先建立學生名單與定存方案！</div>`
                    : `
                    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                        <select id="dp-sign-stu" onchange="updateDepositPreview()" style="flex:1.2; min-width:160px; padding:8px; border:1.5px solid #cbd5e1; border-radius:8px; font-weight:bold;">${stuOptions}</select>
                        <select id="dp-sign-plan" onchange="updateDepositPreview()" style="flex:1.3; min-width:180px; padding:8px; border:1.5px solid #cbd5e1; border-radius:8px; font-weight:bold;">${planOptions}</select>
                        <div style="display:flex; align-items:center; gap:5px; font-weight:bold;">
                            <span>存入：</span>
                            <input type="number" id="dp-sign-amount" value="10" min="1" max="999" oninput="updateDepositPreview()" style="width:72px; padding:8px; border:1.5px solid #3b82f6; border-radius:8px; font-weight:900; text-align:center; font-size:1rem;">
                            <span>顆⭐</span>
                        </div>
                        <button type="button" class="btn btn-blue" style="padding:8px 18px; font-size:0.95rem;" onclick="signDepositContract()">✍️ 簽訂契約</button>
                    </div>
                    <div id="dp-sign-preview-box" style="background:#ffffff; border:1px dashed #3b82f6; border-radius:8px; padding:8px 12px; font-size:0.9rem; font-weight:bold; color:#1e40af;"></div>
                `}
            </div>
        `;

        const contractsHtml = pointsData.deposits.length === 0
            ? `<div style="text-align:center; padding:24px; color:#64748b; font-weight:bold;">目前尚無進行中的定存契約</div>`
            : pointsData.deposits.map(c => {
                const isMatured = nowMs >= c.unlockAt;
                const totalReturn = c.principal + c.interest;
                return `
                    <div class="fin-contract-card ${isMatured ? 'matured' : ''}">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span class="pts-stu-num">${escapeHtml(String(c.studentNum))}</span>
                            <span style="font-weight:900; font-size:1.05rem; color:#0f172a;">${escapeHtml(c.studentName)}</span>
                            <span style="background:#dbeafe; color:#1e40af; padding:2px 8px; border-radius:6px; font-size:0.82rem; font-weight:bold;">${escapeHtml(c.planName)} (${c.days}天 / +${c.rate}%)</span>
                            <span style="font-weight:900; color:#b45309;">本金 ⭐${c.principal} ➔ 到期可領 ⭐${totalReturn} (+${c.interest}⭐)</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="font-size:0.84rem; font-weight:bold; color:${isMatured ? '#059669' : '#475569'};">
                                ${isMatured ? `✅ 已於 ${formatTimestampDateTime(c.unlockAt)} 到期！` : `⏳ 到期解鎖：${formatTimestampDateTime(c.unlockAt)}`}
                            </span>
                            ${isMatured
                                ? `<button type="button" class="btn btn-green" style="padding:6px 14px;" onclick="claimMaturedDeposit('${c.id}')">🎉 領取本金＋利息 (⭐${totalReturn})</button>`
                                : `
                                    ${isStarAdminUnlocked ? `<button type="button" class="btn btn-purple" style="padding:4px 9px; font-size:0.78rem;" onclick="fastForwardDepositForTest('${c.id}')" title="測試用：將到期時間調為現在">⚡ 測試立即到期</button>` : ''}
                                    <button type="button" class="btn btn-gray" style="padding:5px 10px; font-size:0.82rem; color:#dc2626;" onclick="cancelDepositEarly('${c.id}')">提前解約 (僅退本金 ⭐${c.principal})</button>
                                  `
                            }
                        </div>
                    </div>
                `;
            }).join('');

        return `
            ${adminPlanHtml}
            ${signFormHtml}
            <div class="fin-box">
                <div style="font-weight:900; color:var(--primary-color); font-size:1rem;">📜 當前持續的定存契約（共 ${pointsData.deposits.length} 筆）</div>
                <div style="display:flex; flex-direction:column; gap:8px;">${contractsHtml}</div>
            </div>
        `;
    }

    function updateDepositPreview() {
        const previewEl = document.getElementById('dp-sign-preview-box');
        const planSel = document.getElementById('dp-sign-plan');
        const amtInp = document.getElementById('dp-sign-amount');
        if (!previewEl || !planSel || !amtInp) return;

        const plan = pointsData.depositPlans.find(p => p.id === planSel.value);
        const amount = Math.max(1, parseInt(amtInp.value, 10) || 1);
        if (!plan) return;

        const rateDecimal = plan.rate / 100;
        const interest = Math.floor(amount * rateDecimal);
        const total = amount + interest;
        const unlockTs = computeDepositUnlockTimestamp(Date.now() + timeOffset, plan.days);

        const nextInterest = interest + 1;
        const neededPrincipal = Math.ceil(nextInterest / rateDecimal);
        const extraStarsNeeded = Math.max(0, neededPrincipal - amount);

        let tipHtml = '';
        if (extraStarsNeeded > 0 && extraStarsNeeded <= 30) {
            tipHtml = `<span style="color:#d97706; margin-left:8px;">💡 小提示：再多加存 <strong>${extraStarsNeeded} 顆</strong>星星（存滿 ${neededPrincipal} 顆），到期就能多領 <strong>1 顆</strong>利息（共領 ${neededPrincipal + nextInterest} 顆）！</span>`;
        }

        previewEl.innerHTML = `
            📅 到期時間：<strong>${formatTimestampDateTime(unlockTs)}</strong> ｜ 
            預估利息：<strong style="color:#16a34a;">+${interest} 顆⭐</strong>（到期共領 <strong>${total} 顆⭐</strong>）
            ${tipHtml}
        `;
    }

    function addDepositPlan() {
        if (!isStarAdminUnlocked) return;
        const name = document.getElementById('dp-new-name').value.trim();
        const days = Math.max(1, parseInt(document.getElementById('dp-new-days').value, 10) || 1);
        const rate = Math.max(1, parseInt(document.getElementById('dp-new-rate').value, 10) || 1);
        if (!name) { alert("請輸入定存方案名稱！"); return; }
        pointsData.depositPlans.push({
            id: `dp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            name, days, rate
        });
        savePointsData();
        renderFinanceSystem();
        playPointTone(true);
    }

    function deleteDepositPlan(planId) {
        if (!isStarAdminUnlocked) return;
        pointsData.depositPlans = pointsData.depositPlans.filter(p => p.id !== planId);
        savePointsData();
        renderFinanceSystem();
    }

    function signDepositContract() {
        const stuId = document.getElementById('dp-sign-stu').value;
        const planId = document.getElementById('dp-sign-plan').value;
        const amount = Math.max(1, parseInt(document.getElementById('dp-sign-amount').value, 10) || 1);
        const stu = pointsData.students.find(s => s.id === stuId);
        const plan = pointsData.depositPlans.find(p => p.id === planId);
        if (!stu || !plan) return;

        const curStars = Number(stu.stars) || 0;
        if (curStars < amount) {
            alert(`❌ 【${stu.num}號 ${stu.name}】目前只有 ${curStars} 顆星星，不足以存入 ${amount} 顆！`);
            return;
        }

        const interest = Math.floor(amount * (plan.rate / 100));
        const nowMs = Date.now() + timeOffset;
        const unlockAt = computeDepositUnlockTimestamp(nowMs, plan.days);

        if (!confirm(`確定為【${stu.num}號 ${stu.name}】簽訂定存契約嗎？\n• 方案：${plan.name}（${plan.days} 天，利率 +${plan.rate}%）\n• 存入本金：${amount} 顆⭐（立即扣除）\n• 到期時間：${formatTimestampDateTime(unlockAt)}（可領回 ${amount + interest} 顆⭐）`)) return;

        stu.stars = curStars - amount;
        pointsData.deposits.push({
            id: `dep_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            studentId: stu.id,
            studentNum: stu.num,
            studentName: stu.name,
            planName: plan.name,
            days: plan.days,
            rate: plan.rate,
            principal: amount,
            interest,
            createdAt: nowMs,
            unlockAt
        });

        savePointsData();
        playPointTone(true);
        renderFinanceSystem();
    }

    function fastForwardDepositForTest(contractId) {
        if (!isStarAdminUnlocked) return;
        const c = pointsData.deposits.find(x => x.id === contractId);
        if (!c) return;
        c.unlockAt = (Date.now() + timeOffset) - 1000;
        savePointsData();
        playPointTone(true);
        renderFinanceSystem();
    }

    function claimMaturedDeposit(contractId) {
        const idx = pointsData.deposits.findIndex(x => x.id === contractId);
        if (idx === -1) return;
        const c = pointsData.deposits[idx];
        const stu = pointsData.students.find(s => s.id === c.studentId);
        const total = c.principal + c.interest;
        if (stu) {
            stu.stars = (Number(stu.stars) || 0) + total;
        }
        pointsData.deposits.splice(idx, 1);
        evaluateAutoTitlesForAllStudents();
        savePointsData();
        playWinnerTone();
        renderFinanceSystem();
        alert(`🎉 定存到期領取成功！【${c.studentNum}號 ${c.studentName}】領回本金 ${c.principal}⭐ ＋ 利息 ${c.interest}⭐ ＝ 共 ${total}⭐！`);
    }

    function cancelDepositEarly(contractId) {
        const idx = pointsData.deposits.findIndex(x => x.id === contractId);
        if (idx === -1) return;
        const c = pointsData.deposits[idx];
        if (!confirm(`⚠️ 尚未到達指定日期（${formatTimestampDateTime(c.unlockAt)}）！\n若現在提前解約，僅會歸還本金 ${c.principal} 顆⭐，不會發放任何利息。確定要解約嗎？`)) return;

        const stu = pointsData.students.find(s => s.id === c.studentId);
        if (stu) {
            stu.stars = (Number(stu.stars) || 0) + c.principal;
        }
        pointsData.deposits.splice(idx, 1);
        savePointsData();
        playPointTone(false);
        renderFinanceSystem();
        alert(`已提前解約，退還本金 ${c.principal} 顆⭐給【${c.studentNum}號 ${c.studentName}】。`);
    }

    /* --- 方案 B：班級主題基金 --- */
    function buildFundsTabHtml() {
        const adminCreateHtml = isStarAdminUnlocked ? `
            <div class="fin-box" style="background:#fffbeb; border-color:#f59e0b;">
                <div style="font-weight:900; color:#92400e;">⚙️ 教師開設新班級主題基金（登入專屬）</div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                    <input type="text" id="fn-new-name" placeholder="基金名稱 (如: 整潔秩序基金、全班百星ETF)" style="flex:1.4; min-width:170px; padding:6px 10px; border:1.5px solid #cbd5e1; border-radius:7px; font-weight:bold;">
                    <input type="text" id="fn-new-goal" placeholder="達標條件 (如: 3天內全班累計獲得100顆星)" style="flex:1.6; min-width:190px; padding:6px 10px; border:1.5px solid #cbd5e1; border-radius:7px; font-weight:bold;">
                </div>
                <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                    <label style="font-size:0.86rem; font-weight:bold;">每張價格：<input type="number" id="fn-new-price" value="2" min="1" max="100" style="width:52px; padding:5px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center; font-weight:bold;"> ⭐</label>
                    <label style="font-size:0.86rem; font-weight:bold; color:#15803d;">成功每張賺：<input type="number" id="fn-new-win" value="1" min="1" max="100" style="width:52px; padding:5px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center; font-weight:bold;"> ⭐</label>
                    <label style="font-size:0.86rem; font-weight:bold; color:#dc2626;">失敗每張賠：<input type="number" id="fn-new-lose" value="1" min="0" max="100" style="width:52px; padding:5px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center; font-weight:bold;"> ⭐</label>
                    <label style="font-size:0.86rem; font-weight:bold;">結算天數：<input type="number" id="fn-new-days" value="3" min="1" max="60" style="width:52px; padding:5px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center; font-weight:bold;"> 天</label>
                    <button type="button" class="btn btn-orange" style="padding:6px 14px;" onclick="createClassFund()">➕ 開設基金</button>
                </div>
            </div>
        ` : '';

        const stuOptions = pointsData.students.map(s => `<option value="${s.id}">${escapeHtml(String(s.num))}號 ${escapeHtml(s.name)}（⭐${Number(s.stars) || 0}）</option>`).join('');

        let fundsHtml = '';
        if (pointsData.funds.length === 0) {
            fundsHtml = `<div style="text-align:center; padding:30px; color:#64748b; font-weight:bold;">目前尚未開設任何班級基金（請由教師登入後開設）</div>`;
        } else {
            fundsHtml = `<div style="display:flex; flex-direction:column; gap:10px;">` + pointsData.funds.map(f => {
                const daysLeft = Math.max(0, getDaysDifference(f.endDate));
                const holdings = Array.isArray(f.holdings) ? f.holdings : [];
                const totalUnits = holdings.reduce((acc, h) => acc + (Number(h.units) || 0), 0);

                const holdersChips = holdings.length === 0
                    ? `<span style="color:#94a3b8; font-size:0.84rem;">尚無人申購，快來搶頭香！</span>`
                    : holdings.map(h => `
                        <span style="background:#eff6ff; border:1px solid #93c5fd; color:#1e3a8a; padding:3px 9px; border-radius:999px; font-size:0.83rem; font-weight:bold;">
                            ${escapeHtml(String(h.studentNum))}號 ${escapeHtml(h.studentName)}：<strong>${h.units} 張</strong> (本金 ${h.units * f.unitPrice}⭐)
                        </span>
                    `).join('');

                const adminSettleBtns = isStarAdminUnlocked ? `
                    <div style="display:flex; gap:6px; flex-wrap:wrap; padding-top:6px; border-top:1px dashed #cbd5e1; justify-content:flex-end;">
                        <button type="button" class="btn btn-green" style="padding:5px 12px; font-size:0.84rem;" onclick="settleClassFund('${f.id}', true)">🎉 結算：目標達成 (每張退本金 +${f.winDelta}⭐)</button>
                        <button type="button" class="btn btn-red" style="padding:5px 12px; font-size:0.84rem;" onclick="settleClassFund('${f.id}', false)">📉 結算：未達標 (每張退本金 -${f.loseDelta}⭐)</button>
                        <button type="button" class="btn btn-gray" style="padding:5px 9px; font-size:0.82rem;" onclick="deleteClassFund('${f.id}')" title="直接刪除">✕</button>
                    </div>
                ` : '';

                return `
                    <div class="fin-box" style="border-left:6px solid #3b82f6;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
                            <div>
                                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                    <span style="font-weight:900; font-size:1.12rem; color:#0f172a;">📈 ${escapeHtml(f.name)}</span>
                                    <span style="background:#fef3c7; color:#b45309; padding:2px 8px; border-radius:6px; font-size:0.82rem; font-weight:900;">每張 ⭐ ${f.unitPrice}</span>
                                    <span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:6px; font-size:0.82rem; font-weight:900;">成功 +${f.winDelta}⭐/張</span>
                                    <span style="background:#fee2e2; color:#dc2626; padding:2px 8px; border-radius:6px; font-size:0.82rem; font-weight:900;">失敗 -${f.loseDelta}⭐/張</span>
                                </div>
                                <div style="font-size:0.9rem; color:#334155; font-weight:bold; margin-top:4px;">🎯 達標條件：${escapeHtml(f.goalDesc || '達成班級約定目標')}</div>
                            </div>
                            <div style="text-align:right;">
                                <span style="background:#e0f2fe; color:#0369a1; padding:4px 10px; border-radius:8px; font-weight:900; font-size:0.86rem;">
                                    ⏳ 結算剩餘：${daysLeft} 天（${escapeHtml(f.endDate)}）
                                </span>
                                <div style="font-size:0.82rem; color:#475569; font-weight:bold; margin-top:4px;">累計申購：${holdings.length} 人 / 共 ${totalUnits} 張</div>
                            </div>
                        </div>

                        ${pointsData.students.length > 0 ? `
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; background:#f8fafc; padding:8px 10px; border-radius:8px; border:1px solid #e2e8f0;">
                                <select id="fn-buy-stu-${f.id}" style="flex:1.2; min-width:150px; padding:6px; border:1.5px solid #cbd5e1; border-radius:6px; font-weight:bold;">${stuOptions}</select>
                                <label style="font-size:0.88rem; font-weight:bold;">申購張數：<input type="number" id="fn-buy-units-${f.id}" value="1" min="1" max="50" style="width:55px; padding:6px; border:1.5px solid #3b82f6; border-radius:6px; text-align:center; font-weight:900;"> 張</label>
                                <button type="button" class="btn btn-blue" style="padding:6px 14px;" onclick="buyClassFundUnits('${f.id}')">🛒 申購基金</button>
                            </div>
                        ` : ''}

                        <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                            <span style="font-size:0.82rem; font-weight:bold; color:#475569;">👥 當前股東明細：</span>
                            ${holdersChips}
                        </div>
                        ${adminSettleBtns}
                    </div>
                `;
            }).join('') + `</div>`;
        }

        return adminCreateHtml + fundsHtml;
    }

    function createClassFund() {
        if (!isStarAdminUnlocked) return;
        const name = document.getElementById('fn-new-name').value.trim();
        const goalDesc = document.getElementById('fn-new-goal').value.trim();
        const unitPrice = Math.max(1, parseInt(document.getElementById('fn-new-price').value, 10) || 1);
        const winDelta = Math.max(1, parseInt(document.getElementById('fn-new-win').value, 10) || 1);
        const loseDelta = Math.max(0, parseInt(document.getElementById('fn-new-lose').value, 10) || 0);
        const days = Math.max(1, parseInt(document.getElementById('fn-new-days').value, 10) || 1);

        if (!name) { alert("請輸入基金名稱！"); return; }
        const targetDate = new Date(Date.now() + timeOffset + days * 24 * 60 * 60 * 1000);
        const endDate = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;

        pointsData.funds.push({
            id: `fund_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            name,
            goalDesc,
            unitPrice,
            winDelta,
            loseDelta,
            endDate,
            holdings: []
        });
        savePointsData();
        renderFinanceSystem();
        playWinnerTone();
    }

    function buyClassFundUnits(fundId) {
        const f = pointsData.funds.find(x => x.id === fundId);
        if (!f) return;
        const stuId = document.getElementById(`fn-buy-stu-${fundId}`).value;
        const units = Math.max(1, parseInt(document.getElementById(`fn-buy-units-${fundId}`).value, 10) || 1);
        const stu = pointsData.students.find(s => s.id === stuId);
        if (!stu) return;

        const totalCost = units * f.unitPrice;
        const curStars = Number(stu.stars) || 0;
        if (curStars < totalCost) {
            alert(`❌ 【${stu.num}號 ${stu.name}】目前持有 ${curStars}⭐，購買 ${units} 張需 ${totalCost}⭐，星星不足！`);
            return;
        }

        if (!confirm(`確定讓【${stu.num}號 ${stu.name}】花費 ${totalCost} 顆⭐ 申購 ${units} 張「${f.name}」嗎？\n（結算成功可賺 +${units * f.winDelta}⭐，失敗則虧損 -${units * f.loseDelta}⭐）`)) return;

        stu.stars = curStars - totalCost;
        if (!Array.isArray(f.holdings)) f.holdings = [];
        const existing = f.holdings.find(h => h.studentId === stu.id);
        if (existing) {
            existing.units += units;
        } else {
            f.holdings.push({
                studentId: stu.id,
                studentNum: stu.num,
                studentName: stu.name,
                units
            });
        }

        savePointsData();
        playPointTone(true);
        renderFinanceSystem();
    }

    function settleClassFund(fundId, isSuccess) {
        if (!isStarAdminUnlocked) return;
        const idx = pointsData.funds.findIndex(x => x.id === fundId);
        if (idx === -1) return;
        const f = pointsData.funds[idx];
        const statusLabel = isSuccess ? `🎉 目標達成（每張退還本金 ${f.unitPrice}⭐ ＋ 賺 ${f.winDelta}⭐）` : `📉 未達標（每張退還本金 ${f.unitPrice}⭐ － 賠 ${f.loseDelta}⭐）`;

        if (!confirm(`確定要結算【${f.name}】嗎？\n結果：${statusLabel}\n確認後將自動發放／扣除所有股東星星並結束此檔基金。`)) return;

        const summaryLines = [];
        (f.holdings || []).forEach(h => {
            const stu = pointsData.students.find(s => s.id === h.studentId);
            const principal = h.units * f.unitPrice;
            const delta = isSuccess ? (h.units * f.winDelta) : -(h.units * f.loseDelta);
            const payout = Math.max(0, principal + delta);
            if (stu) {
                stu.stars = (Number(stu.stars) || 0) + payout;
            }
            summaryLines.push(`${h.studentNum}號 ${h.studentName}（${h.units}張）：領回 ${payout}⭐ (${delta >= 0 ? '+' + delta : delta}⭐)`);
        });

        pointsData.funds.splice(idx, 1);
        evaluateAutoTitlesForAllStudents();
        savePointsData();
        playWinnerTone();
        renderFinanceSystem();
        alert(`✅ 【${f.name}】結算完成！\n\n` + (summaryLines.length > 0 ? summaryLines.join('\n') : '本期無人申購'));
    }

    function deleteClassFund(fundId) {
        if (!isStarAdminUnlocked) return;
        if (!confirm("確定要直接刪除此檔基金嗎？（不會退還已申購的星星，若要退還請使用結算功能）")) return;
        pointsData.funds = pointsData.funds.filter(x => x.id !== fundId);
        savePointsData();
        renderFinanceSystem();
    }

    /* --- 方案 C：班級幸運樂透（支援多方案一鍵套用與自動補齊銘謝惠顧） --- */
    function ensureLotteryPresets() {
        const lot = pointsData.lottery;
        if (!Array.isArray(lot.presets) || lot.presets.length === 0) {
            lot.presets = JSON.parse(JSON.stringify(DEFAULT_LOTTERY_PRESETS));
        }
        return lot.presets;
    }

    function applyLotteryPreset(presetId) {
        if (!isStarAdminUnlocked) return;
        const lot = pointsData.lottery;
        const presets = ensureLotteryPresets();
        const target = presets.find(p => p.id === presetId);
        if (!target) return;

        if (lot.tickets && lot.tickets.length > 0 && !lot.isDrawn) {
            if (!confirm(`⚠️ 目前已有 ${lot.tickets.length} 位同學購買本張樂透券，套用新方案將保留已購名單並更新本期獎池與價格（不退補差額）。確定要套用【${target.presetName}】嗎？`)) {
                return;
            }
        } else if (lot.isDrawn) {
            if (!confirm(`套用【${target.presetName}】將同步開啟新一期樂透（清空上一期開獎紀錄），確定繼續嗎？`)) {
                return;
            }
            lot.tickets = [];
            lot.isDrawn = false;
        }

        lot.title = target.title;
        lot.ticketPrice = Number(target.ticketPrice) || 2;
        lot.totalTickets = Number(target.totalTickets) || 16;
        lot.prizes = JSON.parse(JSON.stringify(target.prizes || [])).map((p, idx) => ({
            id: `lp_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
            label: p.label,
            reward: Number(p.reward) || 0,
            count: Math.max(1, Number(p.count) || 1)
        }));

        savePointsData();
        playPointTone(true);
        renderFinanceSystem();
    }

    function saveCurrentLotteryAsPreset() {
        if (!isStarAdminUnlocked) return;
        const lot = pointsData.lottery;
        const presets = ensureLotteryPresets();
        const curTitle = document.getElementById('lot-cfg-title')?.value.trim() || lot.title || '自訂樂透方案';
        const curPrice = Math.max(1, parseInt(document.getElementById('lot-cfg-price')?.value, 10) || lot.ticketPrice || 2);
        const curTotal = Math.max(1, parseInt(document.getElementById('lot-cfg-total')?.value, 10) || lot.totalTickets || 16);

        const presetName = prompt('請輸入要儲存的樂透方案按鈕名稱（例如：考前超級樂透、段考加碼版）：', curTitle);
        if (presetName === null) return;
        const cleanName = presetName.trim();
        if (!cleanName) {
            alert('方案名稱不可為空！');
            return;
        }

        lot.title = curTitle;
        lot.ticketPrice = curPrice;
        lot.totalTickets = curTotal;

        const existingIdx = presets.findIndex(p => p.presetName === cleanName);
        const newPresetObj = {
            id: existingIdx >= 0 ? presets[existingIdx].id : `lpreset_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            presetName: cleanName,
            title: curTitle,
            ticketPrice: curPrice,
            totalTickets: curTotal,
            prizes: JSON.parse(JSON.stringify(lot.prizes || []))
        };

        if (existingIdx >= 0) {
            if (!confirm(`已存在名為「${cleanName}」的方案，是否覆蓋更新？`)) return;
            presets[existingIdx] = newPresetObj;
        } else {
            presets.push(newPresetObj);
        }

        savePointsData();
        playWinnerTone();
        renderFinanceSystem();
        alert(`✅ 已將目前設定儲存為【${cleanName}】！日後點擊按鈕即可一鍵套用。`);
    }

    function deleteLotteryPreset(presetId, e) {
        if (e) e.stopPropagation();
        if (!isStarAdminUnlocked) return;
        const presets = ensureLotteryPresets();
        const target = presets.find(p => p.id === presetId);
        if (!target) return;
        if (!confirm(`確定要刪除樂透方案【${target.presetName}】嗎？`)) return;
        pointsData.lottery.presets = presets.filter(p => p.id !== presetId);
        savePointsData();
        renderFinanceSystem();
    }

    function buildLotteryTabHtml() {
        const lot = pointsData.lottery;
        const presets = ensureLotteryPresets();
        const tickets = Array.isArray(lot.tickets) ? lot.tickets : [];
        const prizes = Array.isArray(lot.prizes) ? lot.prizes : [];
        const soldCount = tickets.length;
        const totalLimit = Math.max(1, Number(lot.totalTickets) || 16);
        const remainingTickets = Math.max(0, totalLimit - soldCount);
        const totalPrizeSlots = prizes.reduce((acc, p) => acc + (Number(p.count) || 0), 0);
        const autoConsolationCount = Math.max(0, totalLimit - totalPrizeSlots);
        const isOverQuota = totalPrizeSlots > totalLimit;

        const stuOptions = pointsData.students.map(s => {
            const bought = tickets.some(t => t.studentId === s.id);
            return `<option value="${s.id}" ${bought ? 'disabled' : ''}>${escapeHtml(String(s.num))}號 ${escapeHtml(s.name)}（⭐${Number(s.stars) || 0}）${bought ? ' [已購券]' : ''}</option>`;
        }).join('');

        const presetButtonsHtml = presets.map(pr => {
            const pWinTotal = (pr.prizes || []).filter(x => (Number(x.reward) || 0) > 0).reduce((s, x) => s + (Number(x.count) || 0), 0);
            return `
                <div style="display:inline-flex; align-items:center; background:#ffffff; border:1.5px solid #f59e0b; border-radius:9px; overflow:hidden; box-shadow:0 2px 4px rgba(0,0,0,0.05);">
                    <button type="button" onclick="applyLotteryPreset('${pr.id}')" style="border:none; background:transparent; padding:5px 10px; font-weight:900; font-size:0.84rem; color:#92400e; cursor:pointer; display:flex; align-items:center; gap:5px;" title="票價 ${pr.ticketPrice}⭐ ｜ 發行 ${pr.totalTickets} 張 ｜ 中獎名額 ${pWinTotal} 名">
                        <span>${escapeHtml(pr.presetName)}</span>
                        <span style="font-size:0.75rem; background:#fef3c7; padding:1px 6px; border-radius:999px; color:#b45309;">${pr.ticketPrice}⭐ / ${pWinTotal}獎</span>
                    </button>
                    <button type="button" onclick="deleteLotteryPreset('${pr.id}', event)" style="border:none; border-left:1px solid #fde68a; background:#fffbeb; color:#dc2626; font-weight:900; padding:5px 7px; cursor:pointer; font-size:0.78rem;" title="刪除此方案">✕</button>
                </div>
            `;
        }).join('');

        const poolStatusBadge = isOverQuota
            ? `<span style="background:#fee2e2; color:#dc2626; padding:3px 9px; border-radius:6px; font-size:0.82rem; font-weight:900;">⚠️ 獎項總名額 (${totalPrizeSlots}) 超過發行張數 (${totalLimit})，抽籤池將自動擴大為 ${totalPrizeSlots} 張！</span>`
            : (autoConsolationCount > 0
                ? `<span style="background:#e0f2fe; color:#0369a1; padding:3px 9px; border-radius:6px; font-size:0.82rem; font-weight:900;">ℹ️ 已設獎項 ${totalPrizeSlots} 名 ＋ 系統自動補齊「銘謝惠顧 (0⭐)」 ${autoConsolationCount} 名 ＝ 共 ${totalLimit} 張彩球</span>`
                : `<span style="background:#dcfce7; color:#15803d; padding:3px 9px; border-radius:6px; font-size:0.82rem; font-weight:900;">✅ 獎項名額剛好填滿全部 ${totalLimit} 張彩球（100% 有獎）！</span>`);

        const adminConfigHtml = isStarAdminUnlocked ? `
            <div class="fin-box" style="background:#fffbeb; border-color:#f59e0b;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <span style="font-weight:900; color:#92400e;">⚙️ 教師樂透獎池設定與開獎控制台（登入專屬）</span>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-purple" style="padding:6px 12px; font-size:0.85rem;" onclick="saveCurrentLotteryAsPreset()">💾 存為新方案</button>
                        ${!lot.isDrawn
                            ? `<button type="button" class="btn btn-orange" style="padding:6px 15px;" onclick="drawClassLottery()">🎲 立即公開開獎！</button>`
                            : `<button type="button" class="btn btn-blue" style="padding:6px 15px;" onclick="resetClassLotteryRound()">🔄 開啟新一期樂透</button>`
                        }
                    </div>
                </div>

                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; background:#fef3c7; padding:8px 10px; border-radius:9px; border:1px dashed #f59e0b;">
                    <span style="font-size:0.85rem; font-weight:900; color:#78350f;">⚡ 一鍵套用方案：</span>
                    ${presetButtonsHtml}
                </div>

                <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                    <label style="font-size:0.86rem; font-weight:bold;">期別名稱：<input type="text" id="lot-cfg-title" value="${escapeHtml(lot.title)}" style="width:170px; padding:5px 8px; border:1.5px solid #cbd5e1; border-radius:6px; font-weight:bold;"></label>
                    <label style="font-size:0.86rem; font-weight:bold;">每張票價：<input type="number" id="lot-cfg-price" value="${lot.ticketPrice}" min="1" max="50" style="width:55px; padding:5px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center; font-weight:bold;"> ⭐</label>
                    <label style="font-size:0.86rem; font-weight:bold;">總發行張數：<input type="number" id="lot-cfg-total" value="${lot.totalTickets}" min="1" max="100" style="width:60px; padding:5px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center; font-weight:bold;"> 張</label>
                    <button type="button" class="btn btn-green" style="padding:5px 12px; font-size:0.84rem;" onclick="saveLotteryBasicConfig()">💾 更新基本設定</button>
                </div>

                <div style="display:flex; flex-direction:column; gap:6px; background:#ffffff; padding:8px 10px; border-radius:8px; border:1px solid #fde68a;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                        <span style="font-size:0.84rem; font-weight:bold; color:#78350f;">獎項池明細：</span>
                        ${poolStatusBadge}
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                        ${prizes.map(p => `
                            <span style="background:#fef3c7; border:1px solid #f59e0b; padding:3px 9px; border-radius:999px; font-size:0.82rem; font-weight:bold; color:#92400e; display:inline-flex; align-items:center; gap:5px;">
                                ${escapeHtml(p.label)} × ${p.count}名
                                <button type="button" onclick="deleteLotteryPrizeTier('${p.id}')" style="border:none; background:none; color:#dc2626; font-weight:900; cursor:pointer; padding:0;">✕</button>
                            </span>
                        `).join('') || '<span style="font-size:0.82rem; color:#94a3b8;">（尚未新增獎項，所有彩球將預設為銘謝惠顧）</span>'}
                    </div>
                </div>

                <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                    <input type="text" id="lot-prize-label" placeholder="獎項名稱 (如: 超級特獎 +10⭐)" style="width:170px; padding:5px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.85rem;">
                    <label style="font-size:0.84rem; font-weight:bold;">獎金：<input type="number" id="lot-prize-reward" value="5" min="0" max="200" style="width:52px; padding:5px; border:1px solid #cbd5e1; border-radius:6px; text-align:center;"> ⭐</label>
                    <label style="font-size:0.84rem; font-weight:bold;">名額：<input type="number" id="lot-prize-count" value="1" min="1" max="100" style="width:52px; padding:5px; border:1px solid #cbd5e1; border-radius:6px; text-align:center;"> 名</label>
                    <button type="button" class="btn btn-blue" style="padding:5px 10px; font-size:0.82rem;" onclick="addLotteryPrizeTier()">➕ 加入獎項</button>
                </div>
            </div>
        ` : '';

        const displayPrizesList = [
            ...prizes.map(p => `${escapeHtml(p.label)} (${p.count}名)`),
            ...(autoConsolationCount > 0 ? [`銘謝惠顧 (自動補齊 ${autoConsolationCount} 名)`] : [])
        ];

        const buySectionHtml = `
            <div class="fin-box" style="border-color:#c084fc; background:linear-gradient(145deg, #ffffff 0%, #faf5ff 100%);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div style="font-weight:900; font-size:1.12rem; color:#581c87;">🎰 ${escapeHtml(lot.title)}（每張 ⭐ ${lot.ticketPrice}，每人限購 1 張）</div>
                    <span style="background:${remainingTickets > 0 ? '#f3e8ff' : '#fee2e2'}; color:${remainingTickets > 0 ? '#6b21a8' : '#dc2626'}; padding:4px 12px; border-radius:999px; font-weight:900; font-size:0.88rem;">
                        ${lot.isDrawn ? '🎉 本期已開獎' : (remainingTickets > 0 ? `🔥 剩餘名額：${remainingTickets} / ${totalLimit} 張` : '🚫 本期已售罄')}
                    </span>
                </div>
                <div style="font-size:0.86rem; color:#475569; font-weight:bold;">
                    🏆 本期彩球池（共 ${Math.max(totalLimit, totalPrizeSlots)} 顆）：${displayPrizesList.join(' ｜ ')}
                    <span style="color:#64748b; font-weight:normal;">（若未售罄，未抽出的獎項將保留不發放）</span>
                </div>
                ${!lot.isDrawn && remainingTickets > 0 && pointsData.students.length > 0 ? `
                    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                        <select id="lot-buy-stu" style="flex:1; min-width:180px; padding:8px; border:1.5px solid #cbd5e1; border-radius:8px; font-weight:bold;">${stuOptions}</select>
                        <button type="button" class="btn btn-purple" style="padding:8px 18px; font-size:0.95rem;" onclick="buyLotteryTicket()">🎟️ 購買幸運樂透 (-${lot.ticketPrice}⭐)</button>
                    </div>
                ` : ''}
            </div>
        `;

        const ticketsListHtml = tickets.length === 0
            ? `<div style="text-align:center; padding:24px; color:#64748b; font-weight:bold;">目前尚無同學購買本期樂透券</div>`
            : `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(195px, 1fr)); gap:8px;">` + tickets.map((t, i) => {
                const isWinner = lot.isDrawn && (Number(t.wonAmount) || 0) > 0;
                return `
                    <div style="background:${isWinner ? '#fef3c7' : '#f8fafc'}; border:1.5px solid ${isWinner ? '#f59e0b' : '#cbd5e1'}; border-radius:9px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <div style="font-size:0.76rem; font-weight:bold; color:#64748b;">票號 #${String(i + 1).padStart(2, '0')}</div>
                            <div style="font-weight:900; font-size:0.98rem; color:#0f172a;">${escapeHtml(String(t.studentNum))}號 ${escapeHtml(t.studentName)}</div>
                        </div>
                        <div style="text-align:right;">
                            ${lot.isDrawn
                                ? `<span style="font-weight:900; font-size:0.86rem; color:${isWinner ? '#d97706' : '#64748b'};">${escapeHtml(t.prizeLabel || '銘謝惠顧')}</span>`
                                : `<span style="background:#e0e7ff; color:#3730a3; padding:2px 7px; border-radius:6px; font-size:0.78rem; font-weight:bold;">待開獎</span>`
                            }
                        </div>
                    </div>
                `;
            }).join('') + `</div>`;

        return `
            ${adminConfigHtml}
            ${buySectionHtml}
            <div class="fin-box">
                <div style="font-weight:900; color:var(--primary-color);">🎫 本期購買名單與開獎結果（已售出 ${soldCount} / ${totalLimit} 張）</div>
                ${ticketsListHtml}
            </div>
        `;
    }

    function saveLotteryBasicConfig() {
        if (!isStarAdminUnlocked) return;
        const lot = pointsData.lottery;
        lot.title = document.getElementById('lot-cfg-title').value.trim() || '班級幸運樂透';
        lot.ticketPrice = Math.max(1, parseInt(document.getElementById('lot-cfg-price').value, 10) || 2);
        lot.totalTickets = Math.max(1, parseInt(document.getElementById('lot-cfg-total').value, 10) || 16);
        savePointsData();
        renderFinanceSystem();
        playPointTone(true);
    }

    function addLotteryPrizeTier() {
        if (!isStarAdminUnlocked) return;
        const label = document.getElementById('lot-prize-label').value.trim();
        const reward = Math.max(0, parseInt(document.getElementById('lot-prize-reward').value, 10) || 0);
        const count = Math.max(1, parseInt(document.getElementById('lot-prize-count').value, 10) || 1);
        if (!label) { alert("請輸入獎項名稱！"); return; }
        pointsData.lottery.prizes.push({
            id: `lp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            label, reward, count
        });
        savePointsData();
        renderFinanceSystem();
        playPointTone(true);
    }

    function deleteLotteryPrizeTier(tierId) {
        if (!isStarAdminUnlocked) return;
        pointsData.lottery.prizes = pointsData.lottery.prizes.filter(p => p.id !== tierId);
        savePointsData();
        renderFinanceSystem();
    }

    function buyLotteryTicket() {
        const lot = pointsData.lottery;
        if (lot.isDrawn) { alert("本期樂透已開獎，請等待教師開啟新一期！"); return; }
        if (lot.tickets.length >= lot.totalTickets) { alert("本期樂透已全數售罄！"); return; }

        const stuId = document.getElementById('lot-buy-stu').value;
        const stu = pointsData.students.find(s => s.id === stuId);
        if (!stu) return;

        if (lot.tickets.some(t => t.studentId === stu.id)) {
            alert("每人每期限購 1 張樂透券喔！");
            return;
        }
        const curStars = Number(stu.stars) || 0;
        if (curStars < lot.ticketPrice) {
            alert(`❌ 【${stu.num}號 ${stu.name}】只有 ${curStars}⭐，不足以購買樂透券（需 ${lot.ticketPrice}⭐）！`);
            return;
        }

        stu.stars = curStars - lot.ticketPrice;
        lot.tickets.push({
            studentId: stu.id,
            studentNum: stu.num,
            studentName: stu.name,
            prizeLabel: '',
            wonAmount: 0
        });
        savePointsData();
        playPointTone(true);
        renderFinanceSystem();
    }

    function drawClassLottery() {
        if (!isStarAdminUnlocked) return;
        const lot = pointsData.lottery;
        if (lot.isDrawn) return;
        if (lot.tickets.length === 0) {
            alert("目前尚無任何同學購買本期樂透，無法開獎！");
            return;
        }
        if (!confirm(`確定要立即進行【${lot.title}】公開開獎嗎？
（將從設定的獎項池中隨機抽出並分配給已購票的 ${lot.tickets.length} 位同學，未售出之名額對應獎項將不會分出）`)) return;

        const pool = [];
        lot.prizes.forEach(p => {
            for (let i = 0; i < (Number(p.count) || 0); i++) {
                pool.push({ label: p.label, reward: Number(p.reward) || 0 });
            }
        });
        while (pool.length < Math.max(lot.totalTickets, lot.tickets.length)) {
            pool.push({ label: '銘謝惠顧 (0⭐)', reward: 0 });
        }

        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }

        const winnersSummary = [];
        lot.tickets.forEach((t, idx) => {
            const drawn = pool[idx] || { label: '銘謝惠顧 (0⭐)', reward: 0 };
            t.prizeLabel = drawn.label;
            t.wonAmount = drawn.reward;
            if (drawn.reward > 0) {
                const stu = pointsData.students.find(s => s.id === t.studentId);
                if (stu) stu.stars = (Number(stu.stars) || 0) + drawn.reward;
                winnersSummary.push(`${t.studentNum}號 ${t.studentName}（${drawn.label}）`);
            }
        });

        lot.isDrawn = true;
        evaluateAutoTitlesForAllStudents();
        savePointsData();
        playWinnerTone();
        renderFinanceSystem();

        const mvpModal = document.getElementById('mvp-celebration-modal');
        document.getElementById('mvp-winners-display').innerText = winnersSummary.length > 0 ? winnersSummary.join('、') : '本期無人中獎';
        document.getElementById('mvp-score-subtitle').innerText = `🎰 【${lot.title}】開獎完畢！中獎獎金已自動匯入得獎同學戶頭！`;
        document.getElementById('modal-overlay').style.display = 'block';
        mvpModal.style.display = 'flex';
    }

    function resetClassLotteryRound() {
        if (!isStarAdminUnlocked) return;
        if (!confirm("確定要清空本期購買名單並開啟新一期樂透嗎？")) return;
        pointsData.lottery.tickets = [];
        pointsData.lottery.isDrawn = false;
        savePointsData();
        renderFinanceSystem();
    }

    /* =========================================================================
       🏆 榮譽榜（星星排行）與稱號系統
       ========================================================================= */
    function renderHonorAndTitles() {
        const container = document.getElementById('pts-honor-container');
        if (!container) return;

        // 左側：全班星星數量排行榜
        const sortedStudents = [...pointsData.students].sort((a, b) => {
            const diff = (Number(b.stars) || 0) - (Number(a.stars) || 0);
            if (diff !== 0) return diff;
            return (Number(a.num) || 0) - (Number(b.num) || 0);
        });

        let rankHtml = '';
        if (sortedStudents.length === 0) {
            rankHtml = `<div style="text-align:center; color:#94a3b8; padding:30px; font-weight:bold;">尚無學生名單</div>`;
        } else {
            let currentRank = 1;
            sortedStudents.forEach((stu, idx) => {
                ensureStudentExtendedFields(stu);
                const stars = Number(stu.stars) || 0;
                if (idx > 0 && stars < (Number(sortedStudents[idx - 1].stars) || 0)) {
                    currentRank = idx + 1;
                }
                let topClass = '';
                let medalStr = `#${currentRank}`;
                if (currentRank === 1 && stars > 0) { topClass = 'top-1'; medalStr = '🥇'; }
                else if (currentRank === 2 && stars > 0) { topClass = 'top-2'; medalStr = '🥈'; }
                else if (currentRank === 3 && stars > 0) { topClass = 'top-3'; medalStr = '🥉'; }

                rankHtml += `
                    <div class="rank-row-item ${topClass}">
                        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                            <span class="rank-medal">${medalStr}</span>
                            <span class="pts-stu-num">${escapeHtml(String(stu.num))}</span>
                            <span style="font-weight:900; font-size:1rem; color:#1e293b; white-space:nowrap;">${escapeHtml(stu.name)}</span>
                            ${getTitleBadgeHtml(stu)}
                        </div>
                        <span class="pts-star-pill ${stars < 0 ? 'negative' : ''}">⭐ ${stars}</span>
                    </div>
                `;
            });
        }

        // 右側：稱號成就庫與佩戴管理
        const condTypeLabels = {
            stars_reach: '累積星星',
            stars_below: '負星／墜星',
            mvp_streak: '連勝MVP',
            redeem_count: '兌換獎品',
            no_change_streak: '平穩無變',
            manual: '教師頒發'
        };
        let titlesHtml = '';
        if (pointsData.titles.length === 0) {
            titlesHtml = `<div style="text-align:center; color:#94a3b8; padding:30px; font-weight:bold;">尚未建立任何稱號，點擊上方「➕ 新增稱號」開始設計！</div>`;
        } else {
            const totalTitles = pointsData.titles.length;
            titlesHtml = pointsData.titles.map((tDef, idx) => {
                const holders = pointsData.students.filter(s => Array.isArray(s.titles) && s.titles.includes(tDef.id));
                const holdersChips = holders.length === 0
                    ? `<span style="font-size:0.82rem; color:#94a3b8;">尚無人獲得此稱號</span>`
                    : holders.map(h => {
                        const isEquipped = h.equippedTitle === tDef.id;
                        return `
                            <span class="title-holder-chip ${isEquipped ? 'equipped' : ''}" style="--title-color:${escapeHtml(tDef.color || '#6366f1')};" onclick="toggleEquipTitleForStudent('${h.id}', '${tDef.id}')" title="點擊切換是否佩戴顯示於卡片上">
                                ${isEquipped ? '✨佩戴中' : '點擊佩戴'}｜${escapeHtml(String(h.num))} ${escapeHtml(h.name)}
                            </span>
                        `;
                    }).join('');

                const rKey = tDef.rarity || 'custom';
                const rPreset = TITLE_RARITY_PRESETS[rKey] || TITLE_RARITY_PRESETS.custom;
                const typeTag = condTypeLabels[tDef.condType] || '其他條件';
                return `
                    <div class="title-def-card ${rPreset.cls || ''}" style="--title-color:${escapeHtml(tDef.color || rPreset.color)};">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <span style="font-size:1.35rem;">${escapeHtml(tDef.icon || '🏅')}</span>
                                <span style="font-weight:900; font-size:1.05rem; color:#0f172a;">${escapeHtml(tDef.name)}</span>
                                <span class="rarity-pill" style="background:${rPreset.badgeBg};">${rPreset.label}</span>
                                <span style="font-size:0.74rem; font-weight:bold; padding:2px 7px; border-radius:999px; background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;">${typeTag}</span>
                            </div>
                            <div style="display:flex; gap:4px; align-items:center;">
                                <button type="button" class="btn btn-gray" style="padding:3px 7px; font-size:0.78rem; ${idx === 0 ? 'opacity:0.4; cursor:not-allowed;' : ''}" ${idx === 0 ? 'disabled' : ''} onclick="moveTitleOrder(${idx}, -1)" title="上移順序">▲</button>
                                <button type="button" class="btn btn-gray" style="padding:3px 7px; font-size:0.78rem; ${idx === totalTitles - 1 ? 'opacity:0.4; cursor:not-allowed;' : ''}" ${idx === totalTitles - 1 ? 'disabled' : ''} onclick="moveTitleOrder(${idx}, 1)" title="下移順序">▼</button>
                                <button type="button" class="btn btn-blue" style="padding:3px 9px; font-size:0.8rem;" onclick="openTitleAssignModal('${tDef.id}')">🎖️ 頒發／管理</button>
                                <button type="button" class="btn btn-gray" style="padding:3px 7px; font-size:0.8rem; color:#dc2626;" onclick="deleteTitleDefinition('${tDef.id}')" title="刪除此稱號">✕</button>
                            </div>
                        </div>
                        <div style="font-size:0.84rem; color:#475569; font-weight:bold;">📜 獲得方式：${escapeHtml(tDef.desc || '教師頒發')}</div>
                        <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center; margin-top:2px;">
                            <span style="font-size:0.8rem; font-weight:bold; color:#64748b;">持有者 (${holders.length})：</span>
                            ${holdersChips}
                        </div>
                    </div>
                `;
            }).join('');
        }

        container.innerHTML = `
            <div class="honor-left-col">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:6px; border-bottom:2px solid #e2e8f0;">
                    <span style="font-weight:900; font-size:1.05rem; color:var(--primary-color);">📊 班級星星數量排行榜</span>
                    <span style="font-size:0.82rem; color:#64748b; font-weight:bold;">依持有星星數排序</span>
                </div>
                <div style="flex:1; overflow-y:auto; padding-right:2px;">
                    ${rankHtml}
                </div>
            </div>

            <div class="honor-right-col">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; padding-bottom:6px; border-bottom:2px solid #e2e8f0; gap:8px; flex-wrap:wrap;">
                    <span style="font-weight:900; font-size:1.05rem; color:var(--primary-color);">🏅 榮譽稱號圖鑑與佩戴設定</span>
                    <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                        <select id="title-sort-select" onchange="sortTitlesList(this.value)" style="padding:4px 8px; border:1.5px solid #cbd5e1; border-radius:8px; font-size:0.82rem; font-weight:bold; color:#334155; background:#f8fafc; cursor:pointer;" title="選擇排序方式並套用至成就列表">
                            <option value="">🔃 快速排序成就...</option>
                            <option value="type">📂 依條件類型排列（系列集中）</option>
                            <option value="name">🔤 依稱號名稱排列（A→Z / 筆畫）</option>
                            <option value="rarity_desc">💎 依稀有度由高到低（神話→普通）</option>
                            <option value="rarity_asc">🌱 依稀有度由低到高（普通→神話）</option>
                        </select>
                        <button type="button" class="btn btn-orange" style="padding:5px 11px; font-size:0.84rem;" onclick="openTitleCreatorModal()">➕ 新增稱號</button>
                    </div>
                </div>
                <div style="font-size:0.8rem; color:#64748b; margin-bottom:8px;">💡 點擊持有者姓名徽章可切換「佩戴／卸下」，佩戴後學生卡片與座位將同步產生專屬光暈特效！可使用 ▲/▼ 微調順序。</div>
                <div style="flex:1; overflow-y:auto; padding-right:2px;">
                    ${titlesHtml}
                </div>
            </div>
        `;
    }


    function selectTitleIcon(iconChar) {
        const inp = document.getElementById('tc-icon');
        if (inp) {
            inp.value = iconChar;
        }
    }

    function moveTitleOrder(idx, delta) {
        const targetIdx = idx + delta;
        if (idx < 0 || idx >= pointsData.titles.length) return;
        if (targetIdx < 0 || targetIdx >= pointsData.titles.length) return;
        const temp = pointsData.titles[idx];
        pointsData.titles[idx] = pointsData.titles[targetIdx];
        pointsData.titles[targetIdx] = temp;
        savePointsData();
        renderHonorAndTitles();
    }

    function sortTitlesList(mode) {
        if (!mode || !Array.isArray(pointsData.titles)) return;
        const rarityRank = { mythic: 5, legendary: 4, epic: 3, rare: 2, common: 1, custom: 0 };
        const typeOrder = { stars_reach: 1, mvp_streak: 2, redeem_count: 3, no_change_streak: 4, stars_below: 5, manual: 6 };

        if (mode === 'name') {
            pointsData.titles.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-Hant', { numeric: true }));
        } else if (mode === 'type') {
            pointsData.titles.sort((a, b) => {
                const ta = typeOrder[a.condType] || 99;
                const tb = typeOrder[b.condType] || 99;
                if (ta !== tb) return ta - tb;
                const va = Math.abs(Number(a.targetVal) || 0);
                const vb = Math.abs(Number(b.targetVal) || 0);
                if (va !== vb) return va - vb;
                return (a.name || '').localeCompare(b.name || '', 'zh-Hant', { numeric: true });
            });
        } else if (mode === 'rarity_desc') {
            pointsData.titles.sort((a, b) => {
                const ra = rarityRank[a.rarity] ?? 0;
                const rb = rarityRank[b.rarity] ?? 0;
                if (rb !== ra) return rb - ra;
                return (a.name || '').localeCompare(b.name || '', 'zh-Hant', { numeric: true });
            });
        } else if (mode === 'rarity_asc') {
            pointsData.titles.sort((a, b) => {
                const ra = rarityRank[a.rarity] ?? 0;
                const rb = rarityRank[b.rarity] ?? 0;
                if (ra !== rb) return ra - rb;
                return (a.name || '').localeCompare(b.name || '', 'zh-Hant', { numeric: true });
            });
        }

        savePointsData();
        renderHonorAndTitles();
    }

    function toggleEquipTitleForStudent(stuId, titleId) {
        const stu = pointsData.students.find(s => s.id === stuId);
        if (!stu) return;
        ensureStudentExtendedFields(stu);
        if (!stu.titles.includes(titleId)) return;

        stu.equippedTitle = (stu.equippedTitle === titleId) ? '' : titleId;
        savePointsData();
        playPointTone(true);
        renderHonorAndTitles();
    }

    function onTitleRarityChange() {
        const rarity = document.getElementById('tc-rarity').value;
        const preset = TITLE_RARITY_PRESETS[rarity];
        if (preset && rarity !== 'custom') {
            document.getElementById('tc-color').value = preset.color;
        }
    }

    function getSeriesTierRarity(index, total) {
        const order = ['common', 'rare', 'epic', 'legendary', 'mythic'];
        if (total <= 1) return 'rare';
        const ratio = index / (total - 1);
        const tierIdx = Math.min(order.length - 1, Math.round(ratio * (order.length - 1)));
        return order[tierIdx];
    }

    function onTitleSeriesToggle() {
        const isSeries = document.getElementById('tc-is-series').checked;
        const condType = document.getElementById('tc-cond-type').value;
        document.getElementById('tc-series-config').style.display = isSeries ? 'block' : 'none';
        document.getElementById('tc-single-rarity-row').style.display = isSeries ? 'none' : 'flex';
        document.getElementById('tc-target-row').style.display = (!isSeries && condType !== 'manual') ? 'block' : 'none';
        document.getElementById('tc-name-label').innerText = isSeries ? '系列主名稱（自動加上 #1、#2…）：' : '稱號名稱：';
        document.getElementById('tc-name').placeholder = isSeries ? '例如：摘星者（將自動建立 摘星者 #1、#2…）' : '例如：摘星達人 #4、三冠王';
        document.getElementById('tc-submit-btn').innerText = isSeries ? '✅ 一次加入系列稱號' : '✅ 建立稱號';
        if (isSeries) renderTitleSeriesInputs();
    }

    function renderTitleSeriesInputs() {
        const count = Math.min(10, Math.max(2, parseInt(document.getElementById('tc-series-count').value, 10) || 3));
        const condType = document.getElementById('tc-cond-type').value;
        const container = document.getElementById('tc-series-rows');
        const defaultStep = (condType === 'stars_reach' || condType === 'stars_below') ? 20 : 2;
        let rowsHtml = '';
        for (let i = 0; i < count; i++) {
            const rarityKey = getSeriesTierRarity(i, count);
            const preset = TITLE_RARITY_PRESETS[rarityKey];
            const defaultVal = defaultStep * (i + 1);
            const targetInputHtml = (condType === 'manual')
                ? `<span style="font-size:0.82rem; color:#64748b;">手動頒發</span>`
                : `<div style="display:flex; align-items:center; gap:4px;">
                       <span style="font-size:0.8rem; color:#475569;">目標 N：</span>
                       <input type="number" class="tc-series-val-input" data-idx="${i}" value="${defaultVal}" min="-9999" max="9999" style="width:74px; padding:4px 6px; border:1.5px solid #cbd5e1; border-radius:6px; font-weight:bold;">
                   </div>`;
            rowsHtml += `
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; background:#fff; padding:6px 10px; border-radius:8px; border:1px solid #e2e8f0;">
                    <div style="display:flex; align-items:center; gap:6px;">
                        <span style="font-weight:900; color:#0f172a;">#${i + 1}</span>
                        <span class="rarity-pill" style="background:${preset.badgeBg};">${preset.label}</span>
                    </div>
                    ${targetInputHtml}
                </div>
            `;
        }
        container.innerHTML = rowsHtml;
    }

    function openTitleCreatorModal() {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('title-creator-modal').style.display = 'flex';
        document.getElementById('tc-name').value = '';
        document.getElementById('tc-desc').value = '';
        document.getElementById('tc-rarity').value = 'rare';
        document.getElementById('tc-is-series').checked = false;
        document.getElementById('tc-series-count').value = 3;
        onTitleRarityChange();
        onTitleSeriesToggle();
        onTitleCondTypeChange();
        document.getElementById('tc-name').focus();
    }

    function closeTitleCreatorModal() {
        const m = document.getElementById('title-creator-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function onTitleCondTypeChange() {
        const type = document.getElementById('tc-cond-type').value;
        const isSeries = document.getElementById('tc-is-series').checked;
        const targetRow = document.getElementById('tc-target-row');
        if (targetRow) {
            targetRow.style.display = (!isSeries && type !== 'manual') ? 'block' : 'none';
        }
        if (isSeries) {
            renderTitleSeriesInputs();
        }
    }

    function buildAutoTitleDesc(condType, targetVal) {
        const autoDescMap = {
            mvp_streak: `連續 ${targetVal} 次結算獲得本節 MVP`,
            no_change_streak: `連續 ${targetVal} 次結算後，星星數量均未改變`,
            redeem_count: `累計成功兌換獎品達 ${targetVal} 次`,
            stars_reach: `持有星星數量達到 ${targetVal} 顆`,
            stars_below: `持有星星數量達到 -${Math.abs(targetVal)} 顆（或更低）`,
            manual: '教師特別頒發榮譽稱號'
        };
        return autoDescMap[condType] || '';
    }

    function createNewTitleDefinition() {
        const icon = document.getElementById('tc-icon').value.trim() || '🏅';
        const baseName = document.getElementById('tc-name').value.trim();
        const condType = document.getElementById('tc-cond-type').value;
        const customDesc = document.getElementById('tc-desc').value.trim();
        const isSeries = document.getElementById('tc-is-series').checked;

        if (!baseName) {
            alert("請輸入稱號名稱！");
            return;
        }

        if (isSeries) {
            const count = Math.min(10, Math.max(2, parseInt(document.getElementById('tc-series-count').value, 10) || 3));
            const valInputs = Array.from(document.querySelectorAll('.tc-series-val-input'));
            const now = Date.now();
            for (let i = 0; i < count; i++) {
                const rarity = getSeriesTierRarity(i, count);
                const preset = TITLE_RARITY_PRESETS[rarity] || TITLE_RARITY_PRESETS.rare;
                const rawSeriesVal = parseInt(valInputs[i]?.value, 10) || (i + 1);
                const targetVal = (condType === 'manual')
                    ? 1
                    : ((condType === 'stars_below') ? Math.max(1, Math.abs(rawSeriesVal)) : Math.max(1, rawSeriesVal));
                const stageName = `${baseName} #${i + 1}`;
                const desc = customDesc ? `${customDesc}（第 ${i + 1} 階）` : buildAutoTitleDesc(condType, targetVal);
                pointsData.titles.push({
                    id: `title_${now}_${i}_${Math.floor(Math.random() * 1000)}`,
                    name: stageName,
                    icon,
                    rarity,
                    color: preset.color,
                    condType,
                    targetVal,
                    desc
                });
            }
        } else {
            const rarity = document.getElementById('tc-rarity').value || 'rare';
            const color = document.getElementById('tc-color').value || '#6366f1';
            const rawTarget = parseInt(document.getElementById('tc-target-val').value, 10) || 1;
            const targetVal = (condType === 'stars_below') ? Math.max(1, Math.abs(rawTarget)) : Math.max(1, rawTarget);
            const desc = customDesc || buildAutoTitleDesc(condType, targetVal);

            pointsData.titles.push({
                id: `title_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                name: baseName,
                icon,
                rarity,
                color,
                condType,
                targetVal,
                desc
            });
        }

        evaluateAutoTitlesForAllStudents();
        savePointsData();
        closeTitleCreatorModal();
        renderHonorAndTitles();
        playWinnerTone();
    }

    function deleteTitleDefinition(titleId) {
        if (!confirm("確定要刪除此稱號設定嗎？（已佩戴此稱號的學生也會同步卸下）")) return;
        pointsData.titles = pointsData.titles.filter(t => t.id !== titleId);
        pointsData.students.forEach(s => {
            ensureStudentExtendedFields(s);
            s.titles = s.titles.filter(id => id !== titleId);
            if (s.equippedTitle === titleId) s.equippedTitle = '';
        });
        savePointsData();
        renderHonorAndTitles();
    }

    function openTitleAssignModal(titleId) {
        const tDef = pointsData.titles.find(t => t.id === titleId);
        if (!tDef) return;
        document.getElementById('title-assign-target-id').value = titleId;
        document.getElementById('title-assign-modal-title').innerText = `🎖️ 頒發稱號：【${tDef.icon} ${tDef.name}】`;
        document.getElementById('title-assign-desc').innerText = `獲得條件：${tDef.desc}（點擊學生即可授予或收回此稱號，授予時將自動佩戴）`;

        renderTitleAssignStudentsGrid(titleId);
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('title-assign-modal').style.display = 'flex';
    }

    function renderTitleAssignStudentsGrid(titleId) {
        const grid = document.getElementById('title-assign-students-grid');
        if (!grid) return;
        if (pointsData.students.length === 0) {
            grid.innerHTML = `<div style="color:#64748b; padding:15px;">尚無學生名單</div>`;
            return;
        }
        grid.innerHTML = pointsData.students.map(stu => {
            ensureStudentExtendedFields(stu);
            const hasIt = stu.titles.includes(titleId);
            return `
                <button type="button" onclick="toggleStudentTitleGrant('${stu.id}', '${titleId}')" style="padding:8px 10px; border-radius:8px; border:2px solid ${hasIt ? '#16a34a' : '#cbd5e1'}; background:${hasIt ? '#dcfce7' : '#ffffff'}; color:${hasIt ? '#15803d' : '#334155'}; font-weight:bold; cursor:pointer; text-align:left; display:flex; justify-content:space-between; align-items:center;">
                    <span>${escapeHtml(String(stu.num))} ${escapeHtml(stu.name)}</span>
                    <span>${hasIt ? '✅' : '➕'}</span>
                </button>
            `;
        }).join('');
    }

    function toggleStudentTitleGrant(stuId, titleId) {
        const stu = pointsData.students.find(s => s.id === stuId);
        if (!stu) return;
        ensureStudentExtendedFields(stu);
        const idx = stu.titles.indexOf(titleId);
        if (idx > -1) {
            stu.titles.splice(idx, 1);
            if (stu.equippedTitle === titleId) stu.equippedTitle = '';
        } else {
            stu.titles.push(titleId);
            stu.equippedTitle = titleId;
            playPointTone(true);
        }
        savePointsData();
        renderTitleAssignStudentsGrid(titleId);
        renderHonorAndTitles();
    }

    function closeTitleAssignModal() {
        const m = document.getElementById('title-assign-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

/* 💾 備份與還原視窗控制 */
    let designatedBackupDirHandle = null;

    function openBackupHandleDB() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open('SmartClassBackupDB', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('handles');
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function saveDirHandleToDB(handle) {
        const db = await openBackupHandleDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('handles', 'readwrite');
            tx.objectStore('handles').put(handle, 'backupDir');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async function loadDirHandleFromDB() {
        const db = await openBackupHandleDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('handles', 'readonly');
            const req = tx.objectStore('handles').get('backupDir');
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
        });
    }

    async function updateBackupDirUI() {
        const statusEl = document.getElementById('backup-dir-status');
        const saveBtn = document.getElementById('btn-save-to-dir');
        if (!statusEl || !saveBtn) return;

        if (!window.showDirectoryPicker) {
            statusEl.innerText = '⚠️ 目前環境不支援指定資料夾（請改用下方一般下載）';
            statusEl.style.background = '#fef3c7';
            statusEl.style.color = '#92400e';
            saveBtn.style.display = 'none';
            return;
        }

        if (!designatedBackupDirHandle) {
            try {
                designatedBackupDirHandle = await loadDirHandleFromDB();
            } catch (e) {}
        }

        if (designatedBackupDirHandle) {
            statusEl.innerText = `📁 目前指定資料夾：【${designatedBackupDirHandle.name}】`;
            statusEl.style.background = '#dcfce7';
            statusEl.style.color = '#166534';
            saveBtn.style.display = 'inline-block';
        } else {
            statusEl.innerText = '📁 尚未指定專用備份資料夾（可選取 OneDrive 內資料夾）';
            statusEl.style.background = '#e0f2fe';
            statusEl.style.color = '#0369a1';
            saveBtn.style.display = 'none';
        }
    }

    async function openPointsBackupModal() {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('points-backup-modal').style.display = 'flex';
        const fileIn = document.getElementById('points-backup-file-input');
        if (fileIn) fileIn.value = '';
        await updateBackupDirUI();
    }

    function closePointsBackupModal() {
        const m = document.getElementById('points-backup-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    async function pickBackupDirectory() {
        if (!window.showDirectoryPicker) {
            alert("目前開啟方式不支援直接指定資料夾！\n若您是直接雙擊 HTML 開啟，瀏覽器會限制資料夾存取權限，請改用「一般下載」或透過本機伺服器開啟。");
            return;
        }
        try {
            const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
            designatedBackupDirHandle = handle;
            await saveDirHandleToDB(handle);
            await updateBackupDirUI();
            playWinnerTone();
        } catch (err) {
            if (err.name !== 'AbortError') {
                alert("無法取得資料夾權限：" + err.message);
            }
        }
    }

    async function saveBackupToDesignatedDir() {
        if (!designatedBackupDirHandle) {
            await pickBackupDirectory();
            if (!designatedBackupDirHandle) return;
        }

        try {
            let perm = await designatedBackupDirHandle.queryPermission({ mode: 'readwrite' });
            if (perm !== 'granted') {
                perm = await designatedBackupDirHandle.requestPermission({ mode: 'readwrite' });
            }
            if (perm !== 'granted') {
                alert("❌ 未取得資料夾寫入權限，無法自動存入。");
                return;
            }

            const now = new Date(Date.now() + timeOffset);
            const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
            const fileName = `智慧教室加分星星備份_${dateStamp}.json`;
            const jsonStr = JSON.stringify({
                version: 'V8.7',
                exportedAt: now.toISOString(),
                classroom_points_data: pointsData
            }, null, 2);

            const fileHandle = await designatedBackupDirHandle.getFileHandle(fileName, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(jsonStr);
            await writable.close();

            playWinnerTone();
            alert(`✅ 已直接存入【${designatedBackupDirHandle.name}】！\n檔名：${fileName}\n（若為 OneDrive 資料夾將自動同步上雲端）`);
        } catch (err) {
            alert("❌ 寫入失敗，請重新指定資料夾或改用一般下載。\n錯誤訊息：" + err.message);
        }
    }

    /* V10.5：完整本機資料備份／還原。除加分資料外，也包含白板、手繪、課表與介面設定。 */
    function downloadFullClassroomBackup() {
        try {
            const storage = {};
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key !== null) storage[key] = localStorage.getItem(key);
            }
            const now = new Date(Date.now() + timeOffset);
            const payload = {
                format: 'smart-classroom-full-backup',
                formatVersion: 1,
                appVersion: 'V10.5',
                exportedAt: now.toISOString(),
                itemCount: Object.keys(storage).length,
                storage
            };
            const dateStamp = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `智慧教室完整備份_${dateStamp}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            alert(`✅ 完整工具備份已匯出！\n共備份 ${payload.itemCount} 項本機資料。\n請妥善保存檔案，內含班級名單與系統設定。`);
        } catch (err) {
            console.error('完整備份匯出失敗：', err);
            alert('❌ 完整備份匯出失敗，請確認瀏覽器是否允許本機儲存空間存取。');
        }
    }

    function restoreFullClassroomBackup(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = e => {
            try {
                const payload = JSON.parse(e.target.result);
                if (payload.format !== 'smart-classroom-full-backup' || payload.formatVersion !== 1 || !payload.storage || typeof payload.storage !== 'object' || Array.isArray(payload.storage)) {
                    alert('❌ 這不是有效的智慧教室完整備份檔。若是舊版加分備份，請使用上方「載入還原備份檔案」。');
                    return;
                }
                const entries = Object.entries(payload.storage).filter(([key, value]) => typeof key === 'string' && typeof value === 'string');
                if (!entries.length) {
                    alert('備份檔中沒有可還原的資料。');
                    return;
                }
                const confirmText = `即將匯入完整工具備份（${entries.length} 項資料）。\n備份日期：${payload.exportedAt || '未知'}\n版本：${payload.appVersion || '未知'}\n\n相同名稱的本機資料將被覆蓋；不在備份中的其他資料會保留。\n還原完成後頁面會重新載入。\n\n確定繼續嗎？`;
                if (!confirm(confirmText)) return;
                entries.forEach(([key, value]) => localStorage.setItem(key, value));
                alert('✅ 完整工具資料已還原，頁面即將重新載入。');
                window.location.reload();
            } catch (err) {
                console.error('完整備份還原失敗：', err);
                alert('❌ 完整備份檔讀取失敗，請確認檔案完整且格式正確。');
            } finally {
                event.target.value = '';
            }
        };
        reader.readAsText(file);
    }

    function downloadPointsBackup() {
        const now = new Date(Date.now() + timeOffset);
        const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
        const payload = {
            version: 'V8.7',
            exportedAt: now.toISOString(),
            classroom_points_data: pointsData
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `智慧教室加分星星備份_${dateStamp}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    function restorePointsFromFile(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target.result);
                const incoming = parsed.classroom_points_data || parsed;
                if (!incoming || !Array.isArray(incoming.students)) {
                    alert("❌ 備份檔格式不正確，找不到學生名單資料！");
                    return;
                }
                if (!confirm(`確定要載入此備份檔嗎？\n內含 ${incoming.students.length} 位學生的名單與星星資料，將覆蓋目前資料。`)) {
                    return;
                }
                pointsData = Object.assign({
                    students: [],
                    seatCols: 6,
                    seatRows: 5,
                    seatAssignments: {},
                    teacherBottomView: false,
                    adminPassword: '1234',
                    rewards: [],
                    titles: JSON.parse(JSON.stringify(DEFAULT_TITLE_DEFINITIONS))
                }, incoming);
                pointsData.students.forEach(ensureStudentExtendedFields);

                savePointsData();
                renderPointsSystem();
                closePointsBackupModal();
                playWinnerTone();
                alert("✅ 備份資料已成功載入並還原！");
            } catch (err) {
                alert("❌ 讀取備份檔失敗，請確認檔案是否為有效的 JSON 備份檔！");
            }
        };
        reader.readAsText(file);
    }

    function clearGuildClassDataForNewClass() {
        if (!pointsData || typeof pointsData !== 'object') return;
        pointsData.guilds = [];
        pointsData.guildQuests = [];
        pointsData.guildLogs = [];
        pointsData.guildTaxHistory = [];
        pointsData.guildBattleHistory = [];
        pointsData.guildPurchaseRequests = [];
        pointsData.guildBoss = null;
        pointsData.guildWarSeasonName = '第一賽季';
        pointsData.guildRpgCustomTitleCounter = 0;
        delete pointsData.guildRpgTitleDefinitions; // 重新套用內建稱號圖鑑，避免沿用上一班自訂稱號。
        pointsData.scoreHistory = [];
        if (window.GuildRPGV111 && typeof window.GuildRPGV111.resetClassContext === 'function') {
            window.GuildRPGV111.resetClassContext();
        }
    }

    function clearStudentsOnly() {
        if (!confirm("⚠️ 確定要清空【所有學生名單、座位表及公會資料】嗎？\n公會、角色數值、戰鬥紀錄、稅務紀錄及所有公會操作紀錄都會刪除。\n班級獎品及原有個人稱號設定會保留。建議先匯出完整備份。")) return;
        pointsData.students = [];
        pointsData.seatAssignments = {};
        clearGuildClassDataForNewClass();
        pointsData.rewards.forEach(r => { if (Array.isArray(r.contributors)) r.contributors = []; });
        selectedRedeemStudentId = null;
        selectedSeatKey = null;
        selectedUnassignedId = null;
        savePointsData();
        renderPointsSystem();
        if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
        closePointsBackupModal();
        alert("✅ 已清空學生名單、座位表、公會資料及相關操作紀錄！");
    }

    function resetAllPointsSystemData() {
        if (!confirm("🚨 警告：確定要清空【全部加分系統資料】嗎？\n包含學生名單、星星數、座位表、自訂獎品、稱號、公會、角色、戰鬥與所有操作紀錄！\n（此動作無法復原，建議先執行完整備份）")) return;
        const keepPwd = pointsData.adminPassword || '1234';
        const keepWidth = pointsData.cardMinWidth || 165;
        pointsData = {
            students: [],
            seatCols: 6,
            seatRows: 5,
            seatAssignments: {},
            teacherBottomView: false,
            adminPassword: keepPwd,
            cardMinWidth: keepWidth,
            rewards: [],
            titles: JSON.parse(JSON.stringify(DEFAULT_TITLE_DEFINITIONS))
        };
        selectedRedeemStudentId = null;
        selectedSeatKey = null;
        selectedUnassignedId = null;
        savePointsData();
        renderPointsSystem();
        if (typeof window.renderGuildSystem === 'function') window.renderGuildSystem();
        closePointsBackupModal();
        alert("✅ 加分系統、公會、戰鬥與操作紀錄已全部清空並恢復預設！");
    }

    function updateStarAdminPassword() {
        const newPwd = document.getElementById('new-star-pwd-input').value.trim();
        if (!newPwd) {
            alert("請輸入新的管理密碼！");
            return;
        }
        pointsData.adminPassword = newPwd;
        savePointsData();
        document.getElementById('new-star-pwd-input').value = '';
        alert("✅ 星星管理密碼已更新！");
    }

    function checkAndHideOverlay() {
        const modalIds = [
            'manager-modal', 'lunch-modal', 'weekly-import-modal', 'td-import-modal',
            'roster-import-modal', 'settle-modal', 'mvp-celebration-modal', 'points-backup-modal',
            'rewards-import-modal', 'single-reward-modal', 'group-contrib-modal', 'title-creator-modal', 'title-assign-modal', 'admin-pwd-modal'
        ];
        const anyOpen = modalIds.some(id => {
            const el = document.getElementById(id);
            return el && el.style.display === 'flex';
        });
        if (!anyOpen) {
            document.getElementById('modal-overlay').style.display = 'none';
        }
    }
    /* =========================================================================
       以下保留原系統所有功能（白板、紅燈抽籤、音量、倒數、跑馬燈、倒數日、課表、午餐）
       ========================================================================= */
    /* =========================================================================
       V10.5：白板觸控筆跡圖層（支援觸控筆／手指、橡皮擦、復原與重做）
       筆跡以向量座標保存，視窗縮放或切換欄數後會重新繪製。
       ========================================================================= */
    let whiteboardDrawings = safeJsonParse('teacher_whiteboard_drawings_v1', {});
    if (!whiteboardDrawings || typeof whiteboardDrawings !== 'object' || Array.isArray(whiteboardDrawings)) whiteboardDrawings = {};
    let whiteboardRedoStacks = {};
    let whiteboardCanvases = {};
    let isWhiteboardDrawing = false;
    let whiteboardTool = 'pen';
    let whiteboardColor = '#1e293b';
    let whiteboardBrushSize = 4;
    let activeWhiteboardKey = '1';
    let activeWhiteboardStroke = null;

    function saveWhiteboardDrawings() {
        try {
            localStorage.setItem('teacher_whiteboard_drawings_v1', JSON.stringify(whiteboardDrawings));
        } catch (e) {
            const status = document.getElementById('global-save-status');
            if (status) { status.textContent = '筆跡儲存失敗'; status.style.color = '#dc2626'; }
            console.error('白板筆跡儲存失敗：', e);
        }
    }

    function whiteboardStrokeContext(canvas) {
        const ctx = canvas.getContext('2d');
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        return ctx;
    }

    function drawOneWhiteboardStroke(ctx, stroke, canvasWidth, canvasHeight) {
        if (!stroke || !Array.isArray(stroke.points) || !stroke.points.length) return;
        const pts = stroke.points.map(point => ({ x: point.x * canvasWidth, y: point.y * canvasHeight }));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1, Number(stroke.size) || 4) * (stroke.tool === 'eraser' ? 3 : 1);
        ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
        ctx.strokeStyle = stroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : (stroke.color || '#1e293b');
        ctx.fillStyle = ctx.strokeStyle;
        if (pts.length === 1) {
            ctx.beginPath();
            ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
        }
        ctx.restore();
    }

    function redrawWhiteboardCanvas(key) {
        const canvas = whiteboardCanvases[key];
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
        const targetWidth = Math.round(rect.width * dpr);
        const targetHeight = Math.round(rect.height * dpr);
        if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
            canvas.width = targetWidth;
            canvas.height = targetHeight;
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, rect.width, rect.height);
        (whiteboardDrawings[key] || []).forEach(stroke => drawOneWhiteboardStroke(ctx, stroke, rect.width, rect.height));
    }

    function redrawAllWhiteboardCanvases() {
        Object.keys(whiteboardCanvases).forEach(key => redrawWhiteboardCanvas(key));
    }

    function initWhiteboardDrawing() {
        for (let i = 1; i <= 5; i++) {
            const box = document.getElementById(`wb-box-${i}`);
            if (!box || whiteboardCanvases[String(i)]) continue;
            const canvas = document.createElement('canvas');
            canvas.className = 'wb-draw-canvas';
            canvas.dataset.wbKey = String(i);
            canvas.setAttribute('aria-label', `白板第 ${i} 欄手繪圖層`);
            box.appendChild(canvas);
            whiteboardCanvases[String(i)] = canvas;
            if (!Array.isArray(whiteboardDrawings[String(i)])) whiteboardDrawings[String(i)] = [];
            whiteboardRedoStacks[String(i)] = [];

            canvas.addEventListener('pointerdown', event => {
                if (!isWhiteboardDrawing) return;
                event.preventDefault();
                const rect = canvas.getBoundingClientRect();
                activeWhiteboardKey = String(i);
                activeWhiteboardStroke = {
                    tool: whiteboardTool,
                    color: whiteboardColor,
                    size: whiteboardBrushSize,
                    points: [{ x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }]
                };
                whiteboardDrawings[String(i)].push(activeWhiteboardStroke);
                whiteboardRedoStacks[String(i)] = [];
                try { canvas.setPointerCapture(event.pointerId); } catch (e) {}
                redrawWhiteboardCanvas(String(i));
            }, {passive:false});

            canvas.addEventListener('pointermove', event => {
                if (!isWhiteboardDrawing || !activeWhiteboardStroke || activeWhiteboardKey !== String(i)) return;
                if (!(event.buttons || event.pressure > 0)) return;
                event.preventDefault();
                const rect = canvas.getBoundingClientRect();
                activeWhiteboardStroke.points.push({ x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height });
                redrawWhiteboardCanvas(String(i));
            }, {passive:false});

            const finishStroke = event => {
                if (activeWhiteboardStroke && activeWhiteboardKey === String(i)) {
                    activeWhiteboardStroke = null;
                    saveWhiteboardDrawings();
                }
            };
            canvas.addEventListener('pointerup', finishStroke);
            canvas.addEventListener('pointercancel', finishStroke);
            canvas.addEventListener('lostpointercapture', finishStroke);
        }
        requestAnimationFrame(redrawAllWhiteboardCanvases);
    }

    function toggleWhiteboardDrawMode() {
        isWhiteboardDrawing = !isWhiteboardDrawing;
        document.body.classList.toggle('wb-drawing-active', isWhiteboardDrawing);
        const btn = document.getElementById('wb-draw-toggle');
        if (btn) {
            btn.classList.toggle('active', isWhiteboardDrawing);
            btn.textContent = isWhiteboardDrawing ? '✍️ 手繪中' : '✍️ 手繪';
        }
        if (isWhiteboardDrawing) {
            const visibleBox = [...document.querySelectorAll('.whiteboard-box')].find(box => box.offsetParent !== null);
            if (visibleBox) activeWhiteboardKey = visibleBox.id.replace('wb-box-', '') || '1';
            redrawAllWhiteboardCanvases();
        }
    }

    function setWhiteboardTool(tool) {
        whiteboardTool = tool === 'eraser' ? 'eraser' : 'pen';
        const pen = document.getElementById('wb-tool-pen');
        const eraser = document.getElementById('wb-tool-eraser');
        if (pen) pen.classList.toggle('active', whiteboardTool === 'pen');
        if (eraser) eraser.classList.toggle('active', whiteboardTool === 'eraser');
        if (!isWhiteboardDrawing) toggleWhiteboardDrawMode();
    }

    function getActiveWhiteboardKey() {
        const visibleBox = [...document.querySelectorAll('.whiteboard-box')].find(box => box.offsetParent !== null && box.id === `wb-box-${activeWhiteboardKey}`);
        if (visibleBox) return activeWhiteboardKey;
        const firstVisible = [...document.querySelectorAll('.whiteboard-box')].find(box => box.offsetParent !== null);
        return firstVisible ? (firstVisible.id.replace('wb-box-', '') || '1') : '1';
    }

    function undoWhiteboardStroke() {
        const key = getActiveWhiteboardKey();
        if (!whiteboardDrawings[key] || !whiteboardDrawings[key].length) return;
        whiteboardRedoStacks[key] = whiteboardRedoStacks[key] || [];
        whiteboardRedoStacks[key].push(whiteboardDrawings[key].pop());
        redrawWhiteboardCanvas(key);
        saveWhiteboardDrawings();
    }

    function redoWhiteboardStroke() {
        const key = getActiveWhiteboardKey();
        const stack = whiteboardRedoStacks[key] || [];
        if (!stack.length) return;
        whiteboardDrawings[key].push(stack.pop());
        redrawWhiteboardCanvas(key);
        saveWhiteboardDrawings();
    }

    function clearWhiteboardDrawing() {
        const key = getActiveWhiteboardKey();
        if (!whiteboardDrawings[key] || !whiteboardDrawings[key].length) return;
        if (!confirm(`確定清除白板第 ${key} 欄的所有手繪筆跡嗎？（文字內容不會受影響）`)) return;
        whiteboardDrawings[key] = [];
        whiteboardRedoStacks[key] = [];
        redrawWhiteboardCanvas(key);
        saveWhiteboardDrawings();
    }

    function bindWhiteboardDrawingControls() {
        const color = document.getElementById('wb-pen-color');
        const size = document.getElementById('wb-pen-size');
        if (color) color.addEventListener('input', () => { whiteboardColor = color.value; setWhiteboardTool('pen'); });
        if (size) size.addEventListener('change', () => { whiteboardBrushSize = Math.max(1, Number(size.value) || 4); });
        if ('ResizeObserver' in window) {
            const observer = new ResizeObserver(() => requestAnimationFrame(redrawAllWhiteboardCanvases));
            document.querySelectorAll('.whiteboard-box').forEach(box => observer.observe(box));
        } else {
            window.addEventListener('resize', () => requestAnimationFrame(redrawAllWhiteboardCanvases));
        }
    }

    function changeFontSize(delta) {
        wbFontSize += delta; if (wbFontSize < 12) wbFontSize = 12; if (wbFontSize > 120) wbFontSize = 120;
        document.querySelectorAll('.whiteboard-editor').forEach(el => el.style.fontSize = wbFontSize + 'px');
        const disp = document.getElementById('wb-font-display');
        if (disp) disp.innerText = wbFontSize + 'px';
        try { localStorage.setItem('wb_font_size', wbFontSize); } catch (e) {}
    }

    function changeColumns(delta) {
        let targetCols = wbColumns + delta; if (targetCols >= 1 && targetCols <= 5) setColumns(targetCols);
    }

    function setColumns(cols) {
        wbColumns = cols;
        try { localStorage.setItem('wb_columns', cols); } catch (e) {}
        const colDisp = document.getElementById('column-display');
        if (colDisp) colDisp.innerText = `${cols} 欄`;
        for (let i = 1; i <= 5; i++) {
            const box = document.getElementById(`wb-box-${i}`);
            if (box) box.style.display = i <= cols ? 'flex' : 'none';
        }
        requestAnimationFrame(redrawAllWhiteboardCanvases);
    }

    function applyWbDirection() {
        const editors = document.querySelectorAll('.whiteboard-editor');
        const btnHoriz = document.getElementById('wb-dir-horiz');
        const btnVert = document.getElementById('wb-dir-vert');
        editors.forEach(el => {
            if (isWbVertical) el.classList.add('vertical-mode');
            else el.classList.remove('vertical-mode');
        });
        if (btnHoriz) btnHoriz.classList.toggle('active', !isWbVertical);
        if (btnVert) btnVert.classList.toggle('active', isWbVertical);
    }

    function setWbDirection(vertical) {
        isWbVertical = vertical;
        try { localStorage.setItem('wb_vertical', JSON.stringify(isWbVertical)); } catch (e) {}
        applyWbDirection();
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function saveMarqueeState() {
        try { localStorage.setItem('marquee_state', JSON.stringify(mqState)); } catch (e) {}
    }

    function renderMarqueeContent() {
        const track = document.getElementById('marquee-track');
        const stage = document.getElementById('marquee-display-stage');
        const lineCountBadge = document.getElementById('mq-line-count');
        if (!track || !stage) return;

        const lines = String(mqState.text || '')
            .split(/\r?\n/)
            .map(s => s.trim())
            .filter(s => s.length > 0);

        if (lineCountBadge) {
            lineCountBadge.innerText = `目前 ${lines.length} 則訊息`;
        }

        stage.style.backgroundColor = mqState.bgColor;
        track.style.color = mqState.color;
        track.style.fontSize = mqState.fontSize + 'px';
        track.style.textShadow = `0 0 18px ${mqState.color}66, 0 4px 10px rgba(0,0,0,0.9)`;

        const items = lines.length === 0 ? ["請在下方輸入跑馬燈公告內容..."] : lines;
        const singleSequenceHtml = items
            .map(line => `<span class="marquee-item">${escapeHtml(line)}</span><span class="marquee-sep">✦</span>`)
            .join('');

        track.innerHTML = `<span class="marquee-seq-copy" id="mq-seq-a">${singleSequenceHtml}</span>`;
        const seqA = document.getElementById('mq-seq-a');
        const singleWidth = seqA ? seqA.getBoundingClientRect().width : 300;
        const maxStageWidth = Math.max(window.innerWidth, stage.getBoundingClientRect().width, 800);
        const repeatCount = Math.max(2, Math.min(20, Math.ceil((maxStageWidth * 2) / Math.max(singleWidth, 50)) + 1));

        let fullHtml = `<span class="marquee-seq-copy" id="mq-seq-a">${singleSequenceHtml}</span>`;
        for (let i = 1; i < repeatCount; i++) {
            fullHtml += `<span class="marquee-seq-copy" aria-hidden="true">${singleSequenceHtml}</span>`;
        }
        track.innerHTML = fullHtml;
    }

    function setMarqueeColor(hex) {
        mqState.color = hex;
        const picker = document.getElementById('mq-color-picker');
        if (picker) picker.value = hex;
        saveMarqueeState();
        renderMarqueeContent();
    }

    function setMarqueeBgColor(hex) {
        mqState.bgColor = hex;
        const picker = document.getElementById('mq-bg-picker');
        if (picker) picker.value = hex;
        saveMarqueeState();
        renderMarqueeContent();
    }

    function toggleMarqueePlay() {
        isMqPlaying = !isMqPlaying;
        const btn = document.getElementById('mq-play-btn');
        const fsBtn = document.getElementById('mq-fs-play-btn');
        if (btn) {
            btn.innerText = isMqPlaying ? '⏸️ 暫停' : '▶️ 繼續';
            btn.className = isMqPlaying ? 'btn btn-orange' : 'btn btn-blue';
        }
        if (fsBtn) {
            fsBtn.innerText = isMqPlaying ? '⏸️ 暫停' : '▶️ 繼續';
            fsBtn.className = isMqPlaying ? 'btn btn-orange' : 'btn btn-blue';
        }
        if (isMqPlaying) mqLastFrameTime = performance.now();
    }

    function resetMarqueePosition() {
        const stage = document.getElementById('marquee-display-stage');
        mqPosX = stage ? stage.getBoundingClientRect().width * 0.4 : 300;
        const track = document.getElementById('marquee-track');
        if (track) track.style.transform = `translate3d(${mqPosX}px, -50%, 0)`;
    }

    function toggleMarqueeFullscreen(enable) {
        const stage = document.getElementById('marquee-display-stage');
        if (!stage) return;
        isMqFullscreen = (typeof enable === 'boolean') ? enable : !isMqFullscreen;
        stage.classList.toggle('mq-fullscreen', isMqFullscreen);
        requestAnimationFrame(() => {
            renderMarqueeContent();
            resetMarqueePosition();
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isMqFullscreen) {
            toggleMarqueeFullscreen(false);
        }
    });

    function startMarqueeLoop() {
        if (mqRafId !== null) return;
        mqLastFrameTime = performance.now();
        function step(now) {
            if (currentMainMode !== 'marquee') {
                mqRafId = null;
                return;
            }
            mqRafId = requestAnimationFrame(step);
            const stage = document.getElementById('marquee-display-stage');
            const track = document.getElementById('marquee-track');
            const seqA = document.getElementById('mq-seq-a');
            if (!stage || !track || !seqA) return;

            const stageWidth = stage.getBoundingClientRect().width;
            const singleLoopWidth = seqA.getBoundingClientRect().width;
            if (stageWidth <= 0 || singleLoopWidth <= 0) return;

            if (mqPosX === null) {
                mqPosX = stageWidth * 0.4;
            }

            const dt = Math.min(0.1, (now - mqLastFrameTime) / 1000);
            mqLastFrameTime = now;

            if (isMqPlaying) {
                mqPosX -= mqState.speed * dt;
                if (mqPosX <= -singleLoopWidth) {
                    mqPosX = mqPosX % singleLoopWidth;
                }
            }
            track.style.transform = `translate3d(${mqPosX}px, -50%, 0)`;
        }
        mqRafId = requestAnimationFrame(step);
    }

    function initMarqueeSystem() {
        const textInput = document.getElementById('mq-text-input');
        const speedSlider = document.getElementById('mq-speed-slider');
        const speedVal = document.getElementById('mq-speed-val');
        const sizeSlider = document.getElementById('mq-size-slider');
        const sizeVal = document.getElementById('mq-size-val');
        const colorPicker = document.getElementById('mq-color-picker');
        const bgPicker = document.getElementById('mq-bg-picker');

        if (textInput) {
            textInput.value = mqState.text;
            textInput.addEventListener('input', (e) => {
                mqState.text = e.target.value;
                saveMarqueeState();
                renderMarqueeContent();
            });
        }
        if (speedSlider) {
            speedSlider.value = mqState.speed;
            if (speedVal) speedVal.innerText = `${mqState.speed} px/s`;
            speedSlider.addEventListener('input', (e) => {
                mqState.speed = parseInt(e.target.value, 10) || 120;
                if (speedVal) speedVal.innerText = `${mqState.speed} px/s`;
                saveMarqueeState();
            });
        }
        if (sizeSlider) {
            sizeSlider.value = mqState.fontSize;
            if (sizeVal) sizeVal.innerText = `${mqState.fontSize} px`;
            sizeSlider.addEventListener('input', (e) => {
                mqState.fontSize = parseInt(e.target.value, 10) || 80;
                if (sizeVal) sizeVal.innerText = `${mqState.fontSize} px`;
                saveMarqueeState();
                renderMarqueeContent();
            });
        }
        if (colorPicker) colorPicker.value = mqState.color;
        if (bgPicker) bgPicker.value = mqState.bgColor;

        renderMarqueeContent();
    }

    function selectTargetDayColor(btn) {
        document.querySelectorAll('.td-color-dot').forEach(dot => dot.classList.remove('selected'));
        btn.classList.add('selected');
        selectedTdColor = btn.getAttribute('data-color') || '#e67e22';
    }

    function saveTargetDays() {
        try { localStorage.setItem('target_days_list', JSON.stringify(targetDaysList)); } catch (e) {}
    }

    function parseValidDateParts(dateStr) {
        if (typeof dateStr !== 'string' || !dateStr.includes('-')) return null;
        const parts = dateStr.split('-').map(Number);
        if (parts.length !== 3 || parts.some(isNaN)) return null;
        return parts;
    }

    function getDaysDifference(targetDateStr) {
        const parts = parseValidDateParts(targetDateStr);
        if (!parts) return 0;
        const [y, m, d] = parts;
        const now = new Date(Date.now() + timeOffset);
        const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const targetMidnight = new Date(y, m - 1, d);
        const msPerDay = 1000 * 60 * 60 * 24;
        return Math.round((targetMidnight - todayMidnight) / msPerDay);
    }

    function formatDateWithWeekday(dateStr) {
        const parts = parseValidDateParts(dateStr);
        if (!parts) return dateStr || '未設定日期';
        const [y, m, d] = parts;
        const dateObj = new Date(y, m - 1, d);
        const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
        return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')} (${weekdays[dateObj.getDay()]})`;
    }

    function addTargetDay() {
        const titleInput = document.getElementById('td-title-input');
        const dateInput = document.getElementById('td-date-input');
        const title = titleInput.value.trim();
        const dateVal = dateInput.value;

        if (!title) { alert("請輸入目標日名稱！"); titleInput.focus(); return; }
        if (!dateVal || !parseValidDateParts(dateVal)) { alert("請選擇有效的目標日期！"); dateInput.focus(); return; }

        targetDaysList.push({
            id: String(Date.now()) + "_" + Math.floor(Math.random() * 10000),
            title: title,
            date: dateVal,
            color: selectedTdColor
        });

        saveTargetDays();
        titleInput.value = '';
        renderTargetDays();
        playWinnerTone();
    }

    function deleteTargetDay(id) {
        targetDaysList = targetDaysList.filter(item => String(item.id) !== String(id));
        saveTargetDays();
        renderTargetDays();
    }

    function clearPastTargetDays() {
        if (!confirm("確定要清除所有「已過期」的倒數日小卡嗎？")) return;
        targetDaysList = targetDaysList.filter(item => getDaysDifference(item.date) >= 0);
        saveTargetDays();
        renderTargetDays();
    }

    function renderTargetDays() {
        const grid = document.getElementById('td-cards-grid');
        const clearPastBtn = document.getElementById('td-clear-past-btn');
        if (!grid) return;

        const validList = targetDaysList.filter(item => item && parseValidDateParts(item.date));

        const sortedList = [...validList].sort((a, b) => {
            const diffA = getDaysDifference(a.date);
            const diffB = getDaysDifference(b.date);
            if (diffA >= 0 && diffB >= 0) return diffA - diffB;
            if (diffA < 0 && diffB < 0) return diffB - diffA;
            return diffA >= 0 ? -1 : 1;
        });

        const hasPast = sortedList.some(item => getDaysDifference(item.date) < 0);
        if (clearPastBtn) {
            clearPastBtn.style.display = hasPast ? 'inline-block' : 'none';
        }

        grid.innerHTML = '';

        if (sortedList.length === 0) {
            grid.style.display = 'flex';
            grid.style.alignItems = 'center';
            grid.style.justifyContent = 'center';
            grid.innerHTML = `
                <div style="text-align:center; color:#94a3b8; padding:40px 20px;">
                    <div style="font-size:3rem; margin-bottom:10px;">📆</div>
                    <div style="font-size:1.25rem; font-weight:bold; color:#64748b;">尚未設定任何倒數日</div>
                    <div style="font-size:0.95rem; margin-top:6px;">在上方輸入重要日程（如段考、運動會、校外教學）並選擇日期即可新增小卡！</div>
                </div>
            `;
            return;
        }

        grid.style.display = 'grid';
        const frag = document.createDocumentFragment();

        sortedList.forEach(item => {
            const diff = getDaysDifference(item.date);
            const card = document.createElement('div');
            let statusClass = '';
            let centerHtml = '';
            let badgeHtml = '';

            if (diff > 0) {
                centerHtml = `
                    <span class="td-card-prefix">還有</span>
                    <span class="td-card-number">${diff}</span>
                    <span class="td-card-unit">天</span>
                `;
                if (diff <= 7) {
                    badgeHtml = `<span class="td-badge-urgent">⚡ 倒數一週內</span>`;
                }
            } else if (diff === 0) {
                statusClass = 'is-today';
                centerHtml = `<span class="td-card-today-text">🎉 就是今天！</span>`;
                badgeHtml = `<span class="td-badge-today">TODAY</span>`;
            } else {
                statusClass = 'is-past';
                centerHtml = `
                    <span class="td-card-prefix">已過去</span>
                    <span class="td-card-number" style="color:#64748b;">${Math.abs(diff)}</span>
                    <span class="td-card-unit">天</span>
                `;
            }

            card.className = `td-card ${statusClass}`;
            card.style.setProperty('--td-card-color', item.color || '#e67e22');

            const safeId = escapeHtml(String(item.id));
            card.innerHTML = `
                <div class="td-card-header">
                    <div style="display:flex; align-items:flex-start; gap:7px; min-width:0; flex:1;">
                        <button type="button" class="td-card-color-btn" onclick="cycleTargetDayColor('${safeId}')" title="點擊切換卡片主題色"></button>
                        <div class="td-card-title">${escapeHtml(item.title)}</div>
                    </div>
                    <button class="td-card-del" onclick="deleteTargetDay('${safeId}')" title="刪除此倒數日">✕</button>
                </div>
                <div class="td-card-center">
                    ${centerHtml}
                </div>
                <div class="td-card-footer">
                    <span>📅 ${formatDateWithWeekday(item.date)}</span>
                    ${badgeHtml}
                </div>
            `;
            frag.appendChild(card);
        });
        grid.appendChild(frag);
    }

    const TD_PALETTE = ['#e67e22', '#e74c3c', '#3498db', '#27ae60', '#9b59b6'];

    function cycleTargetDayColor(id) {
        const item = targetDaysList.find(x => String(x.id) === String(id));
        if (!item) return;
        const idx = TD_PALETTE.indexOf(item.color);
        item.color = TD_PALETTE[(idx + 1) % TD_PALETTE.length];
        saveTargetDays();
        renderTargetDays();
    }

    function openTargetDaysImportModal() {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('td-import-modal').style.display = 'flex';
        const ta = document.getElementById('td-paste-textarea');
        if (ta) { ta.value = ''; ta.focus(); }
    }

    function closeTargetDaysImportModal() {
        const m = document.getElementById('td-import-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function normalizeImportedDate(rawStr) {
        if (!rawStr) return null;
        let s = rawStr.trim().replace(/[年\.]/g, '-').replace(/月/g, '-').replace(/日/g, '').replace(/\//g, '-');
        s = s.replace(/\(.*?\)|（.*?）/g, '').trim();
        let mFull = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (mFull) {
            const y = parseInt(mFull[1], 10);
            const m = parseInt(mFull[2], 10);
            const d = parseInt(mFull[3], 10);
            if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }
        let mShort = s.match(/^(\d{1,2})-(\d{1,2})$/);
        if (mShort) {
            const m = parseInt(mShort[1], 10);
            const d = parseInt(mShort[2], 10);
            if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                const now = new Date(Date.now() + timeOffset);
                let y = now.getFullYear();
                const candidate = new Date(y, m - 1, d);
                const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                if (candidate < todayMidnight) y += 1;
                return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }
        return null;
    }

    function pickSmartTdColor(title, index) {
        if (/段考|評量|模擬考|會考|學測|期中|期末|測驗|考試/.test(title)) return '#e74c3c';
        if (/校慶|運動會|比賽|競賽|成果展|園遊會|表演/.test(title)) return '#e67e22';
        if (/校外教學|畢旅|畢業旅行|露營|郊遊|參訪|假期|放假/.test(title)) return '#27ae60';
        if (/畢業|開學|結業|班親會|家長日/.test(title)) return '#9b59b6';
        return TD_PALETTE[index % TD_PALETTE.length];
    }

    function executeTargetDaysImport() {
        const raw = document.getElementById('td-paste-textarea').value;
        const colorMode = document.getElementById('td-import-color-mode').value;
        const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) { alert("請先貼上要匯入的日程內容！"); return; }

        let addedCount = 0;
        lines.forEach((line, idx) => {
            let parts = line.includes('\t') ? line.split('\t').map(p => p.trim()).filter(Boolean) : line.split(/\s+/);
            if (parts.length < 2) return;

            let dateVal = normalizeImportedDate(parts[0]);
            let titleVal = '';
            if (dateVal) {
                titleVal = parts.slice(1).join(' ');
            } else {
                dateVal = normalizeImportedDate(parts[parts.length - 1]);
                if (dateVal) {
                    titleVal = parts.slice(0, parts.length - 1).join(' ');
                }
            }

            if (dateVal && titleVal) {
                let cardColor = selectedTdColor;
                if (colorMode === 'smart') cardColor = pickSmartTdColor(titleVal, addedCount);
                else if (colorMode === 'cycle') cardColor = TD_PALETTE[addedCount % TD_PALETTE.length];

                targetDaysList.push({
                    id: String(Date.now()) + "_" + idx + "_" + Math.floor(Math.random() * 10000),
                    title: titleVal,
                    date: dateVal,
                    color: cardColor
                });
                addedCount++;
            }
        });

        if (addedCount > 0) {
            saveTargetDays();
            renderTargetDays();
            closeTargetDaysImportModal();
            playWinnerTone();
            alert(`成功匯入 ${addedCount} 筆倒數日小卡！`);
        } else {
            alert("未能辨識出有效的日期與名稱，請確認每行皆包含日期（如 2026/10/15）與事件名稱。");
        }
    }

    function initTargetDaysSystem() {
        const titleInput = document.getElementById('td-title-input');
        const dateInput = document.getElementById('td-date-input');
        if (dateInput && !dateInput.value) {
            const now = new Date(Date.now() + timeOffset + 7 * 24 * 60 * 60 * 1000);
            const yyyy = now.getFullYear();
            const mm = String(now.getMonth() + 1).padStart(2, '0');
            const dd = String(now.getDate()).padStart(2, '0');
            dateInput.value = `${yyyy}-${mm}-${dd}`;
        }
        if (titleInput) {
            titleInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') addTargetDay();
            });
        }
        renderTargetDays();
    }

    function switchRightPanel(mode) {
        document.getElementById('panel-right-flow').style.display = mode === 'flow' ? 'flex' : 'none';
        document.getElementById('panel-right-lunch').style.display = mode === 'lunch' ? 'flex' : 'none';
        document.getElementById('right-tab-flow').classList.toggle('btn-active', mode === 'flow');
        document.getElementById('right-tab-lunch').classList.toggle('btn-active', mode === 'lunch');
        document.getElementById('lunch-action-header-btns').style.display = mode === 'lunch' ? 'flex' : 'none';
    }

    function autoRollLunchStaff() {
        if (ballList.length === 0) { alert("請確認左側號碼燈已生成！"); return; }
        let pool = ballList.filter(num => !litBalls.includes(num));
        if (pool.length === 0) { alert("沒有足夠的可用學號進行分配！"); return; }
        let shuffled = [...pool].sort(() => 0.5 - Math.random());
        
        if (confirm(`即將隨機填滿「目前空白」的午餐工作，是否繼續？`)) {
            let index = 0;
            lunchInputIds.forEach(id => {
                const el = document.getElementById(id);
                if (el && (el.value.trim() === '' || el.value.includes('人'))) {
                    if (index < shuffled.length) {
                        el.value = `${shuffled[index]} 號`;
                        try { localStorage.setItem(`lunch_store_${id}`, el.value); } catch (e) {}
                        index++;
                    }
                }
            });
            playWinnerTone();
        }
    }

    function moveLunchGroup(groupId, direction) {
        const container = document.getElementById('panel-right-lunch-container');
        const card = document.getElementById(`lunch-group-${groupId}`);
        if (!container || !card) return;
        const children = Array.from(container.children); const index = children.indexOf(card);
        if (direction === 'up' && index > 0) container.insertBefore(card, children[index - 1]);
        else if (direction === 'down' && index < children.length - 1) container.insertBefore(card, children[index + 1].nextSibling);
        const currentOrder = Array.from(container.children).map(child => child.getAttribute('data-group-id'));
        try { localStorage.setItem('lunch_group_order', JSON.stringify(currentOrder)); } catch (e) {}
    }

    function restoreLunchGroupOrder() {
        const savedOrder = safeJsonParse('lunch_group_order', null);
        const container = document.getElementById('panel-right-lunch-container');
        if (Array.isArray(savedOrder) && container) {
            savedOrder.forEach(groupId => {
                const card = document.getElementById(`lunch-group-${groupId}`);
                if (card) container.appendChild(card);
            });
        }
    }

    let activeLunchBlockJobs = []; 
    function openLunchBlockModal(groupId) {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('lunch-modal').style.display = 'flex';
        document.getElementById('lunch-modal-target-group').value = groupId;
        
        const groupTitles = { carry: '🚀 抬餐桶小組 範圍匯入', serve: '👨‍🍳 今日打菜大廚 範圍匯入', clean: '✨ 餐後衛生復原 範圍匯入' };
        document.getElementById('lunch-modal-title').innerText = groupTitles[groupId] || '範圍匯入';

        activeLunchBlockJobs = [];
        const groupEl = document.getElementById(`lunch-group-${groupId}`);
        if (groupEl) {
            groupEl.querySelectorAll('.lunch-input').forEach(input => {
                let row = input.closest('.lunch-row');
                let jobName = row ? row.getAttribute('data-job') : '';
                let placeholderText = input.getAttribute('placeholder') || '';
                activeLunchBlockJobs.push({ id: input.id, label: `${jobName} (${placeholderText})` });
            });
        }

        document.getElementById('lm-dynamic-skips-container').innerHTML = '';
        document.getElementById('lm-dynamic-jobs-container').innerHTML = '';
        
        appendNewSkipStudentSelect(); appendNewSkipJobSelect();
        onLunchModalRangeChange();
    }

    function appendNewSkipStudentSelect() {
        const container = document.getElementById('lm-dynamic-skips-container');
        const count = container.children.length + 1;
        const row = document.createElement('div'); row.className = 'lunch-modal-row';
        row.innerHTML = `<div class="row-label">跳過人員 (請假${count})：</div>
                         <select class="lm-skip-student-select" onchange="onSkipStudentSelectChange(this)">
                             <option value="">--不跳過--</option>
                         </select>`;
        container.appendChild(row);
    }

    function onSkipStudentSelectChange(el) {
        const container = document.getElementById('lm-dynamic-skips-container');
        const selects = container.querySelectorAll('.lm-skip-student-select');
        if (selects[selects.length - 1].value !== "") { appendNewSkipStudentSelect(); }
        onLunchModalRangeChange();
    }

    function appendNewSkipJobSelect() {
        const container = document.getElementById('lm-dynamic-jobs-container');
        const count = container.children.length + 1;
        const row = document.createElement('div'); row.className = 'lunch-modal-row';
        
        let optionsHtml = '<option value="">--不跳過--</option>';
        activeLunchBlockJobs.forEach(job => { optionsHtml += `<option value="${job.id}">${job.label}</option>`; });
        
        row.innerHTML = `<div class="row-label">跳過工作 (項目${count})：</div>
                         <select class="lm-skip-job-select" onchange="onSkipJobSelectChange(this)">${optionsHtml}</select>`;
        container.appendChild(row);
    }

    function onSkipJobSelectChange(el) {
        const container = document.getElementById('lm-dynamic-jobs-container');
        const selects = container.querySelectorAll('.lm-skip-job-select');
        if (selects[selects.length - 1].value !== "") { appendNewSkipJobSelect(); }
        onLunchModalRangeChange();
    }

    function onLunchModalRangeChange() {
        let start = Math.max(1, Math.min(500, parseInt(document.getElementById('lm-start-num').value, 10) || 1));
        let end = Math.max(1, Math.min(500, parseInt(document.getElementById('lm-end-num').value, 10) || 1));
        const minVal = Math.min(start, end);
        const maxVal = Math.min(minVal + 200, Math.max(start, end));

        let currentlySkippedStudents = [];
        const skipSelects = document.querySelectorAll('.lm-skip-student-select');
        skipSelects.forEach(sel => { if(sel.value) currentlySkippedStudents.push(parseInt(sel.value, 10)); });

        skipSelects.forEach(sel => {
            const oldVal = sel.value; sel.innerHTML = '<option value="">--不跳過--</option>';
            const frag = document.createDocumentFragment();
            for (let i = minVal; i <= maxVal; i++) {
                const opt = document.createElement('option'); opt.value = i; opt.innerText = `${i} 號`;
                if (String(i) === oldVal) opt.selected = true;
                frag.appendChild(opt);
            }
            sel.appendChild(frag);
        });

        let studentCount = 0;
        for (let i = minVal; i <= maxVal; i++) { if (!currentlySkippedStudents.includes(i)) studentCount++; }

        let currentlySkippedJobIds = [];
        document.querySelectorAll('.lm-skip-job-select').forEach(sel => { if(sel.value) currentlySkippedJobIds.push(sel.value); });
        let totalAvailableJobs = activeLunchBlockJobs.length - currentlySkippedJobIds.length;

        document.getElementById('lunch-counter-badge').innerText = `📊 預計填入人數：${studentCount} 人 / 剩餘可用工作：${totalAvailableJobs} 格`;
    }

    function closeLunchModal() { document.getElementById('lunch-modal').style.display = 'none'; checkAndHideOverlay(); }

    function executeLunchBlockImport() {
        let start = Math.max(1, Math.min(500, parseInt(document.getElementById('lm-start-num').value, 10) || 1));
        let end = Math.max(1, Math.min(500, parseInt(document.getElementById('lm-end-num').value, 10) || 1));
        const minVal = Math.min(start, end);
        const maxVal = Math.min(minVal + 200, Math.max(start, end));

        let skippedStudents = [];
        document.querySelectorAll('.lm-skip-student-select').forEach(sel => { if(sel.value) skippedStudents.push(parseInt(sel.value, 10)); });
        let skippedJobIds = [];
        document.querySelectorAll('.lm-skip-job-select').forEach(sel => { if(sel.value) skippedJobIds.push(sel.value); });

        let pool = [];
        for (let i = minVal; i <= maxVal; i++) { if (!skippedStudents.includes(i)) pool.push(i); }

        let poolIndex = 0;
        activeLunchBlockJobs.forEach(job => {
            const input = document.getElementById(job.id);
            if (!input) return;

            if (skippedJobIds.includes(job.id)) {
                input.value = '';
                try { localStorage.setItem(`lunch_store_${job.id}`, ''); } catch (e) {}
            } else if (poolIndex < pool.length) {
                input.value = `${pool[poolIndex]} 號`;
                try { localStorage.setItem(`lunch_store_${job.id}`, input.value); } catch (e) {}
                poolIndex++;
            } else {
                input.value = '';
                try { localStorage.setItem(`lunch_store_${job.id}`, ''); } catch (e) {}
            }
        });

        closeLunchModal(); playWinnerTone();
    }

    function closeAllModals() {
        closeManager();
        closeLunchModal();
        closeWeeklyTasksImportModal();
        closeTargetDaysImportModal();
        closeRosterImportModal();
        closeSettleModal();
        closeMvpModal();
        closePointsBackupModal();
        closeRewardsImportModal();
        closeSingleRewardModal();
        closeGroupContribModal();
        closeTitleCreatorModal();
        closeTitleAssignModal();
        closeAdminPwdModal();
        document.getElementById('modal-overlay').style.display = 'none';
    }

    function renderBalls() {
        const grid = document.getElementById('number-grid'); 
        if (grid) {
            grid.innerHTML = '';
            if (ballList.length <= 15) grid.classList.add('fewer-balls'); else grid.classList.remove('fewer-balls');

            const frag = document.createDocumentFragment();
            ballList.forEach((num, idx) => {
                const b = document.createElement('div'); let stateClass = '';
                if (winnerBalls.includes(num)) stateClass = 'lottery-winner';
                else if (litBalls.includes(num)) stateClass = 'lit';

                b.className = `num-ball ${stateClass}`; b.id = `ball-${idx}`; b.setAttribute('data-num', num);
                b.innerHTML = `<span>${num}</span><div class="ball-del">✕</div>`;
                b.onclick = () => { if(!isRolling) toggleLightStatus(num, false); };
                b.querySelector('.ball-del').onclick = (e) => { e.stopPropagation(); deleteBall(num); };
                frag.appendChild(b);
            });
            grid.appendChild(frag);
        }
        
        renderAllActiveMemos();
        renderTimerRedLights();
        const hasWinners = winnerBalls.length > 0;
        const clearBtn = document.getElementById('clear-winner-btn');
        const convBtn = document.getElementById('convert-winner-btn');
        if (clearBtn) clearBtn.style.display = hasWinners ? 'inline-block' : 'none';
        if (convBtn) convBtn.style.display = hasWinners ? 'inline-block' : 'none';
    }

    function deleteBall(n) {
        ballList = ballList.filter(x => x !== n); litBalls = litBalls.filter(x => x !== n); winnerBalls = winnerBalls.filter(x => x !== n);
        try {
            localStorage.setItem('ball_list', JSON.stringify(ballList));
            localStorage.setItem('lit_balls', JSON.stringify(litBalls));
        } catch (e) {}
        if (activeMemoInputNumber === n) resetMemoInputRow(); renderBalls();
    }

    function toggleLightStatus(n, isSilent = false) {
        if (winnerBalls.includes(n)) { winnerBalls = winnerBalls.filter(x => x !== n); renderBalls(); return; }
        const i = litBalls.indexOf(n);
        if (i > -1) { litBalls.splice(i, 1); if (activeMemoInputNumber === n) resetMemoInputRow(); } 
        else { litBalls.push(n); if (!isSilent) playWinnerTone(); setMemoInputTarget(n); }
        try { localStorage.setItem('lit_balls', JSON.stringify(litBalls)); } catch (e) {}
        renderBalls();
    }

    function batchGenerate() {
        let s = Math.max(1, Math.min(500, parseInt(document.getElementById('gen-start').value, 10) || 1));
        let e = Math.max(1, Math.min(500, parseInt(document.getElementById('gen-end').value, 10) || 1));
        if (e < s) { [s, e] = [e, s]; }
        if (e - s + 1 > 300) {
            alert("為確保流暢度，單次最多生成 300 顆號碼球！");
            e = s + 299;
        }
        ballList = []; for(let i=s; i<=e; i++) ballList.push(i);
        try { localStorage.setItem('ball_list', JSON.stringify(ballList)); } catch (err) {}
        winnerBalls = []; renderBalls();
    }
    
    function resetAllLights() { litBalls = []; winnerBalls = []; try { localStorage.setItem('lit_balls', "[]"); } catch (e) {} resetMemoInputRow(); renderBalls(); }
    function clearLotteryWinners() { winnerBalls = []; renderBalls(); }
    function convertWinnersToRed() {
        if (winnerBalls.length === 0) return;
        winnerBalls.forEach(num => { if (!litBalls.includes(num)) litBalls.push(num); });
        try { localStorage.setItem('lit_balls', JSON.stringify(litBalls)); } catch (e) {}
        winnerBalls = []; renderBalls();
    }

    function dispatchBatchTasks() {
        const textInput = document.getElementById('batchTaskTextInput'); const numbersInput = document.getElementById('batchTaskNumbersInput');
        const taskText = textInput.value.trim(); const numsRaw = numbersInput.value.trim();
        if (!taskText || !numsRaw) { alert("請填寫完備忘內容與座號！"); return; }
        const targetNumbers = numsRaw.split(/[\s,，]+/).map(Number).filter(n => !isNaN(n) && n > 0 && n <= 500);
        
        targetNumbers.forEach(num => {
            if (!litBalls.includes(num)) litBalls.push(num);
            if (!studentMemos[num]) studentMemos[num] = []; studentMemos[num].push(taskText);
        });
        try {
            localStorage.setItem('lit_balls', JSON.stringify(litBalls));
            localStorage.setItem('student_memos', JSON.stringify(studentMemos));
        } catch (e) {}
        textInput.value = ''; numbersInput.value = ''; renderBalls();
    }

    function toggleMemoPanelCollapse() { isMemoCollapsed = !isMemoCollapsed; try { localStorage.setItem('memo_collapsed', JSON.stringify(isMemoCollapsed)); } catch (e) {} updateMemoPanelUICollapseState(); }
    function updateMemoPanelUICollapseState() {
        const container = document.getElementById('student-memo-container'); const content = document.getElementById('memo-panel-content');
        const titleText = document.getElementById('memo-title-text'); const btn = document.getElementById('memo-toggle-btn');
        if (!container || !content || !titleText || !btn) return;
        if (isMemoCollapsed) { content.style.setProperty('display', 'none', 'important'); titleText.style.display = 'none'; container.style.width = '50px'; btn.innerText = '►'; } 
        else { content.style.setProperty('display', 'flex', 'important'); titleText.style.display = 'inline'; container.style.width = '280px'; btn.innerText = '收起 ◄'; }
    }

    function setMemoInputTarget(num) {
        activeMemoInputNumber = num; document.getElementById('current-target-label').innerHTML = `👤 追加到 <strong style="color:var(--accent-color);">${num} 號</strong>：`;
        const input = document.getElementById('studentTaskInput'); const btn = document.getElementById('studentTaskAddBtn');
        input.disabled = false; btn.disabled = false; input.placeholder = `輸入作業名稱...`;
    }

    function resetMemoInputRow() {
        activeMemoInputNumber = null; document.getElementById('current-target-label').innerText = `點擊號碼球快速追加`;
        const input = document.getElementById('studentTaskInput'); const btn = document.getElementById('studentTaskAddBtn');
        input.disabled = true; btn.disabled = true; input.value = ''; input.placeholder = `輸入單一事項...`;
    }

    function renderAllActiveMemos() {
        const container = document.getElementById('studentMemoCardsList'); if (!container) return; container.innerHTML = '';
        let activeNumbers = [...litBalls].sort((a, b) => a - b);
        if (activeNumbers.length === 0) { container.innerHTML = `<div style="color:#64748b; text-align:center; padding:30px 10px; font-weight:bold;">目前全班皆無待辦事項 🌟</div>`; return; }

        const frag = document.createDocumentFragment();
        activeNumbers.forEach(num => {
            const block = document.createElement('div'); block.className = 'student-task-block';
            const h4 = document.createElement('h4'); h4.innerHTML = `<span>👤 ${num} 號</span> <small style="font-size:0.75rem;">追加</small>`;
            h4.onclick = () => setMemoInputTarget(num); block.appendChild(h4);

            const listDiv = document.createElement('div'); listDiv.style = "display:flex; flex-direction:column; gap:4px;";
            let currentTasks = studentMemos[num] || [];
            if (currentTasks.length === 0) { listDiv.innerHTML = `<div style="color:#94a3b8; font-size:0.95rem; text-align:center;">無項目</div>`; } 
            else {
                currentTasks.forEach((taskText, idx) => {
                    const item = document.createElement('div'); item.className = 'student-task-item';
                    item.innerHTML = `<span>${escapeHtml(taskText)}</span><button class="delete-btn" onclick="deleteStudentTask(${num},${idx})">✕</button>`;
                    listDiv.appendChild(item);
                });
            }
            block.appendChild(listDiv); frag.appendChild(block);
        });
        container.appendChild(frag);
    }

    function addStudentTask() {
        const input = document.getElementById('studentTaskInput'); const text = input.value.trim();
        if (!text || !activeMemoInputNumber) return;
        if (!studentMemos[activeMemoInputNumber]) studentMemos[activeMemoInputNumber] = [];
        studentMemos[activeMemoInputNumber].push(text);
        try { localStorage.setItem('student_memos', JSON.stringify(studentMemos)); } catch (e) {}
        input.value = ''; renderAllActiveMemos();
    }
    const studentTaskInputEl = document.getElementById('studentTaskInput');
    if (studentTaskInputEl) studentTaskInputEl.addEventListener('keydown', (e) => { if(e.key === 'Enter') addStudentTask(); });

    function deleteStudentTask(num, index) {
        if (!studentMemos[num]) return; studentMemos[num].splice(index, 1);
        try { localStorage.setItem('student_memos', JSON.stringify(studentMemos)); } catch (e) {}
        renderAllActiveMemos();
    }

    function startMultiLotteryRoll() {
        if (!ballList || ballList.length === 0) { alert("請先點擊「生成球」！"); return; }
        const poolAvailable = ballList.filter((num, idx) => {
            const ballEl = document.getElementById(`ball-${idx}`);
            const isLitInDOM = ballEl && ballEl.classList.contains('lit');
            const isLitInArray = litBalls.some(l => String(l) === String(num));
            return !isLitInDOM && !isLitInArray;
        });
        if (poolAvailable.length === 0) { alert("沒有可抽籤的號碼（所有號碼皆已被點亮排除）！"); return; }

        let countInput = document.getElementById('roll-count');
        let requestCount = Math.max(1, parseInt(countInput.value, 10) || 1);

        if (isRolling) return;
        isRolling = true;
        winnerBalls = [];
        renderBalls();

        const rollBtn = document.getElementById('roll-one-btn');
        if (rollBtn) rollBtn.disabled = true;

        try {
            ballList.forEach((num, idx) => {
                const isLit = litBalls.some(l => String(l) === String(num));
                if (isLit) {
                    const bEl = document.getElementById(`ball-${idx}`);
                    if (bEl) bEl.classList.add('excluded-temp');
                }
            });

            let finalWinners = [...poolAvailable].sort(() => 0.5 - Math.random()).slice(0, requestCount);
            let currentInterval = 45;
            let shuffleCount = 0;
            const totalShuffles = 24;
            let lastHighlightedFullIndices = [];

            function doShuffle() {
                try {
                    lastHighlightedFullIndices.forEach(idx => {
                        const prevBall = document.getElementById(`ball-${idx}`);
                        if (prevBall) prevBall.classList.remove('rolling-active');
                    });
                    lastHighlightedFullIndices = [];
                    shuffleCount++;

                    if (shuffleCount < totalShuffles) {
                        playRollTickTone();
                        let tempShuffled = [...poolAvailable].sort(() => 0.5 - Math.random()).slice(0, requestCount);
                        tempShuffled.forEach(num => {
                            let fullIdx = ballList.findIndex(x => String(x) === String(num));
                            if (fullIdx !== -1) {
                                lastHighlightedFullIndices.push(fullIdx);
                                const currentBall = document.getElementById(`ball-${fullIdx}`);
                                if (currentBall) currentBall.classList.add('rolling-active');
                            }
                        });
                        if (shuffleCount > totalShuffles * 0.5) currentInterval += 35;
                        rollTimer = setTimeout(doShuffle, currentInterval);
                    } else {
                        finalWinners.forEach(winNum => {
                            winnerBalls.push(winNum);
                            let winFullIdx = ballList.findIndex(x => String(x) === String(winNum));
                            const winBall = document.getElementById(`ball-${winFullIdx}`);
                            if (winBall) winBall.classList.add('rolling-active');
                        });
                        setTimeout(() => {
                            ballList.forEach((_, idx) => {
                                const el = document.getElementById(`ball-${idx}`);
                                if (el) el.classList.remove('rolling-active');
                            });
                            renderBalls();
                            playWinnerTone();
                            isRolling = false;
                            if (rollBtn) rollBtn.disabled = false;
                        }, 400);
                    }
                } catch (err) {
                    isRolling = false;
                    if (rollBtn) rollBtn.disabled = false;
                }
            }
            doShuffle();
        } catch (err) {
            isRolling = false;
            if (rollBtn) rollBtn.disabled = false;
        }
    }

    function renderTasks(currTime) {
        const list = document.getElementById('taskList'); if (!list) return; list.innerHTML = '';
        const currentDayTasks = weeklyTasks[selectedTaskWeekday] || [];
        tasks = currentDayTasks;

        const isViewingToday = (selectedTaskWeekday === getAutoDetectWeekday());
        let activeIndex = -1;
        if (isViewingToday) {
            for (let i = currentDayTasks.length - 1; i >= 0; i--) {
                if (currTime >= currentDayTasks[i].time) { activeIndex = i; break; }
            }
        }

        if (currentDayTasks.length === 0) {
            list.innerHTML = `<li style="color:#94a3b8; text-align:center; padding:28px 10px; font-weight:bold;">${WEEKDAY_NAMES[selectedTaskWeekday]}尚無行程<br><small style="font-weight:normal;">可於上方新增或點擊「📥 匯入」貼上整週課表</small></li>`;
            return;
        }

        const frag = document.createDocumentFragment();
        currentDayTasks.forEach((t, i) => {
            if (!isViewingToday || i >= activeIndex) {
                const li = document.createElement('li');
                li.className = 'task-item' + (isViewingToday && i === activeIndex ? ' active' : '');
                li.innerHTML = `<span>[${escapeHtml(t.time)}]${escapeHtml(t.name)}</span><button class="delete-btn" onclick="deleteTask(${i})">✕</button>`;
                frag.appendChild(li);
            }
        });
        list.appendChild(frag);
    }

    function parseExcelTSV(rawText) {
        const rows = [];
        let row = [];
        let field = '';
        let inQuotes = false;

        for (let i = 0; i < rawText.length; i++) {
            const ch = rawText[i];
            const next = rawText[i + 1];

            if (inQuotes) {
                if (ch === '"' && next === '"') {
                    field += '"';
                    i++;
                } else if (ch === '"') {
                    inQuotes = false;
                } else {
                    field += (ch === '\r' || ch === '\n') ? ' ' : ch;
                }
            } else {
                if (ch === '"') {
                    inQuotes = true;
                } else if (ch === '\t') {
                    row.push(field.trim());
                    field = '';
                } else if (ch === '\r' && next === '\n') {
                    row.push(field.trim());
                    rows.push(row);
                    row = [];
                    field = '';
                    i++;
                } else if (ch === '\n' || ch === '\r') {
                    row.push(field.trim());
                    rows.push(row);
                    row = [];
                    field = '';
                } else {
                    field += ch;
                }
            }
        }
        if (field.length > 0 || row.length > 0) {
            row.push(field.trim());
            rows.push(row);
        }
        return rows;
    }

    let currentWeeklyImportMode = 'week';

    function openWeeklyTasksImportModal() {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('weekly-import-modal').style.display = 'flex';
        const dayLbl = document.getElementById('wi-single-day-label');
        if (dayLbl) dayLbl.innerText = WEEKDAY_NAMES[selectedTaskWeekday] || '禮拜一';
        switchWeeklyImportTab('week');
        const ta = document.getElementById('wi-paste-textarea');
        if (ta) { ta.value = ''; ta.focus(); }
    }

    function closeWeeklyTasksImportModal() {
        const m = document.getElementById('weekly-import-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function switchWeeklyImportTab(mode) {
        currentWeeklyImportMode = mode;
        document.getElementById('wi-mode-week-btn').className = mode === 'week' ? 'btn btn-active' : 'btn btn-gray';
        document.getElementById('wi-mode-single-btn').className = mode === 'single' ? 'btn btn-active' : 'btn btn-gray';
        document.getElementById('wi-hint-week').style.display = mode === 'week' ? 'block' : 'none';
        document.getElementById('wi-hint-single').style.display = mode === 'single' ? 'block' : 'none';
    }

    function executeWeeklyTasksImport() {
        const raw = document.getElementById('wi-paste-textarea').value;
        const overwrite = document.getElementById('wi-overwrite-chk').checked;
        if (!raw || !raw.trim()) { alert("請先貼上從 Excel 複製的日程資料！"); return; }

        const rows = parseExcelTSV(raw);
        let totalImported = 0;

        if (currentWeeklyImportMode === 'week') {
            const parsedDays = { 1: [], 2: [], 3: [], 4: [], 5: [] };

            rows.forEach(cols => {
                const joinedCheck = cols.join('');
                if (joinedCheck.includes('禮拜一') || joinedCheck.includes('星期一') || (cols[0] === '時' && cols[1] === '分')) {
                    return;
                }

                for (let dayIdx = 1; dayIdx <= 5; dayIdx++) {
                    const base = (dayIdx - 1) * 3;
                    const hRaw = (cols[base] || '').trim();
                    const mRaw = (cols[base + 1] || '').trim();
                    const contentRaw = (cols[base + 2] || '').replace(/\s+/g, ' ').trim();

                    if (/^\d{1,2}$/.test(hRaw) && /^\d{1,2}$/.test(mRaw) && contentRaw) {
                        const hh = String(parseInt(hRaw, 10)).padStart(2, '0');
                        const mm = String(parseInt(mRaw, 10)).padStart(2, '0');
                        parsedDays[dayIdx].push({ time: `${hh}:${mm}`, name: contentRaw });
                        totalImported++;
                    }
                }
            });

            if (totalImported === 0) {
                alert("未能解析到任何有效課程！請確認已從 Excel 複製「時 | 分 | 內容」組成的週一至週五表格。");
                return;
            }

            for (let d = 1; d <= 5; d++) {
                if (overwrite) weeklyTasks[d] = parsedDays[d];
                else weeklyTasks[d] = weeklyTasks[d].concat(parsedDays[d]);
                weeklyTasks[d].sort((a, b) => a.time.localeCompare(b.time));
            }
            saveWeeklyTasks();
            renderTasks(lastMinute);
            closeWeeklyTasksImportModal();
            playWinnerTone();
            alert(`🎉 整週課表匯入完成！共載入 ${totalImported} 筆行程。`);
        } else {
            const parsedSingle = [];
            rows.forEach(cols => {
                const cleanCols = cols.filter(c => c !== '');
                if (cleanCols.length === 0) return;
                if (cleanCols[0] === '時' || cleanCols[0].includes('禮拜') || cleanCols[0].includes('星期')) return;

                if (cols.length >= 3 && /^\d{1,2}$/.test(cols[0]) && /^\d{1,2}$/.test(cols[1]) && cols[2]) {
                    const hh = String(parseInt(cols[0], 10)).padStart(2, '0');
                    const mm = String(parseInt(cols[1], 10)).padStart(2, '0');
                    parsedSingle.push({ time: `${hh}:${mm}`, name: cols.slice(2).join(' ').replace(/\s+/g, ' ').trim() });
                    totalImported++;
                } else if (cleanCols.length >= 2 && cleanCols[0].includes(':')) {
                    const [h, m] = cleanCols[0].split(':');
                    if (/^\d{1,2}$/.test(h) && /^\d{1,2}$/.test(m)) {
                        const hh = String(parseInt(h, 10)).padStart(2, '0');
                        const mm = String(parseInt(m, 10)).padStart(2, '0');
                        parsedSingle.push({ time: `${hh}:${mm}`, name: cleanCols.slice(1).join(' ').replace(/\s+/g, ' ').trim() });
                        totalImported++;
                    }
                }
            });

            if (totalImported === 0) {
                alert("未能解析到有效行程，請確認格式為「時 | 分 | 內容」或「時間 | 內容」。");
                return;
            }

            if (overwrite) weeklyTasks[selectedTaskWeekday] = parsedSingle;
            else weeklyTasks[selectedTaskWeekday] = weeklyTasks[selectedTaskWeekday].concat(parsedSingle);
            weeklyTasks[selectedTaskWeekday].sort((a, b) => a.time.localeCompare(b.time));
            saveWeeklyTasks();
            renderTasks(lastMinute);
            closeWeeklyTasksImportModal();
            playWinnerTone();
            alert(`已成功匯入 ${totalImported} 筆行程至【${WEEKDAY_NAMES[selectedTaskWeekday]}】！`);
        }
    }

    function clearAllTasks() {
        if (confirm(`確定要清除【${WEEKDAY_NAMES[selectedTaskWeekday]}】的所有任務嗎？`)) {
            weeklyTasks[selectedTaskWeekday] = [];
            saveWeeklyTasks();
            renderTasks(lastMinute);
        }
    }

    function addTask() {
        const time = document.getElementById('taskTime').value;
        const name = document.getElementById('taskName').value.trim();
        if (time && name) {
            weeklyTasks[selectedTaskWeekday].push({ time, name });
            weeklyTasks[selectedTaskWeekday].sort((a, b) => a.time.localeCompare(b.time));
            saveWeeklyTasks();
            document.getElementById('taskName').value = '';
            renderTasks(lastMinute);
        }
    }

    function deleteTask(i) {
        weeklyTasks[selectedTaskWeekday].splice(i, 1);
        saveWeeklyTasks();
        renderTasks(lastMinute);
    }

    function updateClock() {
        try {
            const now = new Date(Date.now() + timeOffset);
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');
            const ss = String(now.getSeconds()).padStart(2, '0');
            const timeStr = `${hh}:${mm}`;

            const clockEl = document.getElementById('clock');
            const dateEl = document.getElementById('date');
            if (clockEl) clockEl.innerText = `${hh}:${mm}:${ss}`;
            if (dateEl) dateEl.innerText = now.toLocaleDateString('zh-TW', { weekday: 'short', month: 'short', day: 'numeric' });
            
            globalCurrentTimeSec = (now.getHours() * 3600) + (now.getMinutes() * 60) + now.getSeconds();
            globalCurrentMs = now.getMilliseconds();

            const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
            if (todayKey !== lastDateKey) {
                lastDateKey = todayKey;
                isManualTaskDayView = false;
                selectedTaskWeekday = getAutoDetectWeekday();
                tasks = weeklyTasks[selectedTaskWeekday];
                updateWeekTabsUI();
                try { renderTargetDays(); } catch (e) {}
            }

            if (timeStr !== lastMinute) {
                const todayTasks = weeklyTasks[getAutoDetectWeekday()] || [];
                tasks = weeklyTasks[selectedTaskWeekday] || [];
                renderTasks(timeStr);
                if (todayTasks.some(t => t.time === timeStr)) playWinnerTone();
                const noteTrigger = scheduledNotes.find(n => n.time === timeStr);
                if (noteTrigger) {
                    playWinnerTone();
                    const wbEl = document.getElementById('whiteboard');
                    if (wbEl) wbEl.value = noteTrigger.content;
                    try { localStorage.setItem('teacher_notes', noteTrigger.content); } catch (e) {}
                }
                lastMinute = timeStr;
                updateSchoolStatus(timeStr);
            }
        } catch (err) {
            console.error('Clock tick error:', err);
        }
    }

    function switchMode(m) {
        currentMainMode = m;
        document.getElementById('whiteboard-container').style.display = m==='whiteboard'?'flex':'none';
        document.getElementById('points-system').style.display = m==='points'?'flex':'none';
        document.getElementById('light-system').style.display = m==='light'?'flex':'none';
        document.getElementById('noise-system').style.display = m==='noise'?'flex':'none';
        document.getElementById('countdown-system').style.display = m==='countdown'?'block':'none';
        document.getElementById('custom-timer-system').style.display = m==='custom-timer'?'block':'none';
        document.getElementById('marquee-system').style.display = m==='marquee'?'flex':'none';
        document.getElementById('target-days-system').style.display = m==='target-days'?'flex':'none';
        const __gSys = document.getElementById('guild-system'); if (__gSys) __gSys.style.display = m==='guild'?'flex':'none';
        
        const tabIds = ['tab-wb', 'tab-points', 'tab-light', 'tab-noise', 'tab-countdown', 'tab-custom-timer', 'tab-marquee', 'tab-target-days', 'tab-guild'];
        tabIds.forEach(id => {
            const btn = document.getElementById(id);
            if(btn) btn.classList.remove('btn-active');
        });

        if (m === 'whiteboard') document.getElementById('tab-wb').classList.add('btn-active');
        if (m === 'points') {
            document.getElementById('tab-points').classList.add('btn-active');
            renderPointsSystem();
        }
        if (m === 'light') document.getElementById('tab-light').classList.add('btn-active');
        if (m === 'noise') document.getElementById('tab-noise').classList.add('btn-active');
        if (m === 'countdown') {
            document.getElementById('tab-countdown').classList.add('btn-active');
            startCountdownLoop();
        }
        if (m === 'custom-timer') document.getElementById('tab-custom-timer').classList.add('btn-active');
        if (m === 'marquee') {
            document.getElementById('tab-marquee').classList.add('btn-active');
            renderMarqueeContent();
            if (mqPosX === null) {
                requestAnimationFrame(() => resetMarqueePosition());
            }
            startMarqueeLoop();
        }
        if (m === 'target-days') {
            document.getElementById('tab-target-days').classList.add('btn-active');
            renderTargetDays();
        }
        if (m === 'guild') {
            const gTab = document.getElementById('tab-guild');
            if (gTab) gTab.classList.add('btn-active');
            if (typeof renderGuildSystem === 'function') renderGuildSystem();
        }
        
        document.getElementById('wb-sub-toolbar').style.display = m==='whiteboard'?'flex':'none';
        if(m==='light') renderBalls();
        if(m==='custom-timer') renderTimerRedLights();
        
        const modeTitles = { 
            whiteboard: '📝 白板 ', 
            points: '⭐ 加分 ',
            light: '💡 紅燈 ', 
            noise: '🔊 音量 ', 
            countdown: '⏳ 任務 ',
            'custom-timer': '⏱️ 計時 ',
            marquee: '📢 跑馬燈',
            'target-days': '📆 倒數日',
            guild: '🛡️ 公會'
        };
        document.getElementById('mode-title').innerText = modeTitles[m] || '📝 白板';
    }

    let cdRafId = null;
    function startCountdownLoop() {
        if (cdRafId !== null) return;
        function step() {
            if (currentMainMode !== 'countdown') {
                cdRafId = null;
                return;
            }
            cdRafId = requestAnimationFrame(step);

            const mainTitle = document.getElementById('cd-main-title');
            const timeInfo = document.getElementById('cd-time-info');
            const timeLeft = document.getElementById('cd-time-left');
            const nextPreview = document.getElementById('cd-next-preview');
            const progressBar = document.getElementById('cd-progress-bar');
            if (!mainTitle || !progressBar) return;
            
            const todaySchedule = weeklyTasks[getAutoDetectWeekday()] || [];
            if (todaySchedule.length === 0) { 
                mainTitle.innerText = "目前尚未設定任務 📢"; 
                timeInfo.innerText = "--:-- ~ --:--";
                progressBar.style.width = "0%";
                progressBar.style.background = "var(--bar-good)";
                timeLeft.innerText = "00 分 00 秒"; 
                nextPreview.innerText = "下一項任務：尚未排定";
                return; 
            }

            const now = new Date(Date.now() + timeOffset);
            const nowSec = (now.getHours() * 3600) + (now.getMinutes() * 60) + now.getSeconds();
            const nowMs = now.getMilliseconds();
            let currentTask = null; let nextTask = null;
            
            for (let i = 0; i < todaySchedule.length; i++) {
                const [h, m] = todaySchedule[i].time.split(':').map(Number);
                const taskSec = (h * 3600) + (m * 60);
                if (nowSec >= taskSec) { currentTask = todaySchedule[i]; nextTask = (i < todaySchedule.length - 1) ? todaySchedule[i+1] : null; }
            }

            if (!currentTask && todaySchedule.length > 0) {
                nextTask = todaySchedule[0]; const [nh, nm] = nextTask.time.split(':').map(Number); const diff = (nh * 3600 + nm * 60) - nowSec;
                mainTitle.innerText = `準備中：${nextTask.name}`; progressBar.style.width = "0%";
                const totalSec = Math.max(0, diff); timeLeft.innerText = `還有 ${Math.floor(totalSec / 60)} 分 ${totalSec % 60} 秒`; return;
            }

            if (currentTask) {
                mainTitle.innerText = currentTask.name;
                
                if (nextTask) {
                    const [ch, cm] = currentTask.time.split(':').map(Number); const [nh, nm] = nextTask.time.split(':').map(Number);
                    const startSec = (ch * 3600) + (cm * 60); const endSec = (nh * 3600) + (nm * 60);
                    
                    const nowSecWithMs = nowSec + (nowMs / 1000);
                    const denom = Math.max(1, endSec - startSec);
                    const pct = Math.max(0, Math.min(100, ((endSec - nowSecWithMs) / denom) * 100));
                    progressBar.style.width = pct + "%";
                    
                    if (pct > 50) {
                        progressBar.style.background = "var(--bar-good)";
                        progressBar.style.boxShadow = "inset 0 2px 4px rgba(255,255,255,0.4), inset 0 -3px 6px rgba(0,0,0,0.4), 0 0 15px rgba(16,185,129,0.4)";
                    } else if (pct > 20) {
                        progressBar.style.background = "var(--bar-warning)";
                        progressBar.style.boxShadow = "inset 0 2px 4px rgba(255,255,255,0.4), inset 0 -3px 6px rgba(0,0,0,0.4), 0 0 15px rgba(245,158,11,0.4)";
                    } else {
                        progressBar.style.background = "var(--bar-danger)";
                        progressBar.style.boxShadow = "inset 0 2px 4px rgba(255,255,255,0.4), inset 0 -3px 6px rgba(0,0,0,0.4), 0 0 15px rgba(239,68,68,0.5)";
                    }
                    
                    timeInfo.innerText = `${currentTask.time} ~ ${nextTask.time}`; 
                    nextPreview.innerText = `下一項任務：${nextTask.name} (${nextTask.time})`;
                    const diff = Math.max(0, endSec - nowSec);
                    timeLeft.innerText = `剩餘 ${Math.floor(diff / 60)} 分 ${String(diff % 60).padStart(2, '0')} 秒`;
                } else {
                    timeInfo.innerText = `${currentTask.time} ~ 今日最後一項`;
                    progressBar.style.width = "100%";
                    progressBar.style.background = "var(--bar-good)";
                    timeLeft.innerText = "進行中 ✨";
                    nextPreview.innerText = "下一項任務：今日行程已全部完成 🎉";
                }
            }
        }
        cdRafId = requestAnimationFrame(step);
    }

    /* ⏱️ 自由設定倒計時功能 */
    function updateCustomTimerDisplay() {
        const disp = document.getElementById('ct-display');
        const bar = document.getElementById('ct-progress-bar');
        if (!disp || !bar) return;

        // 以目標結束時間計算，不依賴背景分頁每秒準時執行 setInterval。
        if (isCtRunning && ctEndAt) ctRemainingSeconds = Math.max(0, Math.ceil((ctEndAt - Date.now()) / 1000));
        const mins = Math.floor(ctRemainingSeconds / 60);
        const secs = ctRemainingSeconds % 60;
        disp.innerText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

        const pct = ctTotalSeconds > 0 ? Math.max(0, Math.min(100, (ctRemainingSeconds / ctTotalSeconds) * 100)) : 0;
        bar.style.width = pct + '%';

        if (pct > 50) {
            bar.style.background = "var(--bar-good)";
            disp.style.color = "#38bdf8";
        } else if (pct > 20) {
            bar.style.background = "var(--bar-warning)";
            disp.style.color = "#fbbf24";
        } else {
            bar.style.background = "var(--bar-danger)";
            disp.style.color = "#f87171";
        }
    }

    function addTimerTime(secToAdd) {
        const add = Math.max(0, Number(secToAdd) || 0);
        if (isCtRunning && ctEndAt) {
            ctEndAt += add * 1000;
            ctRemainingSeconds = Math.max(0, Math.ceil((ctEndAt - Date.now()) / 1000));
            ctTotalSeconds += add;
            updateCustomTimerDisplay();
            return;
        }
        const minIn = document.getElementById('ct-min');
        const secIn = document.getElementById('ct-sec');
        let curTotal = (parseInt(minIn.value, 10) || 0) * 60 + (parseInt(secIn.value, 10) || 0) + add;
        minIn.value = Math.floor(curTotal / 60);
        secIn.value = curTotal % 60;
        ctTotalSeconds = curTotal;
        ctRemainingSeconds = curTotal;
        updateCustomTimerDisplay();
    }

    function toggleCustomTimer() {
        const btn = document.getElementById('ct-start-btn');
        if (isCtRunning) {
            updateCustomTimerDisplay();
            clearInterval(customTimerInterval);
            customTimerInterval = null;
            isCtRunning = false;
            ctEndAt = null;
            if (btn) { btn.innerText = '▶️ 繼續'; btn.className = 'btn btn-orange'; }
            return;
        }

        if (ctRemainingSeconds <= 0) {
            const m = parseInt(document.getElementById('ct-min').value, 10) || 0;
            const s = parseInt(document.getElementById('ct-sec').value, 10) || 0;
            ctTotalSeconds = m * 60 + s;
            ctRemainingSeconds = ctTotalSeconds;
        }
        if (ctRemainingSeconds <= 0) {
            alert("請先設定倒數時間！");
            return;
        }

        isCtRunning = true;
        ctEndAt = Date.now() + ctRemainingSeconds * 1000;
        if (btn) { btn.innerText = '⏸️ 暫停'; btn.className = 'btn btn-blue'; }
        updateCustomTimerDisplay();

        customTimerInterval = setInterval(() => {
            updateCustomTimerDisplay();
            if (ctRemainingSeconds <= 0) {
                clearInterval(customTimerInterval);
                customTimerInterval = null;
                isCtRunning = false;
                ctEndAt = null;
                if (btn) { btn.innerText = '▶️ 開始'; btn.className = 'btn btn-orange'; }
                playWinnerTone();
                setTimeout(playWinnerTone, 600);
            }
        }, 250);
    }

    function resetCustomTimer() {
        if (customTimerInterval) {
            clearInterval(customTimerInterval);
            customTimerInterval = null;
        }
        isCtRunning = false;
        ctEndAt = null;
        const btn = document.getElementById('ct-start-btn');
        if (btn) { btn.innerText = '▶️ 開始'; btn.className = 'btn btn-orange'; }
        const m = parseInt(document.getElementById('ct-min').value, 10) || 0;
        const s = parseInt(document.getElementById('ct-sec').value, 10) || 0;
        ctTotalSeconds = Math.max(1, m * 60 + s);
        ctRemainingSeconds = m * 60 + s;
        updateCustomTimerDisplay();
    }

    /* 🔊 音量偵測功能 */
    async function toggleNoiseDetection() {
        const startBtn = document.getElementById('noise-start-btn');
        const statusText = document.getElementById('noise-status-text');

        if (isNoiseLoopRunning) {
            isNoiseLoopRunning = false;
            if (noiseStream) {
                noiseStream.getTracks().forEach(t => t.stop());
                noiseStream = null;
            }
            smoothedNoiseVolume = 0;
            noiseIsOverThreshold = false;
            if (startBtn) { startBtn.innerText = '開啟音量偵測'; startBtn.className = 'btn btn-blue'; }
            if (statusText) { statusText.innerText = '音量偵測已暫停'; statusText.style.color = '#94a3b8'; }
            return;
        }

        try {
            initAudioContext();
            noiseStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const source = systemAudioCtx.createMediaStreamSource(noiseStream);
            noiseAnalyser = systemAudioCtx.createAnalyser();
            noiseAnalyser.fftSize = 256;
            source.connect(noiseAnalyser);

            isNoiseLoopRunning = true;
            if (startBtn) { startBtn.innerText = '⏹️ 停止偵測'; startBtn.className = 'btn btn-red'; }
            drawNoiseVisualizer();
        } catch (err) {
            alert("無法存取麥克風，請確認瀏覽器已允許麥克風權限！");
        }
    }

    function drawNoiseVisualizer() {
        if (!isNoiseLoopRunning) return;
        requestAnimationFrame(drawNoiseVisualizer);

        const canvas = document.getElementById('noise-canvas');
        const container = document.getElementById('noise-visualizer-container');
        const statusText = document.getElementById('noise-status-text');
        if (!canvas || !container || !noiseAnalyser) return;

        const rect = container.getBoundingClientRect();
        if (canvas.width !== rect.width || canvas.height !== rect.height) {
            canvas.width = rect.width;
            canvas.height = rect.height;
        }

        const ctx = canvas.getContext('2d');
        const bufferLength = noiseAnalyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        noiseAnalyser.getByteFrequencyData(dataArray);

        let sum = 0;
        for (let i = 0; i < bufferLength; i++) sum += dataArray[i];
        const avg = sum / bufferLength;

        const sens = parseFloat(document.getElementById('noise-sensitivity').value) || 5;
        const thresh = parseFloat(document.getElementById('noise-threshold').value) || 35;
        const rawVolume = Math.min(100, (avg / 128) * 100 * (sens / 5));
        // 平滑短暫尖峰，並使用較低的解除門檻，避免警示顏色快速閃爍。
        smoothedNoiseVolume = smoothedNoiseVolume === 0 ? rawVolume : smoothedNoiseVolume * 0.78 + rawVolume * 0.22;
        currentVolume = smoothedNoiseVolume;
        if (noiseIsOverThreshold) {
            if (currentVolume < thresh * 0.82) noiseIsOverThreshold = false;
        } else if (currentVolume >= thresh) {
            noiseIsOverThreshold = true;
        }

        let color = '#2ecc71';
        if (noiseIsOverThreshold) {
            color = '#e74c3c';
            statusString = '⚠️ 音量過大，請降低音量！';
        } else if (currentVolume >= thresh * 0.7) {
            color = '#f1c40f';
            statusString = '🔔 注意音量稍大';
        } else {
            color = '#2ecc71';
            statusString = '環境舒適 👍';
        }

        if (statusText) {
            statusText.innerText = statusString;
            statusText.style.color = color;
        }

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const cx = canvas.width / 2;
        const cy = canvas.height / 2;
        const baseRadius = Math.min(cx, cy) * 0.45 + currentVolume * 1.1;

        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.stroke();

        noiseParticles.forEach(p => {
            const r = baseRadius + Math.sin(performance.now() * 0.004 + p.angle * 4) * (4 + currentVolume * 0.25);
            const px = cx + Math.cos(p.angle) * r;
            const py = cy + Math.sin(p.angle) * r;
            ctx.beginPath();
            ctx.arc(px, py, p.size, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
        });
    }

    /* 🏫 狀態偵測、午休黑屏、全螢幕、主題與排程管理 */
	function updateSchoolStatus(timeStr) {
			const statusBox = document.getElementById('status-box');
			const periodEl = document.getElementById('current-period');
			if (!statusBox || !periodEl) return;

			// 學校標準作息時間表
			const periods = [
				{ start: "07:50", end: "08:00", name: "🏃 零時體育", isBreak: false },
				{ start: "08:00", end: "08:40", name: "🌅 早自習", isBreak: false },
				{ start: "08:40", end: "08:45", name: "☕ 下課休息", isBreak: true },
				{ start: "08:45", end: "09:25", name: "1️⃣ 第一節課", isBreak: false },
				{ start: "09:25", end: "09:35", name: "☕ 下課時間", isBreak: true },
				{ start: "09:35", end: "10:15", name: "2️⃣ 第二節課", isBreak: false },
				{ start: "10:15", end: "10:30", name: "🏃 大下課", isBreak: true },
				{ start: "10:30", end: "11:10", name: "3️⃣ 第三節課", isBreak: false },
				{ start: "11:10", end: "11:20", name: "☕ 下課時間", isBreak: true },
				{ start: "11:20", end: "12:00", name: "4️⃣ 第四節課", isBreak: false },
				{ start: "12:00", end: "12:40", name: "🍱 午餐時間", isBreak: true },
				{ start: "12:40", end: "13:20", name: "😴 午休時間", isBreak: false },
				{ start: "13:20", end: "13:30", name: "☕ 下課時間", isBreak: true },
				{ start: "13:30", end: "14:10", name: "5️⃣ 第五節課", isBreak: false },
				{ start: "14:10", end: "14:20", name: "☕ 下課時間", isBreak: true },
				{ start: "14:20", end: "15:00", name: "6️⃣ 第六節課", isBreak: false },
				{ start: "15:00", end: "15:20", name: "🧹 打掃時間", isBreak: true },
				{ start: "15:20", end: "16:00", name: "7️⃣ 第七節課", isBreak: false },
				{ start: "16:00", end: "18:00", name: "🎒 放學時間", isBreak: true }
			];

			const current = periods.find(p => timeStr >= p.start && timeStr < p.end);
			if (current) {
				periodEl.innerText = current.name;
				statusBox.style.background = current.isBreak ? 'var(--accent-color)' : 'var(--status-bg)';
			} else {
				periodEl.innerText = '🏫 非上課時段';
				statusBox.style.background = '#64748b';
			}
		}

    function toggleLunchMode() {
        const veil = document.getElementById('black-veil');
        if (veil) veil.classList.toggle('active');
    }

    function adjustTime() {
        const current = new Date(Date.now() + timeOffset);
        const hh = String(current.getHours()).padStart(2, '0');
        const mm = String(current.getMinutes()).padStart(2, '0');
        const input = prompt(`請輸入目前正確時間（24小時制，例如 08:30）：\n輸入「0」可恢復為系統預設時間。`, `${hh}:${mm}`);
        if (input === null) return;
        if (input.trim() === '0') {
            timeOffset = 0;
            try { localStorage.setItem('time_offset', '0'); } catch (e) {}
            lastMinute = '';
            updateClock();
            return;
        }
        const m = input.trim().match(/^(\d{1,2}):(\d{1,2})$/);
        if (!m) { alert("格式錯誤！請輸入如 08:30 的格式。"); return; }
        const target = new Date();
        target.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
        timeOffset = target.getTime() - Date.now();
        try { localStorage.setItem('time_offset', String(timeOffset)); } catch (e) {}
        lastMinute = '';
        updateClock();
    }

    function toggleFullScreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            if (document.exitFullscreen) document.exitFullscreen();
        }
    }

    function setTheme(primary, accent) {
        if (primary) themeData.p = primary;
        if (accent) themeData.a = accent;
        document.documentElement.style.setProperty('--primary-color', themeData.p);
        document.documentElement.style.setProperty('--accent-color', themeData.a);
        const pPick = document.getElementById('primary-picker');
        const aPick = document.getElementById('accent-picker');
        if (pPick) pPick.value = themeData.p;
        if (aPick) aPick.value = themeData.a;
        try { localStorage.setItem('theme_data', JSON.stringify(themeData)); } catch (e) {}
    }

    function openManager() {
        document.getElementById('modal-overlay').style.display = 'block';
        document.getElementById('manager-modal').style.display = 'flex';
        renderScheduledNotes();
    }

    function closeManager() {
        const m = document.getElementById('manager-modal');
        if (m) m.style.display = 'none';
        checkAndHideOverlay();
    }

    function addScheduledNote() {
        const time = document.getElementById('newNoteTime').value;
        const content = document.getElementById('newNoteContent').value;
        if (!time || !content.trim()) { alert("請填寫時間與白板內容！"); return; }
        scheduledNotes.push({ time, content });
        scheduledNotes.sort((a, b) => a.time.localeCompare(b.time));
        try { localStorage.setItem('scheduled_notes', JSON.stringify(scheduledNotes)); } catch (e) {}
        document.getElementById('newNoteContent').value = '';
        renderScheduledNotes();
    }

    function deleteScheduledNote(idx) {
        scheduledNotes.splice(idx, 1);
        try { localStorage.setItem('scheduled_notes', JSON.stringify(scheduledNotes)); } catch (e) {}
        renderScheduledNotes();
    }

    function renderScheduledNotes() {
        const list = document.getElementById('managerList');
        if (!list) return;
        if (scheduledNotes.length === 0) {
            list.innerHTML = `<div style="color:#94a3b8; text-align:center; padding:15px;">尚無白板換頁排程</div>`;
            return;
        }
        list.innerHTML = scheduledNotes.map((n, i) => `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:8px; border-bottom:1px solid #eee;">
                <div><strong>[${escapeHtml(n.time)}]</strong> ${escapeHtml(n.content.slice(0, 28))}</div>
                <button class="delete-btn" onclick="deleteScheduledNote(${i})">✕</button>
            </div>
        `).join('');
    }

    /* 🚀 系統初始化 */
    window.addEventListener('DOMContentLoaded', () => {
        setTheme(themeData.p, themeData.a);
        setColumns(wbColumns);
        applyWbDirection();

        document.querySelectorAll('.whiteboard-editor').forEach(el => {
            el.style.fontSize = wbFontSize + 'px';
        });
        const fontDisp = document.getElementById('wb-font-display');
        if (fontDisp) fontDisp.innerText = wbFontSize + 'px';

        // 載入白板各欄儲存內容
        const wb1 = document.getElementById('whiteboard');
        if (wb1) {
            wb1.value = localStorage.getItem('teacher_notes') || '';
            wb1.addEventListener('input', () => {
                try { localStorage.setItem('teacher_notes', wb1.value); } catch (e) {}
            });
        }
        for (let i = 2; i <= 5; i++) {
            const wbCol = document.getElementById(`whiteboard-col-${i}`);
            if (wbCol) {
                wbCol.value = localStorage.getItem(`teacher_notes_col_${i}`) || '';
                wbCol.addEventListener('input', () => {
                    try { localStorage.setItem(`teacher_notes_col_${i}`, wbCol.value); } catch (e) {}
                });
            }
        }
        initWhiteboardDrawing();
        bindWhiteboardDrawingControls();

        // 號碼球大小滑桿綁定
        const ballSizeSlider = document.getElementById('ball-size');
        const sizeValLabel = document.getElementById('size-val');
        const savedBallSize = parseInt(localStorage.getItem('ball_size'), 10) || 100;
        if (ballSizeSlider) {
            ballSizeSlider.value = savedBallSize;
            document.documentElement.style.setProperty('--ball-size', savedBallSize + 'px');
            if (sizeValLabel) sizeValLabel.innerText = savedBallSize + ' px';
            ballSizeSlider.addEventListener('input', (e) => {
                const v = e.target.value;
                document.documentElement.style.setProperty('--ball-size', v + 'px');
                if (sizeValLabel) sizeValLabel.innerText = v + ' px';
                try { localStorage.setItem('ball_size', v); } catch (err) {}
            });
        }

        // 午餐工作欄位還原與自動儲存
        lunchInputIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.value = localStorage.getItem(`lunch_store_${id}`) || '';
                el.addEventListener('input', () => {
                    try { localStorage.setItem(`lunch_store_${id}`, el.value); } catch (e) {}
                });
            }
        });
        restoreLunchGroupOrder();

        // 音量偵測按鈕綁定
        const noiseStartBtn = document.getElementById('noise-start-btn');
        if (noiseStartBtn) noiseStartBtn.addEventListener('click', toggleNoiseDetection);

        // 自訂計時器輸入監聽
        ['ct-min', 'ct-sec'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('change', () => {
                    if (!isCtRunning) resetCustomTimer();
                });
            }
        });

        updateMemoPanelUICollapseState();
        updateWeekTabsUI();
        initMarqueeSystem();
        initTargetDaysSystem();
        setPointsCardWidth(pointsData.cardMinWidth || 165);
        renderBalls();
        renderPointsSystem();
        renderQuickScorePiP();
        resetCustomTimer();
        const saveStatus = document.getElementById('global-save-status');
        if (saveStatus) saveStatus.textContent = '資料已載入';

        updateClock();
        setInterval(updateClock, 250);
    });


/* =========================================================================
   🚀 V10.2 升級模組：雙密碼分流、個人存摺、百星自動追蹤、基金範本、樂透彩球開獎
   ========================================================================= */
let isStudentFinanceUnlocked = false;
let selectedPassbookStudentId = '';

(function initV101Extensions() {
    if (!pointsData.studentPassword) pointsData.studentPassword = '0000';
    if (pointsData.lottery && (!Array.isArray(pointsData.lottery.presets) || pointsData.lottery.presets.length === 0)) {
        pointsData.lottery.presets = JSON.parse(JSON.stringify(DEFAULT_LOTTERY_PRESETS));
    }
    pointsData.students.forEach(s => { if (!Array.isArray(s.passbook)) s.passbook = []; });
    pointsData.funds.forEach(f => {
        if (typeof f.earnedStarsCount !== 'number') f.earnedStarsCount = 0;
        if (typeof f.deductEventsCount !== 'number') f.deductEventsCount = 0;
        if (typeof f.targetEarnedStars !== 'number') f.targetEarnedStars = 0;
        if (typeof f.maxDeductEvents !== 'number') f.maxDeductEvents = -1;
    });
})();

function appendStudentPassbook(stu, category, title, delta) {
    if (!stu) return;
    if (!Array.isArray(stu.passbook)) stu.passbook = [];
    const nowStr = formatDateTimeShort(new Date(Date.now() + timeOffset));
    stu.passbook.unshift({
        id: 'pb_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        time: nowStr, category, title,
        delta: Number(delta) || 0,
        balance: Number(stu.stars) || 0
    });
    if (stu.passbook.length > 200) stu.passbook.length = 200;

    if (delta > 0 && (category === '課堂加星' || category === '手動調整')) {
        pointsData.funds.forEach(f => { f.earnedStarsCount = (Number(f.earnedStarsCount) || 0) + delta; });
    } else if (delta < 0 && (category === '課堂扣星' || category === '手動調整')) {
        pointsData.funds.forEach(f => { f.deductEventsCount = (Number(f.deductEventsCount) || 0) + 1; });
    }
}

adjustStudentStarsManually = function(studentId, delta) {
    if (!isStarAdminUnlocked) return;
    const stu = pointsData.students.find(s => s.id === studentId);
    if (!stu) return;
    stu.stars = (Number(stu.stars) || 0) + delta;
    appendStudentPassbook(stu, '手動調整', delta > 0 ? '教師手動加星' : '教師手動扣星', delta);
    evaluateAutoTitlesForAllStudents();
    savePointsData();
    playPointTone(delta > 0);
    renderPointsSystem();
};

const _origExecuteClassSettlement = executeClassSettlement;
executeClassSettlement = function() {
    const beforeMap = new Map(pointsData.students.map(s => [s.id, Number(s.stars) || 0]));
    _origExecuteClassSettlement();
    pointsData.students.forEach(s => {
        const diff = (Number(s.stars) || 0) - (beforeMap.get(s.id) || 0);
        if (diff > 0) appendStudentPassbook(s, '課堂加星', '課堂積分結算獲得', diff);
        else if (diff < 0) appendStudentPassbook(s, '課堂扣星', '課堂積分結算扣星', diff);
    });
    savePointsData();
};

function canOperateStudentActions() { return isStudentFinanceUnlocked || isStarAdminUnlocked; }

function requireStudentActionAuth(actionLabel) {
    if (canOperateStudentActions()) return true;
    alert('🔒 【' + actionLabel + '】需要學生操作解鎖！\n請先點擊右上角「🎓 學生操作鎖」輸入學生密碼或教師登入。');
    toggleStudentFinanceLock();
    return false;
}

function toggleStudentFinanceLock() {
    if (isStudentFinanceUnlocked) {
        isStudentFinanceUnlocked = false;
        const btn = document.getElementById('pts-student-lock-btn');
        if (btn) { btn.innerText = '🎓 學生操作鎖'; btn.className = 'btn btn-blue'; }
        renderPointsSystem();
        return;
    }
    document.getElementById('modal-overlay').style.display = 'block';
    const m = document.getElementById('student-pwd-modal');
    if (m) m.style.display = 'flex';
    const inp = document.getElementById('student-pwd-verify-input');
    if (inp) { inp.value = ''; inp.focus(); }
}

function closeStudentPwdModal() {
    const m = document.getElementById('student-pwd-modal');
    if (m) m.style.display = 'none';
    checkAndHideOverlay();
}

function submitStudentPwdLogin() {
    const inp = document.getElementById('student-pwd-verify-input');
    const pwd = inp ? inp.value : '';
    if (pwd === (pointsData.studentPassword || '0000') || pwd === pointsData.adminPassword) {
        isStudentFinanceUnlocked = true;
        const btn = document.getElementById('pts-student-lock-btn');
        if (btn) { btn.innerText = '🔓 學生已解鎖'; btn.className = 'btn btn-green'; }
        closeStudentPwdModal();
        playWinnerTone();
        renderPointsSystem();
    } else {
        alert('❌ 學生操作密碼錯誤！');
        if (inp) { inp.value = ''; inp.focus(); }
    }
}

function updateStudentFinancePassword() {
    if (!isStarAdminUnlocked) { alert('請先登入「🔐 教師後台」才能修改學生密碼！'); return; }
    const newPwd = document.getElementById('new-student-pwd-input').value.trim();
    if (!newPwd) { alert('請輸入新學生密碼！'); return; }
    pointsData.studentPassword = newPwd;
    savePointsData();
    document.getElementById('new-student-pwd-input').value = '';
    alert('✅ 學生兌獎與理財操作密碼已更新！');
}

const _origRedeemRewardForStudent = redeemRewardForStudent;
redeemRewardForStudent = function(stuId, rewardId) {
    if (!requireStudentActionAuth('兌換商品')) return;
    const stu = pointsData.students.find(s => s.id === stuId);
    const item = pointsData.rewards.find(r => r.id === rewardId);
    const beforeStars = stu ? Number(stu.stars) || 0 : 0;
    const prevUnlock = isStarAdminUnlocked;
    isStarAdminUnlocked = true;
    _origRedeemRewardForStudent(stuId, rewardId);
    isStarAdminUnlocked = prevUnlock;
    if (stu && item && Number(stu.stars) < beforeStars) {
        appendStudentPassbook(stu, '獎品兌換', '兌換「' + item.name + '」', -item.price);
        savePointsData();
    }
};

const _origRenderRewardsShop = renderRewardsShop;
renderRewardsShop = function() {
    if (isStudentFinanceUnlocked && !isStarAdminUnlocked && currentRewardsSubTab === 'shop') {
        isStarAdminUnlocked = true;
        _origRenderRewardsShop();
        isStarAdminUnlocked = false;
        const c = document.getElementById('pts-rewards-container');
        if (c) c.querySelectorAll('button[onclick*="restock"],button[onclick*="deleteReward"],button[onclick*="openEditReward"],button[onclick*="openSingleReward"],button[onclick*="openRewardsImport"]').forEach(b => b.style.display = 'none');
        return;
    }
    _origRenderRewardsShop();
};

const FUND_PRESET_TEMPLATES = [
    { name: '📶 班級百星挑戰基金', goalDesc: '期間內全班累計獲得滿 100 顆星星', price: 5, win: 4, lose: 3, days: 99, targetEarnedStars: 100, maxDeductEvents: -1 },
    { name: '🛡️ 日常表現穩健基金', goalDesc: '期間內全班扣星次數少於 5 次', price: 3, win: 1, lose: 1, days: 5, targetEarnedStars: 0, maxDeductEvents: 4 },
    { name: '📚 作業準時繳交基金', goalDesc: '期間內全班作業 0 缺交（教師判定）', price: 4, win: 2, lose: 2, days: 5, targetEarnedStars: 0, maxDeductEvents: -1 },
    { name: '⚡ 段考衝刺加碼基金', goalDesc: '全班平均達標或累計破 150 星', price: 6, win: 6, lose: 4, days: 7, targetEarnedStars: 150, maxDeductEvents: -1 }
];

function applyFundPresetTemplate(idx) {
    const t = FUND_PRESET_TEMPLATES[idx];
    if (!t) return;
    document.getElementById('fn-new-name').value = t.name;
    document.getElementById('fn-new-goal').value = t.goalDesc;
    document.getElementById('fn-new-price').value = t.price;
    document.getElementById('fn-new-win').value = t.win;
    document.getElementById('fn-new-lose').value = t.lose;
    document.getElementById('fn-new-days').value = t.days;
    document.getElementById('fn-new-target-stars').value = t.targetEarnedStars;
    document.getElementById('fn-new-max-deduct').value = t.maxDeductEvents;
}

renderFinanceSystem = function() {
    const container = document.getElementById('pts-finance-container');
    if (!container) return;
    const nowMs = Date.now() + timeOffset;
    const maturedCount = pointsData.deposits.filter(d => nowMs >= d.unlockAt).length;

    const subTabsHtml = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div class="fin-subtabs" style="flex:1;">
                <button type="button" class="fin-subtab-btn ${currentFinanceSubTab === 'deposit' ? 'active' : ''}" onclick="switchFinanceSubTab('deposit')">
                    🏦 A. 星星定存 ${maturedCount > 0 ? `<span style="background:#10b981; color:#fff; padding:1px 6px; border-radius:999px; font-size:0.75rem;">${maturedCount} 到期</span>` : ''}
                </button>
                <button type="button" class="fin-subtab-btn ${currentFinanceSubTab === 'funds' ? 'active' : ''}" onclick="switchFinanceSubTab('funds')">
                    📈 B. 主題基金 (${pointsData.funds.length})
                </button>
                <button type="button" class="fin-subtab-btn ${currentFinanceSubTab === 'lottery' ? 'active' : ''}" onclick="switchFinanceSubTab('lottery')">
                    🎰 C. 幸運樂透
                </button>
                <button type="button" class="fin-subtab-btn ${currentFinanceSubTab === 'passbook' ? 'active' : ''}" onclick="switchFinanceSubTab('passbook')">
                    📒 D. 個人存摺
                </button>
            </div>
            <span style="font-size:0.82rem; font-weight:bold; color:${isStarAdminUnlocked ? '#15803d' : (isStudentFinanceUnlocked ? '#1d4ed8' : '#dc2626')};">
                ${isStarAdminUnlocked ? '🔓 教師全權限模式' : (isStudentFinanceUnlocked ? '🎓 學生已解鎖（可購買／定存／抽樂透）' : '🔒 已上鎖（購買需學生密碼／設定需教師密碼）')}
            </span>
        </div>
    `;

    if (currentFinanceSubTab === 'deposit') {
        container.innerHTML = subTabsHtml + buildDepositTabHtml(nowMs);
        updateDepositPreview();
    } else if (currentFinanceSubTab === 'funds') {
        container.innerHTML = subTabsHtml + buildFundsTabHtmlV101();
    } else if (currentFinanceSubTab === 'lottery') {
        container.innerHTML = subTabsHtml + buildLotteryTabHtml();
    } else {
        container.innerHTML = subTabsHtml + buildPassbookTabHtml();
    }
};

function buildFundsTabHtmlV101() {
    const adminCreateHtml = isStarAdminUnlocked ? `
        <div class="fin-box" style="background:#fffbeb; border-color:#f59e0b;">
            <div style="font-weight:900; color:#92400e;">⚙️ 教師開設主題基金（含一鍵套用常見方案）</div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                <span style="font-size:0.84rem; font-weight:bold; color:#78350f;">📌 快速套用範本：</span>
                ${FUND_PRESET_TEMPLATES.map((t, i) => `<button type="button" class="chip-btn" style="background:#fff; border:1px solid #f59e0b; color:#92400e; font-weight:bold;" onclick="applyFundPresetTemplate(${i})">${escapeHtml(t.name)}</button>`).join('')}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <input type="text" id="fn-new-name" placeholder="基金名稱 (如: 📶 班級百星挑戰基金)" style="flex:1.3; min-width:170px; padding:6px 10px; border:1.5px solid #cbd5e1; border-radius:7px; font-weight:bold;">
                <input type="text" id="fn-new-goal" placeholder="達標條件說明" style="flex:1.5; min-width:180px; padding:6px 10px; border:1.5px solid #cbd5e1; border-radius:7px; font-weight:bold;">
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                <label style="font-size:0.85rem; font-weight:bold;">每張價：<input type="number" id="fn-new-price" value="5" min="1" style="width:50px; padding:4px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center;"> ⭐</label>
                <label style="font-size:0.85rem; font-weight:bold; color:#15803d;">成功賺：<input type="number" id="fn-new-win" value="4" min="1" style="width:50px; padding:4px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center;"> ⭐</label>
                <label style="font-size:0.85rem; font-weight:bold; color:#dc2626;">失敗賠：<input type="number" id="fn-new-lose" value="3" min="0" style="width:50px; padding:4px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center;"> ⭐</label>
                <label style="font-size:0.85rem; font-weight:bold;">天數：<input type="number" id="fn-new-days" value="5" min="1" style="width:50px; padding:4px; border:1.5px solid #cbd5e1; border-radius:6px; text-align:center;"> 天</label>
                <label style="font-size:0.85rem; font-weight:bold; color:#1d4ed8;">自動追蹤累計星：<input type="number" id="fn-new-target-stars" value="100" min="0" style="width:58px; padding:4px; border:1.5px solid #93c5fd; border-radius:6px; text-align:center;"> ⭐</label>
                <label style="font-size:0.85rem; font-weight:bold; color:#7c3aed;">扣星上限(-1不限)：<input type="number" id="fn-new-max-deduct" value="-1" min="-1" style="width:52px; padding:4px; border:1.5px solid #c4b5fd; border-radius:6px; text-align:center;"> 次</label>
                <button type="button" class="btn btn-orange" style="padding:6px 14px;" onclick="createClassFundV101()">➕ 開設基金</button>
            </div>
        </div>
    ` : '';

    const stuOptions = pointsData.students.map(s => `<option value="${s.id}">${escapeHtml(String(s.num))}號 ${escapeHtml(s.name)}（⭐${Number(s.stars) || 0}）</option>`).join('');
    const fundsHtml = pointsData.funds.length === 0
        ? `<div style="text-align:center; padding:30px; color:#64748b; font-weight:bold;">目前尚未開設任何班級基金</div>`
        : `<div style="display:flex; flex-direction:column; gap:10px;">` + pointsData.funds.map(f => {
            const daysLeft = Math.max(0, getDaysDifference(f.endDate));
            const holdings = Array.isArray(f.holdings) ? f.holdings : [];
            const totalUnits = holdings.reduce((acc, h) => acc + (Number(h.units) || 0), 0);
            const earned = Number(f.earnedStarsCount) || 0;
            const targetStars = Number(f.targetEarnedStars) || 0;
            const deducts = Number(f.deductEventsCount) || 0;
            const maxDeduct = (typeof f.maxDeductEvents === 'number') ? f.maxDeductEvents : -1;

            let trackerHtml = '';
            if (targetStars > 0 || maxDeduct >= 0) {
                const pct = targetStars > 0 ? Math.min(100, Math.round((earned / targetStars) * 100)) : 0;
                trackerHtml = `
                    <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:8px 12px; display:flex; flex-direction:column; gap:5px;">
                        <div style="display:flex; justify-content:space-between; font-size:0.86rem; font-weight:900; color:#166534; flex-wrap:wrap; gap:8px;">
                            ${targetStars > 0 ? `<span>📊 系統自動累計獲得星星：<strong>${earned} / ${targetStars} 顆⭐ (${pct}%)</strong> ${earned >= targetStars ? '✅ 已達百星門檻！' : ''}</span>` : ''}
                            ${maxDeduct >= 0 ? `<span>🛡️ 系統自動累計扣星次數：<strong>${deducts} / 容許上限 ${maxDeduct} 次</strong> ${deducts <= maxDeduct ? '✅ 符合紀律' : '⚠️ 已超標'}</span>` : ''}
                        </div>
                        ${targetStars > 0 ? `<div style="width:100%; height:10px; background:#dcfce7; border-radius:999px; overflow:hidden;"><div style="width:${pct}%; height:100%; background:linear-gradient(90deg,#22c55e,#16a34a);"></div></div>` : ''}
                    </div>
                `;
            }

            const holdersChips = holdings.length === 0
                ? `<span style="color:#94a3b8; font-size:0.84rem;">尚無人申購</span>`
                : holdings.map(h => `<span style="background:#eff6ff; border:1px solid #93c5fd; color:#1e3a8a; padding:3px 9px; border-radius:999px; font-size:0.83rem; font-weight:bold;">${escapeHtml(String(h.studentNum))}號 ${escapeHtml(h.studentName)}：<strong>${h.units} 張</strong></span>`).join('');

            const adminSettleBtns = isStarAdminUnlocked ? `
                <div style="display:flex; gap:6px; flex-wrap:wrap; padding-top:6px; border-top:1px dashed #cbd5e1; justify-content:flex-end;">
                    <button type="button" class="btn btn-green" style="padding:5px 12px; font-size:0.84rem;" onclick="settleClassFund('${f.id}', true)">🎉 結算達成 (+${f.winDelta}⭐/張)</button>
                    <button type="button" class="btn btn-red" style="padding:5px 12px; font-size:0.84rem;" onclick="settleClassFund('${f.id}', false)">📉 結算未達標 (-${f.loseDelta}⭐/張)</button>
                    <button type="button" class="btn btn-gray" style="padding:5px 9px; font-size:0.82rem;" onclick="deleteClassFund('${f.id}')">✕</button>
                </div>
            ` : '';

            return `
                <div class="fin-box" style="border-left:6px solid #3b82f6;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
                        <div>
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span style="font-weight:900; font-size:1.12rem; color:#0f172a;">📈 ${escapeHtml(f.name)}</span>
                                <span style="background:#fef3c7; color:#b45309; padding:2px 8px; border-radius:6px; font-size:0.82rem; font-weight:900;">每張 ⭐ ${f.unitPrice}</span>
                                <span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:6px; font-size:0.82rem; font-weight:900;">成功 +${f.winDelta}⭐</span>
                                <span style="background:#fee2e2; color:#dc2626; padding:2px 8px; border-radius:6px; font-size:0.82rem; font-weight:900;">失敗 -${f.loseDelta}⭐</span>
                            </div>
                            <div style="font-size:0.9rem; color:#334155; font-weight:bold; margin-top:4px;">🎯 達標條件：${escapeHtml(f.goalDesc || '達成班級目標')}</div>
                        </div>
                        <div style="text-align:right;">
                            <span style="background:#e0f2fe; color:#0369a1; padding:4px 10px; border-radius:8px; font-weight:900; font-size:0.86rem;">⏳ 剩餘 ${daysLeft} 天（${escapeHtml(f.endDate)}）</span>
                            <div style="font-size:0.82rem; color:#475569; font-weight:bold; margin-top:4px;">累計申購：${holdings.length} 人 / 共 ${totalUnits} 張</div>
                        </div>
                    </div>
                    ${trackerHtml}
                    ${pointsData.students.length > 0 ? `
                        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; background:#f8fafc; padding:8px 10px; border-radius:8px; border:1px solid #e2e8f0;">
                            <select id="fn-buy-stu-${f.id}" style="flex:1.2; min-width:150px; padding:6px; border:1.5px solid #cbd5e1; border-radius:6px; font-weight:bold;">${stuOptions}</select>
                            <label style="font-size:0.88rem; font-weight:bold;">申購張數：<input type="number" id="fn-buy-units-${f.id}" value="1" min="1" max="50" style="width:55px; padding:6px; border:1.5px solid #3b82f6; border-radius:6px; text-align:center; font-weight:900;"> 張</label>
                            <button type="button" class="btn btn-blue" style="padding:6px 14px;" onclick="buyClassFundUnits('${f.id}')">🛒 申購基金</button>
                        </div>
                    ` : ''}
                    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                        <span style="font-size:0.82rem; font-weight:bold; color:#475569;">👥 當前股東：</span>${holdersChips}
                    </div>
                    ${adminSettleBtns}
                </div>
            `;
        }).join('') + `</div>`;
    return adminCreateHtml + fundsHtml;
}

function createClassFundV101() {
    if (!isStarAdminUnlocked) return;
    const name = document.getElementById('fn-new-name').value.trim();
    const goalDesc = document.getElementById('fn-new-goal').value.trim();
    const unitPrice = Math.max(1, parseInt(document.getElementById('fn-new-price').value, 10) || 1);
    const winDelta = Math.max(1, parseInt(document.getElementById('fn-new-win').value, 10) || 1);
    const loseDelta = Math.max(0, parseInt(document.getElementById('fn-new-lose').value, 10) || 0);
    const days = Math.max(1, parseInt(document.getElementById('fn-new-days').value, 10) || 1);
    const targetEarnedStars = Math.max(0, parseInt(document.getElementById('fn-new-target-stars').value, 10) || 0);
    const maxDeductEvents = parseInt(document.getElementById('fn-new-max-deduct').value, 10);
    if (!name) { alert('請輸入基金名稱！'); return; }
    const targetDate = new Date(Date.now() + timeOffset + days * 24 * 60 * 60 * 1000);
    const endDate = targetDate.getFullYear() + '-' + String(targetDate.getMonth() + 1).padStart(2, '0') + '-' + String(targetDate.getDate()).padStart(2, '0');
    pointsData.funds.push({
        id: 'fund_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name, goalDesc, unitPrice, winDelta, loseDelta, endDate,
        targetEarnedStars, maxDeductEvents: isNaN(maxDeductEvents) ? -1 : maxDeductEvents,
        earnedStarsCount: 0, deductEventsCount: 0, holdings: []
    });
    savePointsData(); renderFinanceSystem(); playWinnerTone();
}

const _origSignDepositContract = signDepositContract;
signDepositContract = function() {
    if (!requireStudentActionAuth('簽訂星星定存')) return;
    const stuId = document.getElementById('dp-sign-stu').value;
    const amt = Math.max(1, parseInt(document.getElementById('dp-sign-amount').value, 10) || 1);
    const plan = pointsData.depositPlans.find(p => p.id === document.getElementById('dp-sign-plan').value);
    const stu = pointsData.students.find(s => s.id === stuId);
    const before = stu ? stu.stars : 0;
    _origSignDepositContract();
    if (stu && stu.stars < before && plan) {
        appendStudentPassbook(stu, '定存銀行', '簽訂「' + plan.name + '」定存本金', -amt);
        savePointsData();
    }
};

const _origClaimMaturedDeposit = claimMaturedDeposit;
claimMaturedDeposit = function(contractId) {
    if (!requireStudentActionAuth('領取定存到期本利')) return;
    const c = pointsData.deposits.find(x => x.id === contractId);
    const stu = c ? pointsData.students.find(s => s.id === c.studentId) : null;
    _origClaimMaturedDeposit(contractId);
    if (c && stu) {
        appendStudentPassbook(stu, '定存銀行', '定存「' + c.planName + '」到期領回本利', c.principal + c.interest);
        savePointsData();
    }
};

const _origBuyClassFundUnits = buyClassFundUnits;
buyClassFundUnits = function(fundId) {
    if (!requireStudentActionAuth('申購主題基金')) return;
    const f = pointsData.funds.find(x => x.id === fundId);
    const stuId = document.getElementById('fn-buy-stu-' + fundId).value;
    const units = Math.max(1, parseInt(document.getElementById('fn-buy-units-' + fundId).value, 10) || 1);
    const stu = pointsData.students.find(s => s.id === stuId);
    const before = stu ? stu.stars : 0;
    _origBuyClassFundUnits(fundId);
    if (stu && f && stu.stars < before) {
        appendStudentPassbook(stu, '主題基金', '申購「' + f.name + '」' + units + ' 張', -(units * f.unitPrice));
        savePointsData();
    }
};

const _origSettleClassFund = settleClassFund;
settleClassFund = function(fundId, isSuccess) {
    if (!isStarAdminUnlocked) return;
    const f = pointsData.funds.find(x => x.id === fundId);
    const snapshot = f ? JSON.parse(JSON.stringify(f)) : null;
    _origSettleClassFund(fundId, isSuccess);
    if (snapshot && !pointsData.funds.some(x => x.id === fundId)) {
        (snapshot.holdings || []).forEach(h => {
            const stu = pointsData.students.find(s => s.id === h.studentId);
            const payout = Math.max(0, h.units * snapshot.unitPrice + (isSuccess ? h.units * snapshot.winDelta : -(h.units * snapshot.loseDelta)));
            if (stu && payout > 0) appendStudentPassbook(stu, '主題基金', '基金「' + snapshot.name + '」' + (isSuccess ? '達標分紅' : '未達標退回'), payout);
        });
        savePointsData();
    }
};

const _origBuyLotteryTicket = buyLotteryTicket;
buyLotteryTicket = function() {
    if (!requireStudentActionAuth('購買班級樂透')) return;
    const lot = pointsData.lottery;
    const stuId = document.getElementById('lot-buy-stu').value;
    const stu = pointsData.students.find(s => s.id === stuId);
    const before = stu ? stu.stars : 0;
    _origBuyLotteryTicket();
    if (stu && stu.stars < before) {
        appendStudentPassbook(stu, '幸運樂透', '購買「' + lot.title + '」彩券', -lot.ticketPrice);
        savePointsData();
    }
};

drawClassLottery = function() {
    if (!isStarAdminUnlocked) return;
    const lot = pointsData.lottery;
    if (lot.isDrawn) return;
    if (lot.tickets.length === 0) { alert('目前尚無任何同學購買本期樂透，無法開獎！'); return; }

    const pool = [];
    lot.prizes.forEach(p => { for (let i = 0; i < (Number(p.count) || 0); i++) pool.push({ label: p.label, reward: Number(p.reward) || 0 }); });
    while (pool.length < Math.max(lot.totalTickets, lot.tickets.length)) pool.push({ label: '銘謝惠顧 (0⭐)', reward: 0 });
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }

    const assignments = lot.tickets.map((t, idx) => {
        const drawn = pool[idx] || { label: '銘謝惠顧 (0⭐)', reward: 0 };
        t.prizeLabel = drawn.label;
        t.wonAmount = drawn.reward;
        if (drawn.reward > 0) {
            const stu = pointsData.students.find(s => s.id === t.studentId);
            if (stu) {
                stu.stars = (Number(stu.stars) || 0) + drawn.reward;
                appendStudentPassbook(stu, '幸運樂透', '樂透中獎：' + drawn.label, drawn.reward);
            }
        }
        return { ticket: t, drawn };
    });

    lot.isDrawn = true;
    evaluateAutoTitlesForAllStudents();
    savePointsData();
    renderFinanceSystem();

    const stageModal = document.getElementById('lottery-draw-stage-modal');
    const drumBox = document.getElementById('lotto-drum-box');
    const revealList = document.getElementById('lotto-reveal-list');
    const statusEl = document.getElementById('lotto-stage-status');
    const closeBtn = document.getElementById('lotto-stage-close-btn');

    document.getElementById('lotto-stage-title').innerText = '🎰 【' + lot.title + '】現場彩球開獎！';
    closeBtn.style.display = 'none';
    revealList.innerHTML = '';
    statusEl.innerText = '🎱 彩球池高速滾動攪拌中...';

    drumBox.innerHTML = lot.tickets.map(t => `
        <div class="lotto-ball bouncing" id="lotto-ball-${t.studentId}">
            <span style="font-size:0.84rem;">${escapeHtml(String(t.studentNum))}號</span>
            <span style="font-size:0.9rem;">${escapeHtml(t.studentName.slice(0, 3))}</span>
        </div>
    `).join('');

    document.getElementById('modal-overlay').style.display = 'block';
    stageModal.style.display = 'flex';
    playPointTone(true);

    const revealOrder = [...assignments].sort((a, b) => a.drawn.reward - b.drawn.reward);
    let step = 0;
    const timer = setInterval(() => {
        if (step >= revealOrder.length) {
            clearInterval(timer);
            statusEl.innerHTML = '🎉 全數獎項開獎完畢！中獎星星已自動匯入個人存摺！';
            closeBtn.style.display = 'inline-block';
            playWinnerTone();
            return;
        }
        const { ticket, drawn } = revealOrder[step];
        const ballEl = document.getElementById('lotto-ball-' + ticket.studentId);
        if (ballEl) { ballEl.classList.remove('bouncing'); ballEl.style.opacity = '0.35'; }
        const isWin = drawn.reward > 0;
        statusEl.innerHTML = isWin
            ? `✨ 抽出幸運彩球：【${ticket.studentNum}號 ${ticket.studentName}】獲得 <span style="color:#fde047;">${drawn.label}</span>！`
            : `🎱 抽出彩球：【${ticket.studentNum}號 ${ticket.studentName}】— ${drawn.label}`;

        const row = document.createElement('div');
        row.className = 'lotto-result-row';
        row.style.borderLeftColor = isWin ? '#fbbf24' : '#64748b';
        row.innerHTML = `<span style="font-weight:900;">🎱 ${escapeHtml(String(ticket.studentNum))}號 ${escapeHtml(ticket.studentName)}</span><span style="font-weight:900; color:${isWin ? '#fde047' : '#cbd5e1'};">${escapeHtml(drawn.label)}</span>`;
        revealList.prepend(row);
        playPointTone(isWin);
        step++;
    }, 850);
};

function closeLotteryStageModal() {
    const m = document.getElementById('lottery-draw-stage-modal');
    if (m) m.style.display = 'none';
    checkAndHideOverlay();
}

const _origCloseAllModals = closeAllModals;
closeAllModals = function() {
    closeStudentPwdModal();
    closeLotteryStageModal();
    _origCloseAllModals();
};

function buildPassbookTabHtml() {
    if (pointsData.students.length === 0) return '<div class="fin-box" style="text-align:center; color:#64748b; font-weight:bold;">尚無學生名單</div>';
    if (!selectedPassbookStudentId || !pointsData.students.some(s => s.id === selectedPassbookStudentId)) {
        selectedPassbookStudentId = pointsData.students[0].id;
    }
    const stu = pointsData.students.find(s => s.id === selectedPassbookStudentId);
    const records = Array.isArray(stu.passbook) ? stu.passbook : [];
    const stuOptions = pointsData.students.map(s =>
        `<option value="${s.id}" ${s.id === stu.id ? 'selected' : ''}>${escapeHtml(String(s.num))}號 ${escapeHtml(s.name)}（目前持有 ⭐${Number(s.stars) || 0}）</option>`
    ).join('');

    const rowsHtml = records.length === 0
        ? '<tr><td colspan="5" style="text-align:center; padding:24px; color:#64748b; font-weight:bold;">此同學尚無星星收支異動紀錄</td></tr>'
        : records.map(r => {
            const isPlus = r.delta >= 0;
            return `<tr>
                <td style="color:#64748b; font-size:0.82rem;">${escapeHtml(r.time)}</td>
                <td><span style="background:#f1f5f9; padding:2px 7px; border-radius:6px; font-weight:bold; font-size:0.8rem;">${escapeHtml(r.category)}</span></td>
                <td style="font-weight:bold; color:#0f172a;">${escapeHtml(r.title)}</td>
                <td style="font-weight:900; color:${isPlus ? '#16a34a' : '#dc2626'};">${isPlus ? '+' + r.delta : r.delta} ⭐</td>
                <td style="font-weight:900; color:#b45309;">⭐ ${r.balance}</td>
            </tr>`;
        }).join('');

    return `
        <div class="fin-box" style="border-color:#93c5fd;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="font-weight:900; font-size:1.05rem; color:#1e3a8a;">📒 查詢學生存摺：</span>
                    <select onchange="selectedPassbookStudentId=this.value; renderFinanceSystem();" style="padding:7px 12px; border:1.5px solid #3b82f6; border-radius:8px; font-weight:bold;">${stuOptions}</select>
                </div>
                <div style="background:#fef3c7; border:1.5px solid #f59e0b; padding:6px 14px; border-radius:999px; font-weight:900; color:#92400e;">當前可用餘額：⭐ ${Number(stu.stars) || 0} 顆</div>
            </div>
            <div style="max-height:360px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:10px;">
                <table class="passbook-table">
                    <thead><tr><th>時間</th><th>類別</th><th>交易摘要</th><th>收支變動</th><th>交易後餘額</th></tr></thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

