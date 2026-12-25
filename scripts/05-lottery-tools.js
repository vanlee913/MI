
(function() {
    let ptsLottoUsedIds = new Set();
    let ptsLottoWinners = [];
    let ptsLottoSpinning = false;
    let ptsLottoTimers = [];

    function getPtsLottoStudents() {
        return (typeof pointsData !== 'undefined' && Array.isArray(pointsData.students))
            ? pointsData.students
            : [];
    }

    function clearPtsLottoTimers() {
        ptsLottoTimers.forEach(id => {
            clearInterval(id);
            clearTimeout(id);
        });
        ptsLottoTimers = [];
    }

    function updatePtsLottoPoolBadge() {
        const badge = document.getElementById('pts-lotto-pool-badge');
        const modeEl = document.getElementById('pts-lotto-mode');
        const resetBtn = document.getElementById('pts-lotto-reset-btn');
        if (!badge || !modeEl) return;

        const all = getPtsLottoStudents();
        const mode = modeEl.value;
        if (mode === 'allow_repeat') {
            badge.textContent = `全班共 ${all.length} 人（可重複）`;
            badge.style.color = '#93c5fd';
            if (resetBtn) resetBtn.style.display = 'none';
        } else {
            const validIds = new Set(all.map(s => s.id));
            ptsLottoUsedIds.forEach(id => {
                if (!validIds.has(id)) ptsLottoUsedIds.delete(id);
            });
            const remain = all.filter(s => !ptsLottoUsedIds.has(s.id)).length;
            badge.textContent = `剩餘可抽：${remain} / ${all.length} 人`;
            badge.style.color = remain === 0 ? '#fca5a5' : '#86efac';
            if (resetBtn) resetBtn.style.display = 'inline-block';
        }
    }

    window.onPointsLotteryModeChange = function() {
        updatePtsLottoPoolBadge();
    };

    window.resetPointsLotteryPool = function() {
        if (ptsLottoSpinning) return;
        ptsLottoUsedIds.clear();
        updatePtsLottoPoolBadge();
        const ann = document.getElementById('pts-lotto-announcement');
        if (ann) {
            ann.className = 'pts-lotto-announcement';
            ann.textContent = '✅ 已重置抽籤名單池，全班同學皆可重新抽籤！';
        }
    };

    window.openPointsLotteryModal = function() {
        const all = getPtsLottoStudents();
        if (all.length === 0) {
            alert('尚未建立學生名單，請先在加分區點擊「👥 匯入名單」！');
            return;
        }
        const overlay = document.getElementById('modal-overlay');
        const modal = document.getElementById('pts-lottery-modal');
        if (overlay) overlay.style.display = 'block';
        if (modal) modal.style.display = 'flex';
        updatePtsLottoPoolBadge();

        // 若尚未有抽中結果，顯示待命滾輪畫面
        if (ptsLottoWinners.length === 0 && !ptsLottoSpinning) {
            const stage = document.getElementById('pts-lotto-stage');
            if (stage) {
                stage.innerHTML = `
                    <div class="pts-slot-reel" style="max-width:340px;">
                        <div class="pts-slot-window">
                            <div class="pts-slot-num">READY</div>
                            <div class="pts-slot-name">準備抽籤 🎰</div>
                        </div>
                        <div style="font-size:0.85rem; color:#94a3b8; font-weight:bold;">抽中後將停留在此畫面供立即加扣分</div>
                    </div>
                `;
            }
        }
    };

    window.closePointsLotteryModal = function() {
        clearPtsLottoTimers();
        ptsLottoSpinning = false;
        const modal = document.getElementById('pts-lottery-modal');
        if (modal) modal.style.display = 'none';
        if (typeof checkAndHideOverlay === 'function') {
            checkAndHideOverlay();
        } else {
            const overlay = document.getElementById('modal-overlay');
            if (overlay) overlay.style.display = 'none';
        }
    };

    function renderWinnerReelCard(reelEl, stu) {
        const score = Number(stu.score) || 0;
        const stars = Number(stu.stars) || 0;
        const step = (typeof currentPointsStep !== 'undefined') ? currentPointsStep : 1;
        const scoreCls = score > 0 ? 'pos' : (score < 0 ? 'neg' : '');
        const scoreStr = score > 0 ? `+${score}` : `${score}`;
        const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s => String(s));

        reelEl.className = 'pts-slot-reel stopped';
        reelEl.setAttribute('data-stu-id', stu.id);
        reelEl.innerHTML = `
            <div class="pts-slot-window">
                <div class="pts-slot-num">${esc(String(stu.num))} 號</div>
                <div class="pts-slot-name">${esc(stu.name)}</div>
            </div>
            <div class="pts-slot-score-area">
                <div style="display:flex; align-items:center; gap:8px;">
                    <span class="pts-slot-score-badge ${scoreCls}" id="pts-lotto-score-${esc(stu.id)}">本節：${scoreStr}</span>
                    <span style="font-size:0.86rem; font-weight:900; color:#fde047;">⭐ ${stars}</span>
                </div>
                <div class="pts-slot-actions">
                    <button type="button" class="pts-slot-btn-minus" onclick="adjustScoreFromLottery('${esc(stu.id)}', -1)">-${step} 分</button>
                    <button type="button" class="pts-slot-btn-plus" onclick="adjustScoreFromLottery('${esc(stu.id)}', 1)">+${step} 分</button>
                </div>
            </div>
        `;
    }

    window.adjustScoreFromLottery = function(stuId, direction) {
        if (typeof adjustStudentScore === 'function') {
            adjustStudentScore(stuId, direction);
        }
        const stu = getPtsLottoStudents().find(s => s.id === stuId);
        if (!stu) return;
        const badge = document.getElementById(`pts-lotto-score-${stuId}`);
        if (badge) {
            const score = Number(stu.score) || 0;
            badge.className = `pts-slot-score-badge ${score > 0 ? 'pos' : (score < 0 ? 'neg' : '')}`;
            badge.textContent = `本節：${score > 0 ? '+' + score : score}`;
        }
    };

    window.startPointsSlotLottery = function() {
        if (ptsLottoSpinning) return;
        const all = getPtsLottoStudents();
        if (all.length === 0) {
            alert('尚未建立學生名單！');
            return;
        }

        const mode = document.getElementById('pts-lotto-mode').value;
        const countInput = document.getElementById('pts-lotto-count');
        let drawCount = Math.max(1, Math.min(12, parseInt(countInput.value, 10) || 1));
        countInput.value = drawCount;

        let pool = (mode === 'no_repeat')
            ? all.filter(s => !ptsLottoUsedIds.has(s.id))
            : [...all];

        if (mode === 'no_repeat' && pool.length === 0) {
            if (confirm('所有學生都已經被抽過一輪囉！是否自動重置名單池並繼續抽籤？')) {
                ptsLottoUsedIds.clear();
                pool = [...all];
                updatePtsLottoPoolBadge();
            } else {
                return;
            }
        }

        if (mode === 'no_repeat' && drawCount > pool.length) {
            drawCount = pool.length;
            countInput.value = drawCount;
        }

        // 先決定抽中名單
        const selected = [];
        if (mode === 'no_repeat') {
            const shuffled = [...pool];
            for (let i = shuffled.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
            }
            for (let i = 0; i < drawCount; i++) {
                selected.push(shuffled[i]);
                ptsLottoUsedIds.add(shuffled[i].id);
            }
        } else {
            for (let i = 0; i < drawCount; i++) {
                const idx = Math.floor(Math.random() * pool.length);
                selected.push(pool[idx]);
            }
        }

        ptsLottoWinners = selected;
        ptsLottoSpinning = true;
        clearPtsLottoTimers();

        const spinBtn = document.getElementById('pts-lotto-spin-btn');
        const ann = document.getElementById('pts-lotto-announcement');
        const stage = document.getElementById('pts-lotto-stage');
        if (spinBtn) {
            spinBtn.disabled = true;
            spinBtn.textContent = '🎰 滾動開獎中...';
        }
        if (ann) {
            ann.className = 'pts-lotto-announcement';
            ann.textContent = '✨ 拉霸滾輪高速旋轉中，準備揭曉...';
        }

        stage.innerHTML = '';
        const reelElements = selected.map((_, idx) => {
            const reel = document.createElement('div');
            reel.className = 'pts-slot-reel spinning';
            reel.innerHTML = `
                <div class="pts-slot-window">
                    <div class="pts-slot-num">-- 號</div>
                    <div class="pts-slot-name">滾動中...</div>
                </div>
                <div style="font-size:0.82rem; color:#7dd3fc; font-weight:bold;">第 ${idx + 1} 輪</div>
            `;
            stage.appendChild(reel);
            return reel;
        });

        let stoppedCount = 0;
        const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s => String(s));

        selected.forEach((winner, idx) => {
            const reel = reelElements[idx];
            const numEl = reel.querySelector('.pts-slot-num');
            const nameEl = reel.querySelector('.pts-slot-name');

            const intervalId = setInterval(() => {
                const rnd = all[Math.floor(Math.random() * all.length)];
                if (numEl) numEl.textContent = `${esc(String(rnd.num))} 號`;
                if (nameEl) nameEl.textContent = rnd.name;
                if (typeof playRollTickTone === 'function' && idx === 0) {
                    playRollTickTone();
                }
            }, 65);
            ptsLottoTimers.push(intervalId);

            // 依序自動停止（第一輪約 1.5s，後面每輪間隔 0.55s）
            const stopDelay = 1450 + idx * 550;
            const timeoutId = setTimeout(() => {
                clearInterval(intervalId);
                renderWinnerReelCard(reel, winner);
                if (typeof playPointTone === 'function') playPointTone(true);

                stoppedCount++;
                if (stoppedCount === selected.length) {
                    ptsLottoSpinning = false;
                    if (spinBtn) {
                        spinBtn.disabled = false;
                        spinBtn.textContent = '🎰 再抽一次';
                    }
                    if (ann) {
                        const namesStr = selected.map(s => `${s.num}號 ${s.name}`).join('、');
                        ann.className = 'pts-lotto-announcement winner';
                        ann.textContent = `🎉 恭喜抽中：${namesStr}！請直接於下方卡片加扣分`;
                    }
                    if (typeof playWinnerTone === 'function') playWinnerTone();
                    updatePtsLottoPoolBadge();
                }
            }, stopDelay);
            ptsLottoTimers.push(timeoutId);
        });
    };
})();
