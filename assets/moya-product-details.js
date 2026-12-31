if (!customElements.get('moya-product-details')) {
  customElements.define(
    'moya-product-details',
    class extends HTMLElement {
      connectedCallback() {
        if (this.abort) return;
        this.abort = new AbortController();
        const { signal } = this.abort;

        this.gallery = this.querySelector('[data-pdp-gallery]');
        this.stage = this.querySelector('[data-pdp-stage]');
        this.dotsWrap = this.querySelector('[data-pdp-dots]');
        this.captionEl = this.querySelector('[data-pdp-caption]');
        this.captionTitleEl = this.querySelector('[data-pdp-caption-title]');
        this.captionBodyEl = this.querySelector('[data-pdp-caption-body]');
        this.lightbox = this.querySelector('[data-pdp-lightbox]');
        this.lightboxMedia = this.querySelector('[data-pdp-lightbox-media]');
        this.lightboxCaption = this.querySelector('[data-pdp-lightbox-caption]');
        this.addendumDialog = this.querySelector('[data-pdp-addendum]');
        this.addendumCopy = this.querySelector('[data-addendum-copy]');
        this.form = this.querySelector('form.moya-pdp__form');
        this.mobileQuery = window.matchMedia('(max-width: 749px)');

        this.mode = 'product';
        this.indices = { product: 0 };
        this.swipedRecently = false;

        this.addEventListener('click', this.onClick.bind(this), { signal });
        this.addEventListener('keydown', this.onKeydown.bind(this), { signal });
        this.bindSwipe(signal);
        this.bindEditorEvents(signal);
        this.bindAddendumScroll(signal);
        this.bindDialogCancel(signal);

        this.mobileQuery.addEventListener('change', () => this.renderGallery(), { signal });

        const qtyInput = this.querySelector('[data-qty-input]');
        qtyInput?.addEventListener('input', () => {
          if (qtyInput.value && qtyInput.validity.valid) this.updatePrice(qtyInput.valueAsNumber);
        }, { signal });
        qtyInput?.addEventListener('change', () => this.syncQty(), { signal });

        this.syncQty();
        this.renderGallery();
      }

      disconnectedCallback() {
        this.abort?.abort();
        this.abort = null;
      }

      getSlides(mode = this.mode) {
        const wrap = this.querySelector(`[data-pdp-slides="${mode}"]`);
        return wrap ? [...wrap.querySelectorAll('[data-pdp-slide]')] : [];
      }

      getThumbs(mode = this.mode) {
        const wrap = this.querySelector(`[data-pdp-thumbs="${mode}"]`);
        return wrap ? [...wrap.querySelectorAll('[data-pdp-thumb]')] : [];
      }

      thumbPosition(thumb) {
        const strip = thumb.parentElement;
        // Map the full set of thumbnails onto the available travel, including
        // the first and last few cards where centering would stop the strip.
        const last = strip.lastElementChild;
        const first = strip.firstElementChild;
        const span = last.offsetLeft - first.offsetLeft;
        if (span <= 0) return 0;
        return (strip.scrollWidth - strip.clientWidth) * (thumb.offsetLeft - first.offsetLeft) / span;
      }

      bindSwipe(signal) {
        if (!this.stage) return;
        const options = { passive: true, signal };
        let drag;
        this.stage.addEventListener('touchstart', event => {
          drag = null;
          if (event.touches.length !== 1) return;
          const { clientX: x, clientY: y } = event.touches[0];
          const thumbs = this.getThumbs();
          const strip = thumbs[0]?.parentElement;
          drag = { x, y, strip, thumbs, left: strip?.scrollLeft, index: this.indices[this.mode] };
        }, options);

        this.stage.addEventListener('touchmove', event => {
          if (!drag || event.touches.length !== 1 || !drag.strip) return;
          const dx = drag.x - event.touches[0].clientX;
          if (Math.abs(dx) <= Math.abs(drag.y - event.touches[0].clientY)) return;
          const next = drag.thumbs[drag.index + Math.sign(dx)];
          if (!next) return;
          const fraction = Math.min(1, Math.abs(dx) / this.stage.clientWidth);
          drag.strip.scrollLeft = drag.left + (this.thumbPosition(next) - drag.left) * fraction;
        }, options);

        const finish = event => {
          if (!drag) return;
          const { x, y, index, strip, left } = drag;
          drag = null;
          const touch = event.changedTouches[0];
          const dx = touch ? touch.clientX - x : 0;
          const dy = touch ? touch.clientY - y : 0;
          if (event.type === 'touchend' && Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            this.swipedRecently = true;
            setTimeout(() => { this.swipedRecently = false; }, 260);
            this.goTo(index + (dx < 0 ? 1 : -1));
          } else if (strip) {
            strip.scrollLeft = left;
          }
        };
        this.stage.addEventListener('touchend', finish, options);
        this.stage.addEventListener('touchcancel', finish, options);

        // Touch and trackpads use native overflow scrolling. Allow mouse dragging too.
        this.querySelectorAll('[data-pdp-thumbs]').forEach(strip => {
          let mouse;
          strip.addEventListener('dragstart', event => event.preventDefault(), { signal });
          strip.addEventListener('pointerdown', event => {
            if (event.pointerType !== 'mouse' || event.button !== 0) return;
            mouse = { x: event.clientX, left: strip.scrollLeft };
          }, { signal });
          strip.addEventListener('pointermove', event => {
            if (!mouse || event.pointerType !== 'mouse') return;
            if (!event.buttons) { mouse = null; return; }
            const dx = mouse.x - event.clientX;
            if (Math.abs(dx) < 4 && !strip.hasPointerCapture(event.pointerId)) return;
            strip.setPointerCapture(event.pointerId);
            strip.scrollLeft = mouse.left + dx;
          }, { signal });
          const reset = () => { mouse = null; };
          strip.addEventListener('pointerup', reset, { signal });
          strip.addEventListener('pointercancel', reset, { signal });
        });
      }

      bindDialogCancel(signal) {
        [this.addendumDialog, this.lightbox].forEach((dlg) => {
          if (!dlg) return;
          dlg.addEventListener(
            'cancel',
            (event) => {
              event.preventDefault();
              if (dlg === this.lightbox) {
                this.closeLightbox();
              } else {
                this.animateCloseDialog(dlg);
              }
            },
            { signal },
          );
        });
      }

      animateCloseDialog(dialog, onClosed) {
        if (!dialog?.open || dialog.classList.contains('is-closing')) return;
        const reduced =
          this.dataset.motion === 'false' ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduced) {
          dialog.close();
          onClosed?.();
          return;
        }
        dialog.classList.add('is-closing');
        const finish = () => {
          dialog.classList.remove('is-closing');
          if (dialog.open) dialog.close();
          onClosed?.();
        };
        dialog.addEventListener('animationend', finish, { once: true });
        setTimeout(finish, 320);
      }

      bindAddendumScroll(signal) {
        if (!this.addendumCopy) return;
        this.addendumCopy.addEventListener(
          'scroll',
          () => this.syncAddendumNav(),
          { passive: true, signal },
        );
      }

      syncAddendumNav() {
        if (!this.addendumCopy) return;
        const topics = [...this.addendumCopy.querySelectorAll('[data-addendum-topic]')];
        if (!topics.length) return;
        const containerTop = this.addendumCopy.getBoundingClientRect().top;
        let currentId = topics[0].id;
        for (const topic of topics) {
          if (topic.getBoundingClientRect().top - containerTop <= 48) {
            currentId = topic.id;
          }
        }
        this.setActiveAddendumNav(currentId);
      }

      setActiveAddendumNav(activeId) {
        if (!this.addendumDialog) return;
        this.addendumDialog.querySelectorAll('[data-addendum-nav]').forEach((btn) => {
          if (btn.dataset.addendumNav === activeId) {
            btn.setAttribute('aria-current', 'location');
          } else {
            btn.removeAttribute('aria-current');
          }
        });
      }

      bindEditorEvents(signal) {
        this.addEventListener(
          'shopify:block:select',
          (event) => {
            const planBtn = event.target.closest('[data-pdp-plan]');
            if (planBtn) {
              this.selectPlan(planBtn);
            }
          },
          { signal },
        );
      }

      onClick(event) {
        const stepBtn = event.target.closest('[data-pdp-step]');
        if (stepBtn) {
          this.goTo(this.indices[this.mode] + Number(stepBtn.dataset.pdpStep));
          return;
        }

        const dotBtn = event.target.closest('[data-pdp-dot]');
        if (dotBtn) {
          this.goTo(Number(dotBtn.dataset.pdpDot));
          return;
        }

        const thumbBtn = event.target.closest('[data-pdp-thumb]');
        if (thumbBtn) {
          const thumbs = this.getThumbs();
          const idx = thumbs.indexOf(thumbBtn);
          if (idx >= 0) this.goTo(idx);
          return;
        }

        if (event.target.closest('[data-exit-pro-gallery]')) {
          this.setMode('product');
          return;
        }

        const enlargeBtn = event.target.closest('[data-pdp-enlarge]');
        if (enlargeBtn) {
          if (this.swipedRecently) return;
          this.openLightbox(enlargeBtn);
          return;
        }

        if (
          event.target.closest('[data-pdp-lightbox-close]') ||
          (this.lightbox && event.target === this.lightbox)
        ) {
          this.closeLightbox();
          return;
        }

        if (event.target.closest('[data-pdp-open-addendum]')) {
          if (this.addendumDialog) {
            this.addendumDialog.classList.remove('is-closing');
            this.addendumDialog.showModal();
            if (this.addendumCopy) this.addendumCopy.scrollTop = 0;
            this.syncAddendumNav();
          }
          return;
        }

        const addendumNavBtn = event.target.closest('[data-addendum-nav]');
        if (addendumNavBtn) {
          const targetId = addendumNavBtn.dataset.addendumNav;
          const targetSec = targetId ? document.getElementById(targetId) : null;
          if (targetSec && this.addendumCopy) {
            const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            targetSec.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
            this.setActiveAddendumNav(targetId);
          }
          return;
        }

        if (
          event.target.closest('[data-pdp-addendum-close]') ||
          (this.addendumDialog && event.target === this.addendumDialog)
        ) {
          this.animateCloseDialog(this.addendumDialog);
          return;
        }

        const qtyBtn = event.target.closest('[data-qty-step]');
        if (qtyBtn) {
          this.stepQty(Number(qtyBtn.dataset.qtyStep));
          return;
        }

        const planBtn = event.target.closest('[data-pdp-plan]');
        if (planBtn && !event.target.closest('a')) {
          this.selectPlan(planBtn);
        }
      }

      onKeydown(event) {
        const planBtn = event.target.closest?.('[data-pdp-plan]');
        if (planBtn && !event.target.closest('a') && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          this.selectPlan(planBtn);
          return;
        }
        if (!this.gallery?.contains(event.target)) return;
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          this.goTo(this.indices[this.mode] - 1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          this.goTo(this.indices[this.mode] + 1);
        }
      }

      setMode(nextMode) {
        if (nextMode !== 'product' && !this.getSlides(nextMode).length) {
          nextMode = 'product';
        }
        this.pauseAllVideos();
        this.mode = nextMode;
        if (this.gallery) this.gallery.dataset.mode = nextMode;
        this.renderGallery();
      }

      goTo(nextIndex) {
        const slides = this.getSlides();
        if (!slides.length) return;
        this.indices[this.mode] = (nextIndex + slides.length) % slides.length;
        this.renderGallery();
      }

      pauseAllVideos() {
        this.querySelectorAll('.moya-pdp__slides video').forEach((video) => {
          if (!video.paused) video.pause();
        });
      }

      syncSlideVideo(slide, isCurrent) {
        const videos = [...slide.querySelectorAll('video')];
        if (!videos.length) return;
        const isMobile = this.mobileQuery.matches;
        videos.forEach((video) => {
          const forMobile = video.classList.contains('moya-pdp__media--mobile');
          const forDesktop = video.classList.contains('moya-pdp__media--desktop');
          const matchesViewport =
            (!forMobile && !forDesktop) || (isMobile && forMobile) || (!isMobile && forDesktop);
          if (isCurrent && matchesViewport) {
            video.play().catch(() => {});
          } else if (!video.paused) {
            video.pause();
          }
        });
      }

      renderDots(count, activeIndex) {
        if (!this.dotsWrap) return;
        if (count <= 1) {
          this.dotsWrap.innerHTML = '';
          this.dotsCount = 0;
          return;
        }
        if (this.dotsCount !== count) {
          this.dotsWrap.innerHTML = Array.from(
            { length: count },
            (_, i) =>
              `<button type="button" data-pdp-dot="${i}" aria-label="Slide ${i + 1} of ${count}"></button>`,
          ).join('');
          this.dotsCount = count;
        }
        [...this.dotsWrap.children].forEach((dot, i) => {
          if (i === activeIndex) {
            dot.setAttribute('aria-current', 'true');
          } else {
            dot.removeAttribute('aria-current');
          }
        });
      }

      renderGallery() {
        this.querySelectorAll('[data-pdp-slides]').forEach((wrap) => {
          wrap.hidden = wrap.dataset.pdpSlides !== this.mode;
        });
        this.querySelectorAll('[data-pdp-thumbs]').forEach((wrap) => {
          wrap.hidden = wrap.dataset.pdpThumbs !== this.mode;
        });

        this.querySelectorAll('[data-exit-pro-gallery]').forEach((btn) => {
          btn.hidden = this.mode === 'product';
        });

        const activeSlides = this.getSlides();
        const activeThumbs = this.getThumbs();

        const activeIndex = Math.min(
          this.indices[this.mode] || 0,
          Math.max(0, activeSlides.length - 1),
        );
        this.indices[this.mode] = activeIndex;

        activeSlides.forEach((slide, i) => {
          const isCurrent = i === activeIndex;
          slide.classList.toggle('is-active', isCurrent);
          this.syncSlideVideo(slide, isCurrent);
        });

        activeThumbs.forEach((thumb, i) => {
          const isCurrent = i === activeIndex;
          thumb.classList.toggle('is-active', isCurrent);
          thumb.setAttribute('aria-selected', String(isCurrent));
          if (isCurrent) {
            const reduced = this.dataset.motion === 'false' || matchMedia('(prefers-reduced-motion: reduce)').matches;
            thumb.parentElement.scrollTo({ left: this.thumbPosition(thumb), behavior: reduced ? 'instant' : 'smooth' });
          }
        });

        this.renderDots(activeSlides.length, activeIndex);

        const currentSlide = activeSlides[activeIndex];
        const capTitle = currentSlide?.dataset.captionTitle?.trim() || '';
        const capBody = currentSlide?.dataset.caption?.trim() || '';
        if (this.captionEl) {
          const hasAny = Boolean(capTitle || capBody);
          this.captionEl.hidden = !hasAny;
          if (this.captionTitleEl) {
            this.captionTitleEl.textContent = capTitle;
            this.captionTitleEl.hidden = !capTitle;
          }
          if (this.captionBodyEl) {
            this.captionBodyEl.textContent = capBody;
            this.captionBodyEl.hidden = !capBody;
          }
        }

        const single = activeSlides.length <= 1;
        this.querySelectorAll('[data-pdp-step]').forEach((btn) => {
          btn.hidden = single;
        });
      }

      openLightbox(opener) {
        if (!this.lightbox || !this.lightboxMedia) return;
        const current = this.getSlides()[this.indices[this.mode]];
        if (!current) return;

        this.lightboxOpener = opener;
        this.lightboxMedia.innerHTML = '';

        const isMobile = this.mobileQuery.matches;
        const viewportEl =
          (isMobile && current.querySelector('.moya-pdp__media--mobile')) ||
          (!isMobile && current.querySelector('.moya-pdp__media--desktop')) ||
          null;
        const picture = current.querySelector('picture');
        const video = current.querySelector('video');
        const img = current.querySelector('img');
        if (viewportEl?.tagName === 'VIDEO' || (!viewportEl && video)) {
          const clone = (viewportEl || video).cloneNode(true);
          clone.classList.remove('moya-pdp__media--mobile', 'moya-pdp__media--desktop');
          clone.controls = true;
          clone.muted = false;
          this.lightboxMedia.appendChild(clone);
          clone.play().catch(() => {});
        } else if (viewportEl?.tagName === 'IMG') {
          const clone = viewportEl.cloneNode(true);
          clone.classList.remove('moya-pdp__media--mobile', 'moya-pdp__media--desktop');
          clone.removeAttribute('sizes');
          this.lightboxMedia.appendChild(clone);
        } else if (picture) {
          const clone = picture.cloneNode(true);
          clone.querySelector('img')?.removeAttribute('sizes');
          clone.querySelector('source')?.setAttribute('sizes', '100vw');
          this.lightboxMedia.appendChild(clone);
        } else if (img) {
          const clone = img.cloneNode(true);
          clone.removeAttribute('sizes');
          this.lightboxMedia.appendChild(clone);
        } else if (current.firstElementChild) {
          this.lightboxMedia.appendChild(current.firstElementChild.cloneNode(true));
        }

        const capTitle = current.dataset.captionTitle?.trim() || '';
        const capBody = current.dataset.caption?.trim() || '';
        const fullCap = [capTitle, capBody].filter(Boolean).join(' — ');
        if (this.lightboxCaption) {
          this.lightboxCaption.textContent = fullCap;
          this.lightboxCaption.hidden = !fullCap;
        }

        this.lightbox.classList.remove('is-closing');
        this.lightbox.showModal();
      }

      closeLightbox() {
        if (!this.lightbox?.open) return;
        this.lightboxMedia?.querySelectorAll('video').forEach((v) => v.pause());
        this.animateCloseDialog(this.lightbox, () => {
          this.lightboxOpener?.focus();
        });
      }

      stepQty(delta) {
        const input = this.querySelector('[data-qty-input]');
        if (!input) return;
        const min = Number(input.min) || 1;
        const max = input.max ? Number(input.max) : Infinity;
        const step = Number(input.step) || 1;
        const next = Math.min(max, Math.max(min, (Number(input.value) || min) + delta * step));
        input.value = String(next);
        this.syncQty();
      }

      syncQty() {
        const input = this.querySelector('[data-qty-input]');
        if (!input) return;
        const min = Number(input.min) || 1;
        const max = input.max ? Number(input.max) : Infinity;
        const step = Number(input.step) || 1;
        const value = Math.min(max, Math.max(min, Number(input.value) || min));
        const current = min + Math.floor((value - min) / step) * step;
        input.value = String(current);

        const minusBtn = this.querySelector('[data-qty-step="-1"]');
        const plusBtn = this.querySelector('[data-qty-step="1"]');
        if (minusBtn) minusBtn.disabled = current <= min;
        if (plusBtn) plusBtn.disabled = current + step > max;
        this.updatePrice(current);
      }

      updatePrice(quantity) {
        const row = this.querySelector('[data-money-sample]');
        if (!row) return;
        const unitPrice = Number(row.dataset.unitPrice) || 0;
        const unitCompare = Number(row.dataset.unitCompare) || unitPrice;
        const price = unitPrice * quantity;
        const compare = unitCompare * quantity;
        // Use Shopify's rendered currency placement, grouping and decimal precision.
        const format = (cents, trimZeros = false) => row.dataset.moneySample.replace(/\d[\d\s.,'’]*\d/, sample => {
          const decimal = sample.match(/([^\d])89$/)?.[1];
          const group = sample.match(/^1([^\d])234/)?.[1];
          const [whole, fraction] = (cents / 100).toFixed(decimal ? 2 : 0).split('.');
          const amount = group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, group) : whole;
          return decimal && !(trimZeros && fraction === '00') ? amount + decimal + fraction : amount;
        });
        row.querySelector('[data-pdp-price]').textContent = format(price);
        const original = row.querySelector('[data-pdp-compare-price]');
        original.hidden = compare <= price;
        original.textContent = compare > price ? format(compare) : '';
        const savings = row.querySelector('[data-pdp-savings]');
        if (savings) savings.textContent = 'Save ' + format(compare - price, true);
      }

      selectPlan(planBtn) {
        this.querySelectorAll('[data-pdp-plan]').forEach((btn) => {
          const selected = btn === planBtn;
          btn.classList.toggle('is-selected', selected);
          btn.setAttribute('aria-pressed', String(selected));
        });

        const targetMode = planBtn.dataset.galleryMode || 'product';
        this.setMode(targetMode);
      }
    },
  );
}
