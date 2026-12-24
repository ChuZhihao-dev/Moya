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
        this.bindBundleSubmit(signal);
        this.bindEditorEvents(signal);
        this.bindAddendumScroll(signal);
        this.bindDialogCancel(signal);

        this.mobileQuery.addEventListener('change', () => this.renderGallery(), { signal });

        const qtyInput = this.querySelector('[data-qty-input]');
        qtyInput?.addEventListener('input', () => {
          if (qtyInput.value && qtyInput.validity.valid) this.updatePrice(qtyInput.valueAsNumber);
        }, { signal });
        qtyInput?.addEventListener('change', () => this.syncQty(), { signal });

        this.giftStock = undefined;
        this.offer = this.querySelector('[data-gift-offer]');
        this.defaultPlan = this.querySelector('[data-pdp-plan].is-selected');
        if (this.offer) {
          this.setGiftStock(this.offer.dataset.giftCount);
          document.addEventListener('cart:change', () => this.refreshGiftStock().catch(() => {}), { signal });
          document.addEventListener('moya:cart-edited', () => this.refreshGiftStock().catch(() => {}), { signal });
          window.addEventListener('pageshow', event => {
            if (event.persisted) this.refreshGiftStock().catch(() => {});
          }, { signal });
        }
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

      setGiftStock(count) {
        const previous = this.giftStock;
        this.giftStock = Math.max(0, Number(count) || 0);
        const available = this.giftStock > 0;
        this.querySelectorAll('[data-gift-benefits]').forEach(card => { card.hidden = !available; });
        if (available && previous == null) this.selectPlan(this.offer);
        else if (!available && previous > 0 && this.defaultPlan) this.selectPlan(this.defaultPlan);
        else this.syncQty();
      }

      async refreshGiftStock() {
        const url = new URL(location.href);
        url.searchParams.set('section_id', this.dataset.offerSection);
        const request = this.stockRequest = Symbol();
        const response = await fetch(url, { cache: 'no-store', signal: this.abort.signal });
        if (!response.ok) throw new Error('Cannot check the offer');
        const html = new DOMParser().parseFromString(await response.text(), 'text/html');
        const fresh = html.querySelector('moya-product-details');
        if (request !== this.stockRequest || !fresh || fresh.dataset.devicePrice !== this.dataset.devicePrice) {
          throw new Error('Product changed');
        }
        const plan = fresh.querySelector('[data-gift-offer]');
        if (plan && (plan.dataset.giftId !== this.offer.dataset.giftId ||
            plan.dataset.bundleVariantId !== this.offer.dataset.bundleVariantId ||
            plan.dataset.totalPrice !== this.offer.dataset.totalPrice)) {
          throw new Error('Pro offer changed');
        }
        this.toggleAttribute('data-extra-gifts', fresh.hasAttribute('data-extra-gifts'));
        this.setGiftStock(plan?.dataset.giftCount || 0);
      }

      allocation(quantity) {
        const plan = this.querySelector('[data-pdp-plan].is-selected');
        const gifts = Math.min(quantity, this.giftStock || 0);
        const paid = plan?.dataset.bundleVariantId ? quantity - (plan === this.offer ? gifts : 0) : 0;
        return { plan, gifts, paid };
      }

      syncPurchase(error = '') {
        if (!this.form) return false;
        const { plan, paid } = this.allocation(Number(this.querySelector('[data-qty-input]').value));
        const unavailable = paid > 0 && plan.dataset.unavailable;
        const message = error || unavailable || '';
        const status = this.querySelector('[data-pdp-purchase-status]');
        status.textContent = message;
        status.hidden = !message;
        const disabled = this.dataset.deviceAvailable !== 'true' || !!unavailable || !!this.adding;
        this.form.querySelector('.moya-pdp__actions')?.setAttribute('aria-busy', String(!!this.adding));
        this.form.querySelectorAll('button[type="submit"]').forEach(button => {
          button.disabled = disabled;
        });
        return !disabled;
      }

      bindBundleSubmit(signal) {
        if (!this.form) return;
        this.form.addEventListener(
          'submit',
          async (event) => {
            if (!this.syncPurchase()) {
              event.preventDefault();
              event.stopImmediatePropagation();
              return;
            }
            const bundleId = this.querySelector('[data-pdp-bundle-id]')?.value?.trim();
            if (!bundleId && !this.offer) return;

            event.preventDefault();
            event.stopImmediatePropagation();

            const submitter = event.submitter;
            const isBuyNow = submitter?.name === 'checkout';
            const mainVariantId = Number(this.querySelector('[data-pdp-variant-id]')?.value);
            const qty = Math.max(1, Number(this.querySelector('[data-qty-input]')?.value) || 1);
            const planProp = this.querySelector('[data-pdp-plan-property]')?.value || '';

            if (!mainVariantId) return;

            const mainItem = { id: mainVariantId, quantity: qty };
            if (planProp) mainItem.properties = { 'AI Plan': planProp };
            if (bundleId) mainItem.properties = { ...mainItem.properties, _moya_pro: '1' };

            const { gifts, paid } = this.allocation(qty);
            const items = [mainItem];
            if (gifts) items.push({ id: Number(this.offer.dataset.giftId), quantity: gifts });
            if (paid) items.push({ id: Number(bundleId), quantity: paid });

            this.adding = true;
            this.syncPurchase();
            let error = '';
            try {
              if (this.offer) {
                try {
                  await this.refreshGiftStock();
                } catch {
                  error = 'Unable to verify the offer. Refresh this page before ordering.';
                  return;
                }
                const current = this.allocation(qty);
                if (current.gifts !== gifts || current.paid !== paid ||
                    this.querySelector('[data-qty-input]').valueAsNumber !== qty ||
                    this.querySelector('[data-pdp-plan-property]').value !== planProp) {
                  error = 'Your selection or gift availability changed. Review the updated total and try again.';
                  return;
                }
              }
              const root = window.Shopify?.routes?.root || '/';
              await window.MoyaCart.add(items, this.dataset.offerSection, this.offer?.dataset.giftId);
              if (gifts) this.setGiftStock(this.giftStock - gifts);
              if (isBuyNow) {
                window.location.href = root + (this.hasAttribute('data-extra-gifts') ? 'cart' : 'checkout');
                return;
              }
              document.documentElement.dispatchEvent(
                new CustomEvent('cart:refresh', { bubbles: true }),
              );
              const cartDrawer = document.querySelector('cart-drawer');
              if (cartDrawer && typeof cartDrawer.show === 'function') {
                cartDrawer.show();
              } else {
                window.location.href = `${root}cart`;
              }
            } catch (err) {
              error = err.message || 'Unable to confirm your cart. Please check it before trying again.';
              document.documentElement.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));
              if (this.offer) await this.refreshGiftStock().catch(() => {});
            } finally {
              this.adding = false;
              this.syncPurchase(error);
            }
          },
          { capture: true, signal },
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
        if (planBtn) {
          this.selectPlan(planBtn);
        }
      }

      onKeydown(event) {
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
        const video =
          (isMobile && current.querySelector('video.moya-pdp__media--mobile')) ||
          current.querySelector('video.moya-pdp__media--desktop') ||
          current.querySelector('video');
        const img = current.querySelector('img');
        if (video) {
          const clone = video.cloneNode(true);
          clone.classList.remove('moya-pdp__media--mobile', 'moya-pdp__media--desktop');
          clone.controls = true;
          clone.muted = false;
          this.lightboxMedia.appendChild(clone);
          clone.play().catch(() => {});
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
        const { plan, gifts, paid } = this.allocation(quantity);
        const device = Number(this.dataset.devicePrice);
        const deviceCompare = Number(this.dataset.deviceCompare);
        const price = device * (quantity - paid) + Number((plan || row).dataset.totalPrice) * paid;
        const compare = deviceCompare * (quantity - paid) + Number((plan || row).dataset.totalCompare) * paid;
        if (this.offer) {
          const free = gifts === quantity;
          const regular = this.offer.querySelector('[data-regular-price]');
          if (regular) regular.hidden = free;
          this.offer.querySelector('[data-gift-label]').hidden = !free;
          const summary = this.querySelector('[data-gift-summary]');
          summary.hidden = !gifts;
          summary.textContent = gifts
            ? `${gifts} × 12-month Pro activation card included. Activate and renew in the Moya app.` + (paid ? ` ${paid} × regular Pro at the listed price.` : '')
            : '';
        }
        this.syncPurchase();
        // Use Shopify's rendered currency placement, grouping and decimal precision.
        const format = cents => row.dataset.moneySample.replace(/\d[\d\s.,'’]*\d/, sample => {
          const decimal = sample.match(/([^\d])89$/)?.[1];
          const group = sample.match(/^1([^\d])234/)?.[1];
          const [whole, fraction] = (cents / 100).toFixed(decimal ? 2 : 0).split('.');
          const amount = group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, group) : whole;
          return decimal ? amount + decimal + fraction : amount;
        });
        row.querySelector('[data-pdp-price]').textContent = format(price);
        const original = row.querySelector('[data-pdp-compare-price]');
        original.hidden = compare <= price;
        original.textContent = compare > price ? format(compare) : '';
      }

      selectPlan(planBtn) {
        this.querySelectorAll('[data-pdp-plan]').forEach((btn) => {
          const selected = btn === planBtn;
          btn.classList.toggle('is-selected', selected);
          btn.setAttribute('aria-pressed', String(selected));
        });

        const propInput = this.querySelector('[data-pdp-plan-property]');
        if (propInput && planBtn.dataset.planValue) {
          propInput.value = planBtn.dataset.planValue;
        }

        const bundleInput = this.querySelector('[data-pdp-bundle-id]');
        if (bundleInput) {
          bundleInput.value = planBtn.dataset.bundleVariantId || '';
        }

        this.syncQty();
        const targetMode = planBtn.dataset.galleryMode || 'product';
        this.setMode(targetMode);
      }
    },
  );
}
