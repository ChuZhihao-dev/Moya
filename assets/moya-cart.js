// Private line properties isolate each add, even when two devices share a variant.
(() => {
  const root = window.Shopify?.routes?.root || '/';
  const review = 'Please review your cart before checking out.';
  let busy = false;
  const group = (cart, token) => cart.items.filter(i => i.properties?._moya_bundle === token);
  const role = line => line.properties?._moya_role;
  const read = () => request('cart.js');
  async function request(path, data) {
    const response = await fetch(root + path, data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(data),
    } : { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok || result.status >= 400) throw new Error(result.description || review);
    return result;
  }

  function matches(lines, expected) {
    const device = lines.find(i => role(i) === 'device');
    return lines.length === expected.length && expected.every(item => {
      const line = lines.find(i => role(i) === role(item));
      return line && line.variant_id === item.id && line.quantity === item.quantity &&
        (line === device ? !line.parent_relationship : device && line.parent_relationship?.parent_key === device.key);
    });
  }

  async function exclusive(action) {
    if (busy) throw new Error('A cart update is in progress. Please wait.');
    busy = true;
    const surfaces = [...document.querySelectorAll('cart-drawer .cart-drawer__line-items, cart-drawer [slot="footer"], .cart-order')].filter(el => !el.inert);
    surfaces.forEach(el => { el.inert = true; });
    try {
      return await action();
    } finally {
      surfaces.forEach(el => { el.inert = false; });
      busy = false;
    }
  }

  const change = (line, quantity) => request('cart/change.js', { id: line.key, quantity });
  const describe = line => ({ id: line.variant_id, quantity: line.quantity, properties: line.properties });

  // Only modify the owned group. Never clear, replace or replay the rest of the cart.
  async function reconcile(token, target, cart) {
    let lines = group(cart, token);
    if (!target.length) {
      const device = lines.find(i => role(i) === 'device');
      if (device) lines = group(await change(device, 0), token);
      for (const child of lines) await change(child, 0);
      return;
    }
    const [parent, ...children] = target;
    const device = lines.find(i => role(i) === 'device');
    if (!device) throw new Error(review);
    if (device.quantity !== parent.quantity) lines = group(await change(device, parent.quantity), token);
    for (const kind of ['gift', 'paid']) {
      const current = lines.find(i => role(i) === kind);
      const desired = children.find(i => role(i) === kind);
      if (current && current.quantity !== desired?.quantity) {
        lines = group(await change(current, desired?.quantity || 0), token);
      } else if (!current && desired) {
        const parentKey = lines.find(i => role(i) === 'device').key;
        await request('cart/add.js', { items: [{ ...desired, parent_line_key: parentKey }] });
        lines = group(await read(), token);
      }
    }
  }

  async function commit(token, before, target, apply) {
    const previous = group(before, token).map(describe).sort((a,b) => Number(role(b) === 'device') - Number(role(a) === 'device'));
    try {
      await apply();
      const after = await read();
      if (!matches(group(after, token), target)) throw new Error('The requested quantities are unavailable.');
      return after;
    } catch (error) {
      // Shopify can apply part of a multi-item add even on HTTP 422.
      try {
        const latest = await read();
        const lines = group(latest, token);
        if (matches(lines, target)) return latest;
        if (!matches(lines, previous)) {
          await reconcile(token, previous, latest);
          if (!matches(group(await read(), token), previous)) throw new Error(review);
        }
      } catch {
        throw new Error('Unable to restore the previous quantities. ' + review);
      }
      throw new Error((error.message || review) + ' Cart quantities were not changed.');
    }
  }

  function add(items, section, giftId) {
    return exclusive(async () => {
      const before = await read();
      const token = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join('-');
      const target = items.map((item, index) => ({
        ...item,
        properties: {
          ...item.properties, _moya_bundle: token,
          _moya_role: !index ? 'device' : String(item.id) === giftId ? 'gift' : 'paid',
          ...(!index ? { _moya_section: section } : {}),
        },
        ...(index ? { parent_id: items[0].id } : {}),
      }));
      return commit(token, before, target, () => request('cart/add.js', { items: target }));
    });
  }

  function notice(message, confirmCharge = false) {
    const dialog = document.createElement('dialog');
    dialog.className = 'moya-cart-dialog';
    dialog.setAttribute('aria-labelledby', 'moya-cart-notice-title');
    dialog.setAttribute('aria-describedby', 'moya-cart-notice-message');
    dialog.innerHTML = `
      <h2 id="moya-cart-notice-title"></h2>
      <p id="moya-cart-notice-message"></p>
      <form method="dialog">
        ${confirmCharge ? '<button value="cancel" autofocus>Cancel</button>' : ''}
        <button value="accept">${confirmCharge ? 'Continue' : 'Got it'}</button>
      </form>`;
    dialog.querySelector('h2').textContent = confirmCharge ? 'Update your plan?' : 'Check your cart';
    dialog.querySelector('p').textContent = message;
    const host = document.querySelector('cart-drawer[open] .cart-drawer__inner') || document.body;
    host.append(dialog);
    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(dialog.returnValue === 'accept');
      }, { once: true });
      dialog.showModal();
    });
  }

  async function selection(device, lines, quantity, currency) {
    if (!quantity) return [];
    const url = new URL(device.url, location.origin);
    if (url.origin !== location.origin) throw new Error(review);
    url.searchParams.set('section_id', device.properties._moya_section);
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(review);
    const html = new DOMParser().parseFromString(await response.text(), 'text/html');
    const plan = [...html.querySelectorAll('[data-pdp-plan]')].find(el =>
      el.dataset.planValue === device.properties['AI Plan']);
    const offer = html.querySelector('[data-gift-offer]');
    if (!plan || (device.properties._moya_pro && !plan.dataset.bundleVariantId)) throw new Error(review);
    const gift = lines.find(i => role(i) === 'gift');
    const paid = lines.find(i => role(i) === 'paid');
    const paidId = Number(plan.dataset.bundleVariantId);
    if ((gift && gift.variant_id !== Number(offer?.dataset.giftId)) || (paid && paid.variant_id !== paidId)) {
      throw new Error('This offer changed. Remove the device and add it again.');
    }
    const gifts = Math.min(quantity, (gift?.quantity || 0) + Number(offer?.dataset.giftCount || 0));
    const charge = paidId ? quantity - (offer === plan ? gifts : 0) : 0;
    if (charge && plan.dataset.unavailable) throw new Error(plan.dataset.unavailable);
    if (charge > (paid?.quantity || 0)) {
      const cents = Number(plan.dataset.totalPrice) - Number(html.querySelector('moya-product-details').dataset.devicePrice);
      const extra = new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents * (charge - (paid?.quantity || 0)) / 100);
      if (!await notice('This change adds ' + extra + ' in Pro charges.', true)) return null;
    }
    const child = (id, quantity, kind) => ({ id, quantity, properties: {
      _moya_bundle: device.properties._moya_bundle, _moya_role: kind,
    } });
    const result = [{ ...describe(device), quantity }];
    if (gifts) result.push(child(Number(offer.dataset.giftId), gifts, 'gift'));
    if (charge) result.push(child(paidId, charge, 'paid'));
    return result;
  }

  async function edit(input, quantity) {
    const original = Number(input.defaultValue);
    input.value = original;
    if (busy || !Number.isSafeInteger(quantity) || quantity < 0 || quantity === original) return;
    const card = input.closest('.moya-bag__set');
    card?.setAttribute('aria-busy', 'true');
    try {
      const result = await exclusive(async () => {
        const before = await read();
        const device = before.items.find(i => i.key === input.dataset.lineKey);
        if (!device || device.quantity !== original || role(device) !== 'device') throw new Error(review);
        const token = device.properties._moya_bundle;
        const target = await selection(device, group(before, token), quantity, before.currency);
        if (!target) return null;
        return commit(token, before, target, () => reconcile(token, target, before));
      });
      if (!result) {
        card?.removeAttribute('aria-busy');
        return;
      }
    } catch (error) {
      await notice(error.message || review);
    }
    if (window.themeVariables?.settings.pageType === 'cart') location.reload();
    else {
      document.documentElement.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));
      document.dispatchEvent(new CustomEvent('moya:cart-edited'));
    }
  }

  document.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('line-item-quantity[data-moya-device] input')) {
      event.preventDefault();
      event.target.blur();
    }
  }, true);

  // Capture before the theme's generic line-item-quantity handler.
  for (const type of ['change', 'click']) {
    document.addEventListener(type, event => {
      const control = event.target.closest('line-item-quantity[data-moya-device]');
      if (!control) return;
      const remove = type === 'click' && event.target.closest('a');
      const step = type === 'click' && event.target.closest('[data-step]');
      if (!remove && !step && (type !== 'change' || !event.target.matches('input'))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const input = control.querySelector('input');
      if (control.closest('[aria-busy="true"]')) return;
      const next = step ? Number(input.defaultValue) + Number(step.dataset.step) : Number(input.value);
      edit(input, remove ? 0 : input.value.trim() ? next : NaN);
    }, true);
  }
  window.MoyaCart = { add };
})();

// Each drawer refresh renders a fresh device count, including browser history restores.
customElements.define('moya-cart-count', class extends HTMLElement {
  connectedCallback() {
    const link = document.querySelector('[data-moya-cart-link]');
    if (!link || !this.closest('cart-drawer')) return;
    const badge = link.querySelector('[data-moya-count]');
    const count = Number(this.textContent) || 0;
    badge.querySelector('.count-bubble').textContent = String(count);
    badge.hidden = !count;
    link.hidden = this.hasAttribute('data-empty');
  }
});
