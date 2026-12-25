
(() => {
  const original = window.toggleV106TeachingMode;
  if (typeof original === 'function') {
    window.toggleV106TeachingMode = function() {
      const result = original.apply(this, arguments);
      const btn = document.getElementById('teaching-mode-btn');
      if (btn) {
        const on = document.body.classList.contains('v106-teaching-mode');
        btn.innerHTML = `<span class="toolbar-icon">${on ? '🎒' : '🎓'}</span><span class="toolbar-btn-label">${on ? '備課模式' : '上課模式'}</span>`;
      }
      return result;
    };
  }
})();
