(() => {
  const source = document.currentScript.dataset.lenisSrc;
  const desktop = matchMedia('(min-width: 750px) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const root = document.documentElement;
  let lenis;
  let frame;
  let ticker;
  let hidden = false;
  let loading = false;

  // Drawers use html.lock. Leave their own scrolling to the browser.
  function syncLock() {
    if (root.classList.contains('lock')) lenis.stop();
    else lenis.start();
  }
  const locks = new MutationObserver(syncLock);

  function tick() {
    lenis.raf(performance.now());
    if (!ticker) frame = requestAnimationFrame(tick);
  }

  // Science loads GSAP asynchronously. Other pages need no GSAP dependency.
  function connectTicker() {
    if (!lenis || ticker || !window.gsap || !window.ScrollTrigger) return;
    cancelAnimationFrame(frame);
    ticker = window.gsap.ticker;
    lenis.on('scroll', window.ScrollTrigger.update);
    ticker.add(tick);
  }

  function destroy() {
    if (!lenis) return;
    locks.disconnect();
    cancelAnimationFrame(frame);
    ticker?.remove(tick);
    ticker = null;
    lenis.destroy();
    delete window.moyaLenis;
    lenis = null;
  }

  function sync() {
    if (!desktop.matches || hidden) return destroy();
    if (loading || window.moyaLenis || window.Shopify?.designMode) return;
    // The bundled UMD build must run as a classic script, outside module strict mode.
    if (!window.Lenis) {
      loading = true;
      const script = document.createElement('script');
      script.src = source;
      script.onload = () => {
        loading = false;
        if (window.Lenis) sync();
      };
      script.onerror = () => {
        loading = false;
        script.remove();
      };
      document.head.append(script);
      return;
    }
    try {
      lenis = new window.Lenis({
        lerp: 0.12,
        smoothWheel: true,
        syncTouch: false,
        autoRaf: false,
        anchors: false, // The theme already delegates same-page links.
        allowNestedScroll: true,
        virtualScroll: ({ event, deltaX, deltaY }) =>
          !lenis.isStopped && !event.defaultPrevented && !event.shiftKey && Math.abs(deltaY) > Math.abs(deltaX),
      });
      window.moyaLenis = lenis;
      locks.observe(root, { attributes: true, attributeFilter: ['class'] });
      syncLock();
      connectTicker();
      if (!ticker) frame = requestAnimationFrame(tick);
    } catch (error) {
      destroy();
      console.warn('Moya: using native scrolling.', error);
    }
  }

  document.addEventListener('moya:scrolltrigger-ready', connectTicker);
  desktop.addEventListener('change', sync);
  window.addEventListener('pagehide', () => {
    hidden = true;
    destroy();
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    hidden = false;
    sync();
  });
  sync();
})();
