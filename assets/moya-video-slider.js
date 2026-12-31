if (!customElements.get('moya-films')) {
  customElements.define('moya-films', class extends HTMLElement {
    connectedCallback() {
      this.controller = new AbortController();
      const { signal } = this.controller;
      const rail = this.querySelector('.moya-films__rail');
      const slides = [...rail.children];
      const videos = slides.map(slide => slide.querySelector('video'));
      const control = this.querySelector('.moya-films__control');
      const ring = control.querySelector('.moya-films__progress');
      const [prev, next] = this.querySelectorAll('.moya-films__arrows button');
      const dots = [...this.querySelectorAll('.moya-films__dots button')];
      const status = this.querySelector('[aria-live]');
      const reduced = matchMedia('(prefers-reduced-motion: reduce)');
      const autoplay = this.hasAttribute('autoplay') && !reduced.matches;
      let active = -1;
      let visible = false;
      let wantsPlay = autoplay;
      let frame;

      function drawProgress() {
        const video = videos[active];
        const fraction = Number.isFinite(video.duration) && video.duration > 0
          ? video.currentTime / video.duration : 0;
        // Use a solid circle on the last frame, independent of media time rounding.
        const complete = video.ended || fraction >= 1;
        ring.classList.toggle('is-complete', complete);
        ring.style.strokeDashoffset = complete ? '0' : String(1 - fraction);
        if (!video.paused && !video.ended && !video.error && visible && !document.hidden) {
          frame = requestAnimationFrame(drawProgress);
        }
      }

      function syncControl() {
        const video = videos[active];
        const playing = !video.paused && !video.ended;
        control.classList.toggle('is-playing', playing);
        control.disabled = !!video.error;
        control.setAttribute('aria-label', playing ? 'Pause film' : video.ended ? 'Replay film' : 'Play film');
        cancelAnimationFrame(frame);
        drawProgress();
      }

      const syncPlayback = () => {
        const video = videos[active];
        if (!visible || document.hidden || !wantsPlay || video.ended) {
          video.pause();
        } else if (video.paused) {
          const sources = slides[active].querySelector('template');
          if (sources) {
            video.append(sources.content);
            sources.remove();
            video.load();
          }
          video.muted = true;
          video.play().catch(() => {
            if (signal.aborted || video !== videos[active]) return;
            if (video.error) status.textContent = 'Video unavailable';
            syncControl();
          });
        }
        syncControl();
      };

      control.addEventListener('click', () => {
        const video = videos[active];
        wantsPlay = video.paused || video.ended;
        if (video.ended) video.currentTime = 0;
        syncPlayback();
      }, { signal });
      signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });

      function select(index) {
        if (index === active) return;
        if (active >= 0) videos[active].pause();
        active = index;
        wantsPlay = autoplay;
        if (control.parentElement !== slides[index]) slides[index].append(control);
        const video = videos[index];
        if (video.currentTime) video.currentTime = 0;
        if (prev) {
          prev.disabled = index === 0;
          next.disabled = index === slides.length - 1;
        }
        dots.forEach((dot, i) => {
          if (i === index) {
            dot.setAttribute('aria-current', 'true');
          } else {
            dot.removeAttribute('aria-current');
          }
        });
        status.textContent = video.getAttribute('aria-label');
        syncPlayback();
      }

      function go(index, instant = false) {
        if (!slides[index]) return;
        rail.scrollTo({
          left: slides[index].offsetLeft - slides[0].offsetLeft,
          behavior: instant || reduced.matches ? 'instant' : 'smooth'
        });
      }

      slides.forEach((slide, index) => {
        for (const event of ['playing', 'pause', 'ended', 'seeked', 'durationchange', 'error']) {
          videos[index].addEventListener(event, () => {
            if (index === active) syncControl();
          }, { signal });
        }
        slide.addEventListener('shopify:block:select', () => go(index, true), { signal });
      });
      prev?.addEventListener('click', () => go(active - 1), { signal });
      next?.addEventListener('click', () => go(active + 1), { signal });
      dots.forEach((dot, index) => {
        dot.addEventListener('click', () => go(index), { signal });
      });
      this.addEventListener('keydown', event => {
        if (event.key === 'ArrowRight') go(active + 1);
        if (event.key === 'ArrowLeft') go(active - 1);
      }, { signal });
      rail.addEventListener('scroll', () => {
        if (slides.length < 2) return;
        const step = slides[1].offsetLeft - slides[0].offsetLeft;
        if (step) select(Math.max(0, Math.min(slides.length - 1, Math.round(rail.scrollLeft / step))));
      }, { signal, passive: true });
      select(0);
      this.resize = new ResizeObserver(() => go(active, true));
      this.resize.observe(rail);
      this.posters = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          target.poster = target.dataset.poster;
          this.posters.unobserve(target);
        }
      });
      videos.forEach(video => {
        if (video.dataset.poster && !video.poster) this.posters.observe(video);
      });
      this.visibility = new IntersectionObserver(([entry]) => {
        visible = entry.intersectionRatio >= 0.25;
        syncPlayback();
      }, { threshold: 0.25 });
      this.visibility.observe(rail);
      document.addEventListener('visibilitychange', syncPlayback, { signal });
    }

    disconnectedCallback() {
      this.controller.abort();
      this.resize.disconnect();
      this.posters.disconnect();
      this.visibility.disconnect();
      this.querySelectorAll('video').forEach(video => video.pause());
    }
  });
}
