if (!customElements.get('moya-product-how')) {
  customElements.define(
    'moya-product-how',
    class extends HTMLElement {
      connectedCallback() {
        if (this.abort) return;
        this.abort = new AbortController();
        const { signal } = this.abort;

        this.viewport = this.querySelector('[data-how-viewport]');
        this.cards = [...this.querySelectorAll('[data-how-card]')];
        this.prevBtn = this.querySelector('[data-how-step="-1"]');
        this.nextBtn = this.querySelector('[data-how-step="1"]');
        this.index = 0;
        this.dots = [...this.querySelectorAll('[data-how-dot]')];
        this.footer = this.querySelector('.moya-pdp-how__footer');
        this.mobile = matchMedia('(max-width: 749px)');

        if (!this.cards.length) return;

        this.addEventListener('click', this.onClick.bind(this), { signal });
        this.viewport?.addEventListener('scroll', this.onScroll.bind(this), {
          passive: true,
          signal,
        });

        this.addEventListener('shopify:block:select', event => {
          const index = this.cards.indexOf(event.target.closest('[data-how-card]'));
          if (index >= 0) this.goTo(index, true);
        }, { signal });
        this.resize = new ResizeObserver(() => {
          const width = this.viewport.clientWidth;
          if (!width) return;
          if (this.footer) this.footer.hidden = this.viewport.scrollWidth <= width + 1;
          if (this.width !== width) {
            this.width = width;
            this.goTo(this.index, true);
          } else {
            this.fitHeight();
          }
        });
        this.cards.forEach(card => this.resize.observe(card));
        this.resize.observe(this);
      }

      disconnectedCallback() {
        this.abort?.abort();
        this.abort = null;
        this.resize?.disconnect();
        clearTimeout(this.scrollTimer);
      }

      fitHeight() {
        this.viewport.style.height = this.mobile.matches ? this.cards[this.index].offsetHeight + 'px' : '';
      }

      onClick(event) {
        const nav = event.target.closest('[data-how-step]');
        if (nav) {
          const step = this.cards[1].offsetLeft - this.cards[0].offsetLeft;
          const position = this.viewport.scrollLeft / step;
          const next = Number(nav.dataset.howStep) > 0
            ? Math.floor(position + .005) + 1 : Math.ceil(position - .005) - 1;
          this.goTo(next);
          return;
        }
        const dot = event.target.closest('[data-how-dot]');
        const card = event.target.closest('[data-how-card]');
        if (dot || card) this.goTo(Number(dot?.dataset.howDot ?? card.dataset.howCard));
      }

      onScroll() {
        clearTimeout(this.scrollTimer);
        this.scrollTimer = setTimeout(() => {
          const { scrollLeft, scrollWidth, clientWidth } = this.viewport;
          const step = this.cards[1]?.offsetLeft - this.cards[0].offsetLeft;
          if (!step || scrollWidth <= clientWidth + 1) return;
          // At the desktop end the last card aligns right, not at a full step.
          const index = scrollLeft >= scrollWidth - clientWidth - 1
            ? this.cards.length - 1 : Math.round(scrollLeft / step);
          if (index !== this.index) this.updateState(index);
        }, 80);
      }

      goTo(nextIndex, instant = false) {
        const clamped = Math.max(0, Math.min(this.cards.length - 1, nextIndex));
        const card = this.cards[clamped];
        if (!card || !this.viewport) return;

        const targetLeft = card.offsetLeft - this.cards[0].offsetLeft;
        const maxLeft = this.viewport.scrollWidth - this.viewport.clientWidth;
        const reduced =
          this.dataset.motion === 'false' ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        this.viewport.scrollTo({
          left: Math.max(0, targetLeft),
          behavior: instant || reduced ? 'instant' : 'smooth',
        });
        this.updateState(maxLeft > 1 && targetLeft >= maxLeft - 1 ? this.cards.length - 1 : clamped);
      }

      updateState(nextIndex) {
        this.index = nextIndex;
        this.fitHeight();
        this.dots.forEach((dot, i) => dot.setAttribute('aria-current', String(i === nextIndex)));
        this.cards.forEach((card, i) => {
          const current = i === this.index;
          card.classList.toggle('is-current', current);
          const video = card.querySelector('video');
          if (video) {
            if (current) {
              video.play().catch(() => {});
            } else {
              video.pause();
            }
          }
        });

        if (this.prevBtn) this.prevBtn.disabled = this.index === 0;
        if (this.nextBtn) this.nextBtn.disabled = this.index === this.cards.length - 1;
      }
    },
  );
}
