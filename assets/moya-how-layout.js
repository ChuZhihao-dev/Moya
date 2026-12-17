// Observe captions independently of the media so short text can enter on mobile.
class MoyaHowLayout extends HTMLElement {
  connectedCallback() {
    if (!('IntersectionObserver' in window)) return;

    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const visibleVideos = new Set();
    const syncVideo = video => {
      if (document.hidden || motion.matches) {
        video.pause();
      } else if (video.paused) {
        video.muted = true;
        video.play().catch(() => {}); // Keep the poster if autoplay is unavailable.
      }
    };
    const syncPlayback = () => visibleVideos.forEach(syncVideo);

    this.controller = new AbortController();
    const { signal } = this.controller;
    document.addEventListener('visibilitychange', syncPlayback, { signal });
    motion.addEventListener('change', syncPlayback, { signal });

    this.observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const target = entry.target;
        const isVideo = target instanceof HTMLVideoElement;
        if (!entry.isIntersecting) {
          if (isVideo) {
            target.pause();
            visibleVideos.delete(target);
          } else {
            target.classList.remove('in-view');
          }
        } else if (entry.intersectionRatio >= 0.6 ||
                   entry.boundingClientRect.height > entry.rootBounds?.height) {
          if (isVideo) {
            visibleVideos.add(target);
            syncVideo(target);
          } else {
            target.classList.add('in-view');
          }
        }
      }
    }, { threshold: [0, 0.6] });

    if (this.hasAttribute('reveal')) {
      this.querySelectorAll('.moya-how__caption').forEach(caption => this.observer.observe(caption));
      this.classList.add('has-caption-reveal');
    }
    if (!navigator.connection?.saveData) {
      // Give the first film extra runway without fetching the entire mobile stack.
      const first = this.querySelector('video');
      if (first) {
        this.firstWarmup = new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting || motion.matches || document.hidden) return;
          first.preload = 'auto';
          this.firstWarmup.disconnect();
        }, { rootMargin: '0px 0px 1500px' });
        this.firstWarmup.observe(first);
      }
      this.warmup = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting || motion.matches || document.hidden) continue;
          target.preload = 'auto';
          this.warmup.unobserve(target);
        }
      }, { rootMargin: '500px 0px' });
    }
    this.querySelectorAll('video').forEach(video => {
      this.warmup?.observe(video);
      this.observer.observe(video);
    });
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.firstWarmup?.disconnect();
    this.warmup?.disconnect();
    this.observer?.disconnect();
    this.querySelectorAll('video').forEach(video => video.pause());
    this.classList.remove('has-caption-reveal');
  }
}

if (!customElements.get('moya-how-layout')) customElements.define('moya-how-layout', MoyaHowLayout);
