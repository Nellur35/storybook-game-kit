(() => {
  function holdToActivate(button, { activate, keyboard, duration = 1200 }) {
    let press;
    button.classList.add('hold-control');
    button.style.setProperty('--hold-duration', `${duration}ms`);

    function reset() {
      if (!press) return;
      const id = press.id;
      press = undefined;
      button.classList.remove('holding');
      if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
    }

    function stillInside(event) {
      const { left, right, top, bottom } = button.getBoundingClientRect();
      return event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 20;
    }

    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || button.disabled) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, start: performance.now() };
      button.setPointerCapture(press.id);
      button.classList.add('holding');
    });
    button.addEventListener('pointermove', event => {
      if (press?.id === event.pointerId && !stillInside(event)) reset();
    });
    button.addEventListener('pointerup', event => {
      if (press?.id !== event.pointerId) return;
      const longEnough = stillInside(event) && performance.now() - press.start >= duration;
      reset();
      if (!longEnough) return;
      event.preventDefault();
      activate();
    });
    button.addEventListener('pointercancel', reset);
    button.addEventListener('lostpointercapture', reset);
    button.addEventListener('contextmenu', event => event.preventDefault());
    button.addEventListener('click', event => {
      event.preventDefault();
      if (event.detail === 0) keyboard();
    });
    document.addEventListener('pointerdown', event => {
      if (press && press.id !== event.pointerId) reset();
    }, true);
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('blur', reset);
    return reset;
  }

  function keepScreenAwake() {
    let enabled = false;
    let requesting = false;
    let lock;
    let generation = 0;
    const supported = window.isSecureContext && typeof navigator.wakeLock?.request === 'function';

    async function sync() {
      if (!supported) return;
      if (!enabled || document.hidden) {
        generation++;
        const old = lock;
        lock = undefined;
        if (old && !old.released) old.release().catch(() => {});
        return;
      }
      if (requesting || (lock && !lock.released)) return;
      const requestedFor = generation;
      requesting = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (requestedFor !== generation || !enabled || document.hidden) {
          await next.release();
          return;
        }
        lock = next;
        next.addEventListener('release', () => { if (lock === next) lock = undefined; }, { once: true });
      } catch { /* The browser or the operating system can deny a screen lock. */ }
      finally {
        requesting = false;
        if (requestedFor !== generation && enabled && !document.hidden) sync();
      }
    }

    document.addEventListener('visibilitychange', sync);
    return value => { enabled = value; sync(); };
  }

  window.StorybookControls = { holdToActivate, keepScreenAwake };
})();
