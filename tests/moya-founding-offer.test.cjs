const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

let Details;
vm.runInNewContext(fs.readFileSync(require.resolve('../assets/moya-product-details.js'), 'utf8'), {
  HTMLElement: class {},
  customElements: { get() {}, define(name, component) { Details = component; } },
});

test('Pro charges only uncovered units, Lite also receives available cards', () => {
  const page = new Details();
  const pro = page.offer = { dataset: { bundleVariantId: '19' } };
  const lite = { dataset: {} };
  for (const [plan, stock, gifts, paid] of [
    [pro, 50, 2, 0], [pro, 1, 1, 1], [pro, 0, 0, 2],
    [lite, 50, 2, 0], [lite, 1, 1, 0], [lite, 0, 0, 0],
  ]) {
    page.querySelector = () => plan;
    page.giftStock = stock;
    const result = page.allocation(2);
    assert.equal(result.gifts, gifts);
    assert.equal(result.paid, paid);
  }
});

test('checkout counts all lines and rejects standalone or excess gifts', async () => {
  const { cartValidationsGenerateRun } = await import('../docs/moya-founding-validation/cart_validations_generate_run.mjs');
  const line = (product, quantity = 1) => ({ merchandise: { product }, quantity });
  const device = line({ device: true });
  const card = line({ gift: true });
  const errors = (...lines) => cartValidationsGenerateRun({ cart: { lines } }).operations.length;
  assert.equal(errors(card), 1);
  assert.equal(errors(device, card, card), 1);
  assert.equal(errors(device, device, line({ gift: true }, 2)), 0);
  assert.equal(errors(device, card, line({})), 0);
  assert.equal(errors(device), 0);
  assert.equal(errors(line({ gift: true, device: true })), 1);
});
