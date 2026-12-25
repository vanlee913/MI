
(() => {
  'use strict';
  const KEYS = {
    font: 'teacher_v107_font_size',
    density: 'teacher_v107_density',
    layout: 'teacher_v107_layout',
    lastNonFocus: 'teacher_v107_last_nonfocus_layout'
  };
  const read = (key, fallback) => { try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch (_) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };
  const body = document.body;
  let currentLayout = ['standard','compact','focus'].includes(read(KEYS.layout,'standard')) ? read(KEYS.layout,'standard') : 'standard';
  let lastNonFocus = ['standard','compact'].includes(read(KEYS.lastNonFocus,'standard')) ? read(KEYS.lastNonFocus,'standard') : 'standard';

  function closeMoreMenu() {
    const menu = document.getElementById('toolbar-more-panel-v107');
    const btn = document.getElementById('toolbar-more-btn-v107');
    if (menu) menu.classList.remove('is-open');
    if (btn) btn.setAttribute('aria-expanded','false');
  }
  function toggleMoreMenu(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('toolbar-more-panel-v107');
    const btn = document.getElementById('toolbar-more-btn-v107');
    if (!menu) return;
    const open = !menu.classList.contains('is-open');
    menu.classList.toggle('is-open', open);
    if (btn) btn.setAttribute('aria-expanded', String(open));
  }
  function openDisplaySettings() {
    closeMoreMenu();
    const overlay = document.getElementById('v107-display-overlay');
    if (overlay) overlay.style.display = 'flex';
    syncSettingsUI();
  }
  function closeDisplaySettings(event) {
    if (event && event.target !== event.currentTarget) return;
    const overlay = document.getElementById('v107-display-overlay');
    if (overlay) overlay.style.display = 'none';
  }
  function setChoiceGroup(groupId, attribute, value) {
    const root = document.getElementById(groupId);
    if (!root) return;
    root.querySelectorAll(`[${attribute}]`).forEach(btn => btn.setAttribute('aria-pressed', String(btn.getAttribute(attribute) === value)));
  }
  function applyFont(value, persist=true) {
    body.classList.remove('v107-font-large','v107-font-xlarge');
    if (value === 'large') body.classList.add('v107-font-large');
    if (value === 'xlarge') body.classList.add('v107-font-xlarge');
    if (persist) write(KEYS.font, value);
    setChoiceGroup('v107-font-choices','data-font',value);
  }
  function applyDensity(value, persist=true) {
    body.classList.remove('v107-density-comfortable','v107-density-compact');
    if (value === 'comfortable') body.classList.add('v107-density-comfortable');
    if (value === 'compact') body.classList.add('v107-density-compact');
    if (persist) write(KEYS.density, value);
    setChoiceGroup('v107-density-choices','data-density',value);
  }
  function ensureTeachingMode(on) {
    const isOn = body.classList.contains('v106-teaching-mode');
    if (isOn !== on && typeof window.toggleV106TeachingMode === 'function') window.toggleV106TeachingMode();
    syncTeachingButton();
  }
  function ensureSidebarCollapsed(on) {
    const isOn = body.classList.contains('v106-sidebar-collapsed');
    if (isOn !== on && typeof window.toggleV106Sidebar === 'function') window.toggleV106Sidebar();
    syncWindowButtons();
  }
  function ensureExpanded(on) {
    const isOn = body.classList.contains('points-expanded');
    if (isOn !== on && typeof window.togglePointsExpandMode === 'function') window.togglePointsExpandMode();
  }
  function setLayout(layout, persist=true) {
    if (!['standard','compact','focus'].includes(layout)) return;
    if (currentLayout !== 'focus' && layout === 'focus') {
      lastNonFocus = currentLayout;
      write(KEYS.lastNonFocus,lastNonFocus);
    }
    currentLayout = layout;
    body.classList.toggle('v107-layout-compact', layout === 'compact');
    body.classList.toggle('v107-layout-focus', layout === 'focus');
    if (layout === 'standard') {
      ensureTeachingMode(false);
      ensureSidebarCollapsed(false);
    } else {
      ensureTeachingMode(true);
      ensureSidebarCollapsed(true);
    }
    if (persist) write(KEYS.layout,layout);
    syncSettingsUI();
  }
  function restoreLayout() { setLayout(lastNonFocus || 'standard'); }
  function syncTeachingButton() {
    const btn = document.getElementById('teaching-mode-btn');
    if (!btn) return;
    const on = body.classList.contains('v106-teaching-mode');
    btn.innerHTML = `<span class="toolbar-icon">${on ? '🎒' : '🎓'}</span><span class="toolbar-btn-label">${on ? '備課模式' : '上課模式'}</span>`;
    btn.title = on ? '切回完整備課介面' : '切換為精簡課堂操作介面';
  }
  function syncWindowButtons() {
    const side = document.getElementById('sidebar-toggle-btn');
    const exp = document.getElementById('pts-expand-btn');
    if (side) {
      side.textContent = body.classList.contains('v106-sidebar-collapsed') ? '☷ 展開側欄' : '☷ 側欄';
      side.disabled = body.classList.contains('v107-layout-focus');
      side.title = body.classList.contains('v107-layout-focus') ? '請先離開專注投影版面，再調整側欄。' : '顯示／收起右側課表與午餐工作欄';
    }
    if (exp) {
      const on = body.classList.contains('points-expanded');
      exp.textContent = on ? '🗗 還原視窗' : '⛶ 放大視窗';
      exp.className = on ? 'btn btn-orange' : 'btn btn-gray';
    }
  }
  function syncSettingsUI() {
    setChoiceGroup('v107-layout-choices','data-layout',currentLayout);
    setChoiceGroup('v107-font-choices','data-font',read(KEYS.font,'normal'));
    setChoiceGroup('v107-density-choices','data-density',read(KEYS.density,'normal'));
    syncWindowButtons(); syncTeachingButton();
    const status = document.getElementById('v107-settings-status');
    if (status) status.textContent = `目前版面：${({standard:'標準教學',compact:'課堂精簡',focus:'專注投影'})[currentLayout]}；設定已自動儲存。`;
  }
  function setFont(value) { if (!['normal','large','xlarge'].includes(value)) return; applyFont(value); }
  function setDensity(value) { if (!['comfortable','normal','compact'].includes(value)) return; applyDensity(value); }
  function resetSettings() {
    applyFont('normal'); applyDensity('normal'); setLayout('standard');
  }
  function init() {
    const font = ['normal','large','xlarge'].includes(read(KEYS.font,'normal')) ? read(KEYS.font,'normal') : 'normal';
    const density = ['comfortable','normal','compact'].includes(read(KEYS.density,'normal')) ? read(KEYS.density,'normal') : 'normal';
    applyFont(font,false); applyDensity(density,false);
    // Apply the last-used layout without overwriting the user's saved font/density choices.
    const savedLayout = read(KEYS.layout, null);
    if (savedLayout && ['standard','compact','focus'].includes(savedLayout)) {
      setLayout(savedLayout,false);
    } else {
      currentLayout = 'standard';
      body.classList.remove('v107-layout-compact','v107-layout-focus');
      syncSettingsUI();
    }
    syncSettingsUI();
  }
  Object.assign(window, {
    toggleV107MoreMenu:toggleMoreMenu, closeV107MoreMenu:closeMoreMenu, openV107DisplaySettings:openDisplaySettings,
    closeV107DisplaySettings:closeDisplaySettings, setV107Font:setFont,
    setV107Density:setDensity, setV107Layout:setLayout,
    resetV107DisplaySettings:resetSettings, restoreV107Layout:restoreLayout
  });
  document.addEventListener('click', event => {
    const wrap = document.getElementById('toolbar-more-wrap-v107');
    if (wrap && !wrap.contains(event.target)) closeMoreMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closeMoreMenu(); closeDisplaySettings(); }
  });
  window.addEventListener('resize', () => {
    // The CSS breakpoints are the primary responsive mechanism; this sync keeps labels and state current.
    syncSettingsUI();
  }, {passive:true});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
