if (!customElements.get('moya-app-floating')) {
  customElements.define('moya-app-floating', class extends HTMLElement {
    connectedCallback() {
      this.stage = this.querySelector('.maf-stage');
      this.list = this.querySelector('.maf-list');
      this.features = [...this.querySelectorAll('.maf-feature')];
      this.pages = [...this.querySelectorAll('.maf-page')];
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      this.active = -1;
      this.controller = new AbortController();
      const options = { signal: this.controller.signal };
      const schedule = () => {
        if (!this.frame) this.frame = requestAnimationFrame(() => this.update());
      };
      window.addEventListener('scroll', schedule, { ...options, passive: true });
      window.addEventListener('pageshow', schedule, options);
      this.motion.addEventListener('change', schedule, options);
      this.resize = new ResizeObserver(schedule);
      this.resize.observe(this.stage);
      this.features.forEach((feature, index) => {
        const select = () => {
          const travel = this.offsetHeight - this.stage.offsetHeight;
          if (travel <= 0) return;
          const top = scrollY + this.getBoundingClientRect().top + travel * (index + .5) / this.pages.length;
          window.scrollTo({ top, behavior: 'instant' });
          this.update();
        };
        feature.querySelector('button').addEventListener('click', select, options);
        feature.addEventListener('shopify:block:select', select, options);
      });
      this.setAttribute('data-ready', '');
      this.update();
    }

    disconnectedCallback() {
      this.controller.abort();
      this.resize.disconnect();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }

    update() {
      this.frame = 0;
      const { top, height, bottom } = this.getBoundingClientRect();
      if (this.active >= 0 && (top > innerHeight || bottom < 0)) return;
      const travel = height - this.stage.offsetHeight;
      const position = travel > 0 ? Math.max(0, Math.min(1, -top / travel)) * this.pages.length : 1;
      const index = Math.min(this.pages.length - 1, Math.floor(position));
      const entry = this.motion.matches ? 0 : Math.min(1, Math.max(0, top / innerHeight * 1.6));
      this.stage.style.setProperty('--lift', entry * 80 + 'px');
      this.stage.style.setProperty('--turn', entry * -24 + 'deg');
      if (index !== this.active) this.select(index);
      this.features[index].style.setProperty('--progress', position - index);
    }

    select(index) {
      const previous = this.pages[this.active];
      const current = this.pages[index];
      this.dataset.view = current.dataset.view;
      this.pages.forEach((page, i) => {
        page.getAnimations().forEach(animation => animation.cancel());
        page.setAttribute('aria-hidden', String(i !== index));
        const feature = this.features[i];
        feature.querySelector('button').setAttribute('aria-expanded', String(i === index));
        feature.style.setProperty('--progress', 0);
      });
      if (previous && !this.motion.matches) {
        const direction = Math.sign(index - this.active);
        const timing = { duration: 430, easing: 'cubic-bezier(.22,.75,.25,1)' };
        const translate = step => 'translateX(' + direction * step * 100 + '%)';
        previous.animate([{ visibility: 'visible', transform: translate(0) },
          { visibility: 'visible', transform: translate(-1) }], timing);
        current.animate({ transform: [translate(1), translate(0)] }, timing);
      }
      this.active = index;
      const item = this.features[index].getBoundingClientRect();
      const list = this.list.getBoundingClientRect();
      if (item.left < list.left || item.right > list.right) this.list.scrollLeft += item.left - list.left;
      if (item.top < list.top || item.bottom > list.bottom) this.list.scrollTop += item.top - list.top;
    }
  });
}
