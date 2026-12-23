const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');

function setup(partial) {
  // Another order of the same variant must survive a failed add.
  const previous = { key: 'old', variant_id: 10, quantity: 2, properties: {} };
  const lines = [previous];
  const changes = [];
  const window = {};
  const fetch = async (url, options) => {
    const payload = options.body && JSON.parse(options.body);
    if (url === '/cart/add.js') {
      for (const item of payload.items) {
        const kind = item.properties._moya_role;
        if (partial === 'orphan' && kind !== 'paid') continue;
        lines.push({
          variant_id: item.id, properties: item.properties, key: kind,
          quantity: partial === 'short' && kind === 'device' ? 1 : item.quantity,
          parent_relationship: item.parent_id && partial !== 'orphan' ? { parent_key: 'device' } : null,
        });
      }
      if (partial === 'orphan') return { ok: false, json: async () => ({description: 'Limit'}) };
    }
    if (url === '/cart/change.js') {
      changes.push(payload.id);
      assert.equal(payload.quantity, 0);
      for (let i = lines.length - 1; i >= 0; i--) {
        if (lines[i].key === payload.id || lines[i].parent_relationship?.parent_key === payload.id) lines.splice(i, 1);
      }
    }
    return { ok: true, json: async () => ({ items: structuredClone(lines) }) };
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../assets/moya-cart.js'), 'utf8'), {
    window, fetch, crypto: webcrypto, HTMLElement: class {}, customElements: { define() {} }, document: { addEventListener() {}, querySelectorAll: () => [] },
  });
  const add = () => window.MoyaCart.add([{id:10, quantity:2}, {id:11, quantity:1}, {id:12, quantity:1}], 'main', '11');
  return { add, lines, previous, changes };
}

test('device owns both free and paid nested items with a unique group', async () => {
  const { add, lines } = setup();
  await add();
  assert.deepEqual(lines.slice(1).map(i => i.properties._moya_role), ['device', 'gift', 'paid']);
  assert.equal(lines[1].properties._moya_bundle, lines[3].properties._moya_bundle);
  assert.equal(lines[2].parent_relationship.parent_key, lines[1].key);
  assert.equal(lines[3].parent_relationship.parent_key, lines[1].key);
});
for (const [failure, removed] of [['orphan', 'paid'], ['short', 'device']]) {
  test('restores only the new group on ' + failure, async () => {
    const { add, lines, previous, changes } = setup(failure);
    await assert.rejects(add, /Cart quantities were not changed/);
    assert.deepEqual(changes, [removed]);
    assert.deepEqual(lines, [previous]);
  });
}
