if (!customElements.get('moya-app-demo')) {
  customElements.define('moya-app-demo', class extends HTMLElement {
    connectedCallback() {
      this.slides = [...this.querySelectorAll('.moya-demo__slide')];
      if (!this.slides.length) return;
      this.stage = this.querySelector('.moya-demo__stage');
      this.track = this.querySelector('.moya-demo__track');
      this.mobile = matchMedia('(max-width: 749px), (max-aspect-ratio: 4/5)');
      this.dots = [...this.querySelectorAll('button')];
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      this.controller = new AbortController();
      const options = { signal: this.controller.signal };
      this.active = -1;
      this.rear = document.createElement('div');
      this.rear.className = 'moya-demo__rear';
      this.rear.setAttribute('aria-hidden', 'true');
      this.stage.append(this.rear);
      this.previews = this.slides.map((slide, i) => {
        if (!i) return null;
        const preview = slide.querySelector('.moya-demo__photo').cloneNode(true);
        preview.classList.add('moya-demo__preview');
        this.rear.append(preview);
        return preview;
      });
      this.setAttribute('data-ready', '');
      const schedule = () => {
        if (!this.frame) this.frame = requestAnimationFrame(() => this.update());
      };
      // Keep the sticky layout in place, but only track scroll near the demo.
      const trackScroll = (enabled) => {
        if (enabled) window.addEventListener('scroll', schedule, { ...options, passive: true });
        else window.removeEventListener('scroll', schedule);
      };
      this.viewport = new IntersectionObserver(([entry]) => {
        if (this.mobile.matches || options.signal.aborted) return;
        trackScroll(entry.isIntersecting);
        schedule();
      }, { rootMargin: '100% 0px' });
      const setLayout = () => {
        this.stopTransition();
        this.rear.hidden = this.mobile.matches;
        this.viewport.disconnect();
        trackScroll(false);
        this.stopStackMotion();
        this.drag = null;
        this.position = 0;
        if (!this.mobile.matches) this.viewport.observe(this);
        this.active = -1;
        this.update();
      };
      this.mobile.addEventListener('change', setLayout, options);
      window.addEventListener('pageshow', schedule, options);
      this.resize = new ResizeObserver(schedule);
      this.resize.observe(this.stage);
      this.dots.forEach((dot, index) => dot.addEventListener('click', () => this.go(index), options));
      this.addEventListener('shopify:block:select', event => {
        const index = this.slides.indexOf(event.target.closest('.moya-demo__slide'));
        if (index >= 0) this.go(index);
      }, options);
      this.bindStack(options);
      setLayout();
    }

    disconnectedCallback() {
      this.stopTransition();
      this.stopStackMotion();
      this.rear?.remove();
      this.controller?.abort();
      this.resize?.disconnect();
      this.viewport?.disconnect();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }

    stopStackMotion() {
      cancelAnimationFrame(this.snapFrame);
      clearTimeout(this.wheelTimer);
      this.wheelStart = null;
    }

    settleStack(start, velocity) {
      // Project the last part of the gesture, ignoring tiny accidental flicks.
      const travel = this.position - start;
      const momentum = Math.abs(travel) > .045 ? Math.max(-.35, Math.min(.35, velocity * 125)) : 0;
      const projected = travel + momentum;
      const target = Math.abs(projected) >= .26 ? start + Math.sign(projected) : start;
      this.go(Math.max(0, Math.min(this.slides.length - 1, target)), velocity);
    }

    bindStack(options) {
      this.addEventListener('wheel', event => {
        if (!this.mobile.matches || event.ctrlKey || this.slides.length < 2) return;
        const { deltaMode, deltaX, deltaY } = event;
        const shifted = event.shiftKey && !deltaX;
        if (!shifted && Math.abs(deltaX) <= Math.abs(deltaY)) return;
        if (this.drag && event.buttons) return;
        this.drag = null;
        event.preventDefault();
        const width = this.track.clientWidth;
        const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? width : 1;
        const delta = (shifted ? deltaY : deltaX) * unit / width;
        // A continuous wheel stream can cross several cards without an idle gap.
        if (this.wheelStart == null || delta * this.wheelVelocity < 0) {
          cancelAnimationFrame(this.snapFrame);
          this.wheelStart = Math.round(this.position);
          this.wheelTime = event.timeStamp - 16;
        }
        this.wheelVelocity = delta / Math.max(8, event.timeStamp - this.wheelTime);
        this.wheelTime = event.timeStamp;
        this.renderStack(this.position + delta);
        if (Math.abs(this.position - this.wheelStart) >= 1) {
          this.wheelStart = delta > 0 ? Math.floor(this.position) : Math.ceil(this.position);
        }
        const start = this.wheelStart;
        clearTimeout(this.wheelTimer);
        this.wheelTimer = setTimeout(() => this.settleStack(start, this.wheelVelocity), 80);
      }, { ...options, passive: false });

      this.track.addEventListener('pointerdown', event => {
        if (!this.mobile.matches || !event.isPrimary || event.button !== 0 || this.slides.length < 2) return;
        this.stopStackMotion();
        this.track.setPointerCapture(event.pointerId);
        this.drag = {
          id: event.pointerId, x: event.clientX, start: Math.round(this.position), velocity: 0,
          width: this.track.clientWidth, time: event.timeStamp
        };
      }, options);
      this.track.addEventListener('pointermove', event => {
        if (event.pointerId !== this.drag?.id) return;
        const drag = this.drag;
        const step = (drag.x - event.clientX) / drag.width;
        const elapsed = event.timeStamp - drag.time;
        const speed = step / Math.max(8, elapsed);
        drag.velocity = elapsed > 80 || speed * drag.velocity <= 0 ? speed : .6 * speed + .4 * drag.velocity;
        drag.time = event.timeStamp;
        drag.x = event.clientX;
        this.renderStack(Math.max(drag.start - 1, Math.min(drag.start + 1, this.position + step)));
      }, options);
      const release = event => {
        if (event.pointerId !== this.drag?.id) return;
        const { start, time, velocity } = this.drag;
        this.drag = null;
        if (event.type !== 'pointerup') return this.go(Math.round(this.position));
        this.settleStack(start, event.timeStamp - time < 80 ? velocity : 0);
      };
      this.track.addEventListener('pointerup', release, options);
      this.track.addEventListener('pointercancel', release, options);
      this.track.addEventListener('lostpointercapture', release, options);
      window.addEventListener('blur', () => {
        if (this.drag || this.wheelStart != null) this.go(Math.round(this.position));
      }, options);
      this.track.addEventListener('dragstart', event => {
        if (this.mobile.matches) event.preventDefault();
      }, options);
    }

    renderStack(position) {
      this.position = Math.max(0, Math.min(this.slides.length - 1, position));
      this.slides.forEach((slide, i) => {
        const distance = i - this.position;
        const style = slide.style;
        style.setProperty('--stack-order', this.slides.length - i);
        style.setProperty('--stack-exit', Math.max(-1, Math.min(0, distance)));
        style.setProperty('--stack-depth', Math.max(0, Math.min(1, distance)));
        style.setProperty('--stack-opacity', Math.max(0, Math.min(1, 2 - distance)));
        style.setProperty('--caption-opacity', Math.max(0, 1 - Math.abs(distance) * 2));
      });
      const index = Math.round(this.position);
      if (index !== this.active) {
        this.select(index);
        this.show(index);
      }
    }

    go(index, velocity = 0) {
      if (this.mobile.matches) {
        this.stopStackMotion();
        this.drag = null;
        const start = this.position;
        if (this.motion.matches || start === index) return this.renderStack(index);
        const distance = Math.abs(index - start);
        const speed = Math.max(0, velocity * Math.sign(index - start));
        const duration = Math.max(140, Math.min(360, 135 + 210 * Math.sqrt(distance)) / (1 + speed * 85));
        const began = performance.now();
        const tick = now => {
          const progress = Math.max(0, Math.min(1, (now - began) / duration));
          this.renderStack(index + (start - index) * (1 - progress) ** 3);
          if (progress < 1) this.snapFrame = requestAnimationFrame(tick);
        };
        this.snapFrame = requestAnimationFrame(tick);
        return;
      }
      if (index === this.active) return;
      const travel = this.offsetHeight - this.stage.offsetHeight;
      const top = scrollY + this.getBoundingClientRect().top + travel * (index + .5) / this.slides.length;
      window.scrollTo({ top, behavior: 'instant' });
      this.update();
    }

    update() {
      this.frame = 0;
      if (this.mobile.matches) return this.renderStack(this.position);
      const bounds = this.getBoundingClientRect();
      const viewport = this.stage.offsetHeight;
      const travel = Math.max(1, bounds.height - viewport);
      const interval = travel / this.slides.length;
      const distance = -bounds.top;
      // Keep the current slide through small trackpad reversals at a boundary.
      const margin = Math.min(36, interval * .06);
      if (this.active >= 0 && distance >= this.active * interval - margin &&
          distance < (this.active + 1) * interval + margin) return;
      const index = Math.max(0, Math.min(this.slides.length - 1, Math.floor(distance / interval)));
      if (index === this.active) return;
      const from = this.active;
      this.select(index);

      if (from < 0 || this.motion.matches || bounds.bottom <= 0 || bounds.top >= innerHeight) {
        this.stopTransition();
        this.show(index);
        return;
      }
      if (this.transition && [this.transition.from, this.transition.to].includes(index)) {
        this.transition.effects.forEach(effect => effect.reverse());
        return;
      }
      this.stopTransition();
      this.show(index);
      this.animateSlide(from, index);
    }

    select(index) {
      this.active = index;
      this.dots.forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
      this.previews.forEach((preview, i) => preview?.toggleAttribute('data-next', i === index + 1));
    }

    show(index) {
      this.slides.forEach((slide, i) => slide.setAttribute('aria-hidden', String(i !== index)));
    }

    stopTransition() {
      if (!this.transition) return;
      const { effects, old, wipe, from } = this.transition;
      this.transition = null;
      effects.forEach(effect => effect.cancel());
      old.remove();
      wipe.remove();
      this.slides[from].removeAttribute('data-outgoing');
    }

    animateSlide(from, to) {
      const previous = this.slides[from];
      const current = this.slides[to];
      const direction = Math.sign(to - from);
      const effects = [];
      const play = (target, frames) => effects.push(target.animate(frames, {
        duration: 460, easing: 'cubic-bezier(.32,.02,.18,1)', fill: 'both'
      }));

      // Both slides share one transition so an immediate reversal retraces the same frames.
      const old = previous.querySelector('.moya-demo__photo').cloneNode(true);
      old.setAttribute('aria-hidden', 'true');
      current.querySelector('.moya-demo__photo').after(old);
      play(old, { opacity: [1, 0] });
      previous.setAttribute('data-outgoing', '');
      const shift = n => 'translateX(' + n * direction * 14 + 'px)';
      play(previous.querySelector('.moya-demo__copy'), [
        { opacity: 1, transform: shift(0) }, { opacity: 0, transform: shift(-1), offset: .42 }, { opacity: 0, transform: shift(-1) }
      ]);
      play(current.querySelector('.moya-demo__copy'), [
        { opacity: 0, transform: shift(1) }, { opacity: 0, transform: shift(1), offset: .25 }, { opacity: 1, transform: shift(0) }
      ]);

      const phone = current.querySelector('.moya-demo__phone');
      const wipe = document.createElement('div');
      wipe.className = 'moya-demo__wipe';
      wipe.setAttribute('aria-hidden', 'true');
      if ([previous, current].every(slide => slide.dataset.preset !== 'control')) {
        wipe.style.setProperty('--demo-tab-top', '16%');
      }
      phone.append(wipe);
      const translate = n => 'translateX(' + n * direction * 100 + '%)';
      [previous, current].forEach((slide, i) => {
        const source = slide.querySelector('.moya-demo__phone img');
        if (!source) return;
        const image = source.cloneNode();
        wipe.append(image);
        play(image, { transform: [translate(i), translate(i - 1)] });
      });
      this.transition = { from, to, effects, old, wipe };
      effects[0].onfinish = () => {
        if (this.transition?.effects !== effects || effects[0].playState !== 'finished') return;
        this.stopTransition();
        this.show(this.active);
      };
    }
  });
}
