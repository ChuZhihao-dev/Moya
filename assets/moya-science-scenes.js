// The theme ships UMD bundles. Load as classic scripts, once for all instances.
const scripts = new Map();
function loadScript(url) {
  if (!scripts.has(url)) {
    scripts.set(url, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(url);
        reject(new Error('Unable to load ' + url));
      };
      document.head.append(script);
    }));
  }
  return scripts.get(url);
}

// One sticky stage per section. Only the children move, never the page scroll position.
class MoyaScienceScenes extends HTMLElement {
  connectedCallback() {
    this.abort = new AbortController();
    const { signal } = this.abort;
    this.stage = this.querySelector('.moya-scenes__stage');
    this.panels = [...this.querySelectorAll('.moya-scenes__panel')];
    this.anchors = [...this.querySelectorAll('.moya-scenes__anchor')];
    this.dots = [...this.querySelectorAll('.moya-scenes__dots button')];
    this.anchors.forEach(anchor => {
      if (document.getElementById(anchor.id) !== anchor) anchor.removeAttribute('id');
    });
    this.mobileQuery = matchMedia('(max-width: 1024px)');
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.active = -1;
    this.visible = false;
    if (!document.getElementById('moya-science')) this.id = 'moya-science';

    this.dots.forEach((dot, index) => {
      dot.addEventListener('click', () => {
        if (this.trigger) this.anchors[index].scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, { signal });
    });
    document.addEventListener('visibilitychange', () => this.playCurrent(), { signal });
    this.addEventListener('shopify:block:select', event => {
      const index = this.panels.indexOf(event.target.closest('.moya-scenes__panel'));
      if (index < 0) return;
      if (!this.trigger) return;
      const top = this.trigger.start + (index * (1 + this.hold) + this.hold / 2) * this.stage.offsetHeight;
      window.scrollTo({ top, behavior: 'instant' });
    }, { signal });

    for (const video of this.querySelectorAll('video')) {
      video.addEventListener('playing', () => {
        video.classList.add('has-frame');
        if (video === this.video && this.visible && !navigator.connection?.saveData) {
          this.prepare(this.panels[this.active + 1]?.querySelector('video'));
        }
      }, { signal });
      video.addEventListener('error', () => video.classList.remove('has-frame'), { signal });
    }

    // The unstacked HTML is complete without either animation library.
    const start = () => {
      if (!this.motionAllowed()) return;
      this.mobileQuery.removeEventListener('change', start);
      this.reduced.removeEventListener('change', start);
      this.initMotion(signal);
    };
    this.mobileQuery.addEventListener('change', start, { signal });
    this.reduced.addEventListener('change', start, { signal });
    start();
  }

  motionAllowed() {
    return !this.reduced.matches && this.hasAttribute(this.mobileQuery.matches ? 'data-mobile-motion' : 'data-motion');
  }

  async initMotion(signal) {
    try {
      if (!window.gsap) await loadScript(this.dataset.gsap);
      if (!window.ScrollTrigger) await loadScript(this.dataset.trigger);
      if (!signal.aborted) {
        window.gsap.registerPlugin(window.ScrollTrigger);
        document.dispatchEvent(new Event('moya:scrolltrigger-ready'));
      }
    } catch (error) {
      console.warn('Moya scenes: showing still images.', error);
    }
    if (signal.aborted) return;

    const layout = () => {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.layout());
    };
    const changeLayout = () => {
      this.classList.remove('is-stacked');
      this.reset();
      layout();
    };
    this.mobileQuery.addEventListener('change', changeLayout, { signal });
    this.reduced.addEventListener('change', layout, { signal });
    this.resize = new ResizeObserver(layout);
    this.panels.forEach(panel => this.resize.observe(panel.querySelector('.moya-scenes__copy')));
    this.resize.observe(this.stage);
    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry.intersectionRatio >= .25;
      this.update(this.trigger?.progress || 0, true);
    }, { threshold: .25 });
    this.observer.observe(this.stage);
    if (!navigator.connection?.saveData) {
      this.warmup = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && this.trigger && !this.reduced.matches && !document.hidden) {
          this.prepare(this.panels[Math.max(this.active, 0)]?.querySelector('video'));
        }
      }, { rootMargin: '500px 0px 1200px' });
      this.warmup.observe(this.stage);
    }
    this.reveals = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const target = entry.target;
        const isPlot = target.tagName.toLowerCase() === 'svg';
        if (entry.intersectionRatio < (isPlot ? .25 : .06)) continue;
        this.reveals.unobserve(target);
        if (isPlot) target.classList.add('is-drawing');
        else target.closest('.moya-scenes__panel').classList.add('is-reading');
      }
    }, { threshold: [.06, .25] });
    this.parts = this.panels.map(panel => ({
      copy: panel.querySelector('.moya-scenes__copy'),
      plot: panel.querySelector('.moya-scenes__chart svg'),
      armed: false
    }));
    this.layout();
    this.dispatchEvent(new Event('moya:scenes-ready', { bubbles: true }));
    const target = this.anchors.find(anchor => anchor.id && '#' + anchor.id === location.hash);
    if (target && this.trigger) target.scrollIntoView({ behavior: 'instant' });
  }

  updateDots(index) {
    this.dots.forEach((dot, i) => {
      if (i === index) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
  }

  layout() {
    const mobile = this.mobileQuery.matches;
    if (!window.gsap || !window.ScrollTrigger) return;

    const allowed = this.motionAllowed();
    const hold = Number(mobile ? this.dataset.mobileHold : this.dataset.hold) / 100;
    const depth = Number(mobile ? this.dataset.mobileDepth : this.dataset.depth);
    // The stage uses svh so collapsing mobile browser chrome cannot advance a slide.
    const distance = this.panels.length * (1 + hold) - 1;
    this.style.setProperty('--scene-length', 1 + distance);
    this.classList.toggle('is-stacked', allowed);
    const height = this.stage.clientHeight;
    const fits = allowed && this.panels.every(panel => {
      const css = getComputedStyle(panel);
      const copy = panel.querySelector('.moya-scenes__copy');
      return copy.offsetHeight + parseFloat(css.paddingTop) + parseFloat(css.paddingBottom) <= height;
    });
    if (!fits) {
      this.classList.remove('is-stacked');
      this.reset();
      return;
    }
    const dimensions = [height, this.stage.clientWidth, getComputedStyle(this.stage).top].join('/');
    if (dimensions === this.dimensions) return;
    this.dimensions = dimensions;
    this.hold = hold;
    // Sticky panels share a visual position. Put native jump targets on the scroll track.
    this.anchors.forEach((anchor, index) => {
      anchor.style.setProperty('--scene-stop', index * (1 + hold) + hold / 2);
      this.stage.before(anchor);
    });
    this.context?.revert();
    this.context = window.gsap.context(() => {
      const timeline = window.gsap.timeline({ paused: true, defaults: { ease: 'none', duration: 1 } });
      // One timeline unit equals one screen. Gaps between tweens are reading time.
      this.panels.forEach((panel, index) => {
        if (index === 0) return;
        const start = index * (1 + hold) - 1;
        const previous = this.panels[index - 1];
        timeline.fromTo(panel, { yPercent: 100 }, { yPercent: 0 }, start)
          .fromTo(panel.querySelector('.moya-scenes__media'), { yPercent: -depth }, { yPercent: 0 }, start)
          .to(previous, { '--scene-dim': .12 }, start);
      });
      timeline.to({}, { duration: hold }, distance - hold);
      this.trigger = window.ScrollTrigger.create({
        trigger: this,
        start: () => 'top top+=' + parseFloat(getComputedStyle(this.stage).top),
        end: () => '+=' + Math.max(1, this.offsetHeight - this.stage.offsetHeight),
        animation: timeline,
        scrub: true,
        onUpdate: trigger => this.update(trigger.progress),
        onRefresh: trigger => this.update(trigger.progress)
      });
    }, this);
    window.ScrollTrigger.refresh();
    this.update(this.trigger.progress);
  }

  update(progress, visibilityChanged = false) {
    if (!this.trigger || !this.classList.contains('is-stacked')) return;
    const step = 1 + this.hold;
    const time = progress * (this.panels.length * step - 1);
    const index = Math.min(this.panels.length - 1, Math.floor((time + .5) / step));
    this.parts.forEach((part, i) => {
      const incoming = i * step - time;
      // Latch the reveal through small reversals and while covered by a later panel.
      // Only replay after this panel has slid completely below the stage.
      if (incoming >= 1 && part.armed) {
        this.clearReveal(part);
      } else if (!part.armed && this.visible && incoming <= .38) {
        // On phones the plot can still be below the fold when the heading arrives.
        part.armed = true;
        this.reveals.observe(part.copy);
        if (part.plot) this.reveals.observe(part.plot);
      }
    });
    if (index === this.active && !visibilityChanged) return;
    if (index !== this.active) {
      this.video?.pause();
      this.active = index;
      this.updateDots(index);
      this.video = this.panels[index].querySelector('video');
    }
    this.playCurrent();
  }

  prepare(video) {
    if (!video || video.src) return video;
    const sources = [...video.querySelectorAll('source')].filter(item =>
      (!item.media || matchMedia(item.media).matches) && video.canPlayType(item.type));
    const source = sources.filter(item => item.type === 'video/mp4')
      .sort((a, b) => Number(b.dataset.width) - Number(a.dataset.width))[0] || sources[0];
    if (!source) return null;
    video.muted = true;
    video.preload = 'auto';
    video.src = source.dataset.src;
    return video;
  }

  playCurrent() {
    const video = this.video;
    if (!video) return;
    if (!this.visible || document.hidden) {
      if (!video.paused) video.pause();
      return;
    }
    if (!this.prepare(video)) return;
    if (video.paused && !video.error) {
      // Restart completed films on re-entry. Looping stays a per-scene choice.
      if (video.ended) video.currentTime = 0;
      video.play().catch(error => {
        if (error.name !== 'AbortError') video.classList.remove('has-frame');
      });
    }
  }

  clearReveal(part) {
    part.armed = false;
    this.reveals.unobserve(part.copy);
    part.copy.parentElement.classList.remove('is-reading');
    if (part.plot) {
      this.reveals.unobserve(part.plot);
      part.plot.classList.remove('is-drawing');
    }
  }

  reset() {
    this.context?.revert();
    this.context = this.trigger = this.dimensions = null;
    this.active = -1;
    this.video = null;
    this.anchors.forEach((anchor, index) => {
      if (anchor.parentElement !== this.stage) this.panels[index].before(anchor);
    });
    this.parts?.forEach(part => this.clearReveal(part));
    this.querySelectorAll('video[src]').forEach(video => {
      video.pause();
      video.classList.remove('has-frame');
      video.removeAttribute('src');
      video.load();
    });
  }

  disconnectedCallback() {
    this.abort.abort();
    cancelAnimationFrame(this.frame);
    this.warmup?.disconnect();
    this.observer?.disconnect();
    this.reveals?.disconnect();
    this.resize?.disconnect();
    this.reset();
  }
}

if (!customElements.get('moya-science-scenes')) customElements.define('moya-science-scenes', MoyaScienceScenes);
