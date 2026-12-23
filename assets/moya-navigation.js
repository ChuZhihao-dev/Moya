const reduce = matchMedia('(prefers-reduced-motion: reduce)');
function isLocalAnchor(link) {
  return link.hash && link.origin === location.origin && link.pathname === location.pathname &&
    (!link.search || link.search === location.search);
}

function target(hash) {
  if (!hash) return null;
  let id;
  try { id = decodeURIComponent(hash.slice(1)); } catch { return null; }
  const element = document.getElementById(id);
  return element?.hasAttribute('data-nav-parent') ? element.parentElement : element;
}

function jump(element, instant = false) {
  const immediate = instant || reduce.matches;
  const offset = element.matches('moya-science-scenes') ? 0 : document.querySelector('store-header')?.offsetHeight || 0;
  const top = scrollY + element.getBoundingClientRect().top - offset;
  if (window.moyaLenis && !window.moyaLenis.isStopped) {
    window.moyaLenis.scrollTo(top, { immediate });
  } else {
    window.scrollTo({ top, behavior: immediate ? 'instant' : 'smooth' });
  }
}

// Close the drawer and release its scroll lock before moving the page.
document.addEventListener('click', async event => {
  const link = event.target.closest('a[data-moya-nav]');
  if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || !isLocalAnchor(link) || link.target === '_blank') return;
  const section = target(link.hash);
  if (!section) return;
  event.preventDefault();
  await link.closest('navigation-drawer')?.hide();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  section.setAttribute('tabindex', '-1');
  section.focus({ preventScroll: true });
  jump(section);
}, true);

// The menu owns all destinations. Rebuild after changes in the theme editor.
let anchors = [];
let frame;
function collect() {
  anchors = [...document.querySelectorAll('a[data-moya-nav]')]
    .filter(isLocalAnchor)
    .map(link => ({ link, section: target(link.hash) }))
    .filter(item => item.section);
  schedule();
}

function markLocation() {
  frame = 0;
  const edge = innerHeight / 4;
  const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  let active;
  let closest = -Infinity;
  for (const { section } of anchors) {
    const rect = section.getBoundingClientRect();
    if (rect.top > closest && rect.top <= (bottom ? innerHeight : edge) && rect.bottom > 0 &&
        (bottom || rect.bottom > edge)) {
      closest = rect.top;
      active = section;
    }
  }
  for (const { link, section } of anchors) {
    if (active === section) {
      if (link.getAttribute('aria-current') !== 'location') link.setAttribute('aria-current', 'location');
    } else if (link.hasAttribute('aria-current')) link.removeAttribute('aria-current');
  }
}

function schedule() {
  if (!frame && anchors.length) frame = requestAnimationFrame(markLocation);
}

const initial = location.hash;
document.addEventListener('moya:scenes-ready', () => {
  const section = target(initial);
  if (section && location.hash === initial && anchors.some(item => item.section === section)) {
    requestAnimationFrame(() => jump(section, true));
  }
}, { once: true });
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule);
addEventListener('pageshow', schedule);
document.addEventListener('shopify:section:load', collect);
document.addEventListener('shopify:section:unload', collect);
collect();
