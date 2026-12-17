// The invitation has its own playback clock. Inline Moya Talk remains scroll driven.
function clipDevice(settings) {
  const shared = settings.sharedClips === 'true' && !navigator.connection?.saveData;
  return !shared && matchMedia('(max-width: 749px)').matches ? 'mobile' : 'desktop';
}

class MoyaTalkEntry extends HTMLElement {
  #dialog;
  #body;
  #controller;
  #session;

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    this.#dialog = this.querySelector('dialog');
    this.#body = this.querySelector('.moya-invite__body');
    const card = this.querySelector('.moya-invite__card');
    const template = this.querySelector('[data-conversation]');
    const settings = template.content.querySelector('moya-talk').dataset;
    let intro;
    // Reuse the buffered element on first open. No playback until the user opens the dialog.
    const warmup = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || document.hidden || navigator.connection?.saveData ||
          settings.motion === 'false' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      warmup.disconnect();
      const original = template.content.querySelector('[data-clip="intro"]');
      if (!original) return;
      intro = document.importNode(original, true);
      intro.muted = true;
      intro.preload = 'auto';
      intro.src = intro.dataset[clipDevice(settings)];
    }, { rootMargin: '400px 0px' });
    warmup.observe(card);
    signal.addEventListener('abort', () => {
      warmup.disconnect();
      intro?.removeAttribute('src');
      intro = null;
    }, { once: true });
    card.addEventListener('click', () => {
      if (this.#dialog.open) return;
      this.#reset();
      this.#dialog.showModal();
      warmup.disconnect();
      const fragment = template.content.cloneNode(true);
      if (intro && !intro.error && intro.getAttribute('src') === intro.dataset[clipDevice(settings)]) {
        fragment.querySelector('[data-clip="intro"]').replaceWith(intro);
      }
      intro = null;
      this.#session = new MoyaConversation(this.#body, fragment);
    }, { signal });
    this.#dialog.addEventListener('click', event => {
      if (event.target === this.#dialog || event.target.closest('.moya-invite__close, a[href]')) this.#dialog.close();
    }, { signal });
    this.#dialog.addEventListener('close', () => {
      if (!this.#dialog.open) this.#reset();
    }, { signal });
  }

  #reset() {
    this.#session?.stop();
    this.#session = null;
    this.#body.replaceChildren();
  }

  disconnectedCallback() {
    this.#controller.abort();
    this.#dialog.close();
    this.#reset();
  }
}

class MoyaConversation {
  #typing;
  #timeout;
  #serial = 0;
  #pose = 'intro';
  #queued;
  #active;

  constructor(body, fragment) {
    const source = fragment.querySelector('moya-talk');
    this.settings = source.dataset;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.motion = !this.reduced && this.settings.motion !== 'false';
    this.nodes = new Map(JSON.parse(source.querySelector('[data-nodes]').textContent).map(node => [node.key, node]));
    this.start = this.nodes.get(this.settings.start) || this.nodes.values().next().value;
    this.stage = source.querySelector('[data-stage]');
    this.stage.style.cssText = source.style.cssText;
    this.stage.querySelector('.moya-talk__title').remove();
    this.stage.querySelector('[data-listening]').remove();
    this.stage.querySelector('[data-dots]').remove();
    this.stage.querySelector('[data-answer-label]').textContent = 'MOYA';
    this.ui = this.stage.querySelector('[data-interface]');
    this.options = this.ui.querySelector('[data-options]');
    this.asked = this.ui.querySelector('[data-asked]');
    this.answer = this.ui.querySelector('[data-answer]');
    this.live = this.ui.querySelector('[data-live]');
    this.clips = new Map([...this.stage.querySelectorAll('[data-clip]')].map(v => [v.dataset.clip, v]));
    this.device = clipDevice(this.settings);
    body.append(this.stage);
    if (this.motion) this.play('intro');
    else this.begin();
  }

  stop() {
    this.#serial++;
    clearTimeout(this.#typing);
    clearTimeout(this.#timeout);
    this.clips.forEach(v => v.pause());
  }

  prepare(name) {
    const clip = this.clips.get(name);
    if (clip && !clip.src) {
      clip.muted = true;
      clip.preload = 'auto';
      clip.src = clip.dataset[this.device];
    }
    return clip;
  }

  play(name) {
    const id = ++this.#serial;
    this.#pose = name;
    clearTimeout(this.#timeout);
    const clip = this.prepare(name);
    const fail = () => {
      if (id !== this.#serial) return;
      this.#serial++;
      clearTimeout(this.#timeout);
      clip?.pause();
      this.#queued = null;
      if (name === 'intro') this.begin();
      else if (name !== 'breathe') this.play('breathe');
    };
    if (!clip) return fail();
    clip.loop = name === 'breathe';
    clip.onerror = fail;
    clip.onended = () => {
      if (id !== this.#serial) return;
      clearTimeout(this.#timeout);
      if (name === 'intro') return this.begin();
      const queued = this.#queued;
      this.#queued = null;
      if (name === 'hug' || name === 'look-up') {
        this.#pose = name === 'hug' ? 'hugged' : 'looking';
        if (queued) this.gesture(queued);
      } else this.play(queued || 'breathe');
    };
    // Keep the previous opaque frame in place through loading, seeking and decoding.
    const reveal = () => {
      if (id !== this.#serial) return;
      clearTimeout(this.#timeout);
      const old = this.#active;
      clip.classList.add('is-active');
      if (old && old !== clip) {
        old.classList.remove('is-active');
        old.pause();
      }
      this.#active = clip;
      if (name === 'intro') this.prepare('breathe');
      if (name === 'breathe') {
        this.prepare('hug');
        this.prepare('look-up');
      }
      if (name === 'hug') this.prepare('return');
      if (name === 'look-up') this.prepare('look-down');
      if (!clip.loop) this.#timeout = setTimeout(fail, (clip.duration || 5) * 1000 + 3000);
    };
    this.#timeout = setTimeout(fail, 3000);
    const start = () => {
      if (id !== this.#serial) return;
      if (clip.requestVideoFrameCallback) clip.requestVideoFrameCallback(reveal);
      clip.play().then(() => {
        if (!clip.requestVideoFrameCallback) requestAnimationFrame(() => requestAnimationFrame(reveal));
      }).catch(fail);
    };
    if (clip.ended || clip.currentTime > .03) {
      clip.addEventListener('seeked', start, { once: true });
      clip.currentTime = 0;
    } else start();
  }

  gesture(name) {
    if (!this.motion || !['hug', 'look-up'].includes(name)) return;
    if (this.#pose === 'hugged') this.play('return');
    else if (this.#pose === 'looking') this.play('look-down');
    else if (this.#pose === 'breathe') this.play(name);
    else this.#queued = name;
  }

  begin() {
    this.ui.hidden = false;
    if (this.motion) this.play('breathe');
    if (!this.motion || !this.clips.has('breathe')) {
      const full = this.stage.querySelector('[data-poster="full"]');
      if (full) full.hidden = false;
    }
    this.ask(this.start);
  }

  type(target, text, speed, done) {
    const chars = Array.from(text || '');
    let index = 0;
    target.textContent = '';
    const instant = this.reduced || this.settings.reveal === 'false';
    target.classList.toggle('is-typing', !instant);
    const tick = () => {
      if (!instant && index < chars.length) {
        target.textContent += chars[index++];
        this.#typing = setTimeout(tick, speed);
        return;
      }
      target.textContent = text || '';
      target.classList.remove('is-typing');
      this.live.textContent = target.textContent;
      done();
    };
    tick();
  }

  ask(node, keyboard = false) {
    if (!node) return;
    this.asked.hidden = true;
    this.answer.hidden = false;
    this.options.replaceChildren();
    this.type(this.answer.querySelector('[data-reply]'), node.prompt, Number(this.settings.speed), () => {
      this.#typing = setTimeout(() => {
        for (const [index, choice] of node.options.entries()) {
          if (!choice.label || (choice.action === 'next' && !this.nodes.has(choice.next))) continue;
          const link = choice.action === 'link';
          const button = document.createElement(link ? 'a' : 'button');
          if (link) {
            if (!/^(https?:|mailto:|tel:|[/#])/i.test(choice.href || '')) continue;
            button.href = choice.href;
          } else {
            button.type = 'button';
            button.addEventListener('click', event => this.respond(choice, event.detail === 0));
          }
          button.dataset.choice = index;
          button.className = 'moya-talk__option';
          button.textContent = choice.label;
          this.options.append(button);
        }
        if (keyboard) this.options.firstElementChild?.focus({ preventScroll: true });
      }, this.reduced ? 0 : Number(this.settings.delay));
    });
  }

  respond(choice, keyboard) {
    this.options.replaceChildren();
    if (choice.action === 'restart') return this.ask(this.start, keyboard);
    this.asked.hidden = false;
    this.gesture(choice.motion);
    this.type(this.asked.querySelector('[data-question]'), choice.label, 28, () => {
      this.#typing = setTimeout(() => {
        this.type(this.answer.querySelector('[data-reply]'), choice.reply, Number(this.settings.speed), () => {
          this.#typing = setTimeout(() => this.ask(this.nodes.get(choice.next), keyboard), this.reduced ? 0 : 900);
        });
      }, this.reduced ? 0 : 180);
    });
  }
}
if (!customElements.get('moya-talk-entry')) customElements.define('moya-talk-entry', MoyaTalkEntry);
