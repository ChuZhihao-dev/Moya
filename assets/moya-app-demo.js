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
      this.controller?.abort();
      this.resize?.disconnect();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }

    go(index) {
      const travel = this.offsetHeight - this.stage.offsetHeight;
      const top = scrollY + this.getBoundingClientRect().top + travel * (index + .5) / this.slides.length;
      window.scrollTo({ top, behavior: 'instant' });
    }

    update() {
      this.frame = 0;
      const travel = Math.max(1, this.offsetHeight - this.stage.offsetHeight);
      const step = Math.floor(-this.getBoundingClientRect().top / travel * this.slides.length);
      const index = Math.max(0, Math.min(this.slides.length - 1, step));
      if (index === this.active) return;
      const previous = this.slides[this.active];
      const current = this.slides[index];
      this.querySelector('.moya-demo__wipe')?.remove();
      this.querySelector('[data-outgoing]')?.remove();
      this.slides.forEach((slide, i) => {
        slide.setAttribute('aria-hidden', String(i !== index));
        slide.toggleAttribute('data-next', i === index + 1);
        this.dots[i]?.setAttribute('aria-current', String(i === index));
      });
      if (previous && !this.motion.matches) {
        const direction = Math.sign(index - this.active);
        const timing = { duration: 320, easing: 'cubic-bezier(.22,.75,.25,1)' };
        // Fade the new photograph over the old one without moving the phone frame.
        const photo = current.querySelector('.moya-demo__photo');
        const source = previous.querySelector('.moya-demo__photo img');
        const old = source.cloneNode();
        old.setAttribute('data-outgoing', '');
        old.style.position = 'absolute';
        old.style.inset = '0';
        old.style.transform = getComputedStyle(source).transform;
        photo.append(old);
        old.animate({ opacity: [1, 0] }, timing).onfinish = () => old.remove();
        current.querySelector('.moya-demo__copy').animate({
          opacity: [0, 1], transform: ['translateX(' + direction * 18 + 'px)', 'none']
        }, timing);
        const phone = current.querySelector('.moya-demo__phone');
        const wipe = document.createElement('div');
        wipe.className = 'moya-demo__wipe';
        wipe.setAttribute('aria-hidden', 'true');
        if ([previous, current].every(slide => slide.dataset.preset !== 'control')) {
          wipe.style.setProperty('--demo-tab-top', '16%');
        }
        phone.append(wipe);
        [previous, current].forEach((slide, i) => {
          const image = slide.querySelector('.moya-demo__phone img').cloneNode();
          wipe.append(image);
          const translate = n => 'translateX(' + n * direction * 100 + '%)';
          const animation = image.animate({ transform: [translate(i), translate(i - 1)] }, timing);
          if (i) animation.onfinish = () => wipe.remove();
        });
      }
      this.active = index;
    }
  });
}
