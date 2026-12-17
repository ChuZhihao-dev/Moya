if (!customElements.get('moya-app-demo')) {
  customElements.define('moya-app-demo', class extends HTMLElement {
    connectedCallback() {
      this.slides = [...this.querySelectorAll('.moya-demo__slide')];
      if (!this.slides.length) return;
      this.stage = this.querySelector('.moya-demo__stage');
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
      window.addEventListener('scroll', schedule, { ...options, passive: true });
      window.addEventListener('pageshow', schedule, options);
      this.resize = new ResizeObserver(schedule);
      this.resize.observe(this.stage);
      this.dots.forEach((dot, index) => dot.addEventListener('click', () => this.go(index), options));
      this.addEventListener('shopify:block:select', event => {
        const index = this.slides.indexOf(event.target.closest('.moya-demo__slide'));
        if (index >= 0) this.go(index);
      }, options);
      this.update();
    }

    disconnectedCallback() {
      this.stopTransition();
      this.rear?.remove();
      this.controller?.abort();
      this.resize?.disconnect();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }

    go(index) {
      if (index === this.active) return;
      const travel = this.offsetHeight - this.stage.offsetHeight;
      const top = scrollY + this.getBoundingClientRect().top + travel * (index + .5) / this.slides.length;
      window.scrollTo({ top, behavior: 'instant' });
      this.update();
    }

    update() {
      this.frame = 0;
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
      this.active = index;
      this.dots.forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
      this.previews.forEach((preview, i) => preview?.toggleAttribute('data-next', i === index + 1));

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
