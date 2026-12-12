const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'assinatura.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'assinatura.html'), 'utf8');
const pending = { versao: 2, plano: 'aguardando_cartao' };
const offer = { enabled: true, publicKey: 'TEST-public', price: 59.90, trialDays: 7, offerVersion: 'trial7-v1' };
const settle = () => new Promise(resolve => setImmediate(resolve));

function harness(options = {}) {
  const nodes = new Map(), calls = [], subscriptions = [], forms = [];
  let authCallback, unmounted = 0, initialized = 0;
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, { hidden: false, checked: false, disabled: false, textContent: '', handlers: {},
      addEventListener(event, handler) { this.handlers[event] = handler; },
      reset() { node('consent').checked = false; }, replaceChildren() {}, reportValidity() { return true; } });
    return nodes.get(id);
  }
  const functions = { httpsCallable(name) { return async payload => {
    calls.push({ name, payload });
    if (name === 'obterOfertaAssinatura') return { data: options.offer || offer };
    if (name === 'ativarTesteComCartao' && options.activation) return options.activation();
    if (name === 'reconciliarAssinaturaMercadoPago') return { data: options.reconciliation || { aguarde: true } };
    return { data: {} };
  }; } };
  const context = { URLSearchParams, location: { search: options.demo ? '?demo=1' : '' },
    document: { getElementById: node, querySelectorAll() { return []; } },
    firebase: { apps: [], initializeApp() { initialized++; }, app() { return { functions() { return functions; } }; },
      auth() { return { onAuthStateChanged(callback) { authCallback = callback; } }; },
      firestore() { return { collection(collection) { assert.equal(collection, 'usuarios'); return {
        doc(uid) { return { onSnapshot(callback) { const entry = { uid, callback, closed: false }; subscriptions.push(entry); return () => { entry.closed = true; }; } }; }
      }; } }; } },
    window: { FIREBASE_CONFIG: {}, confirm: () => true, MercadoPago: function () {
      return { cardForm(config) { forms.push(config); queueMicrotask(() => config.callbacks.onFormMounted(null)); return {
        getCardFormData() { return { token: 'fake-token', cardholderEmail: 'test@example.invalid', identificationNumber: 'not-forwarded' }; },
        unmount() { unmounted++; }
      }; } };
    } }
  };
  vm.runInNewContext(source, context);
  return { node, calls, forms, subscriptions, get unmounted() { return unmounted; }, get initialized() { return initialized; },
    auth(value) { authCallback(value); },
    snapshot(value) { subscriptions.at(-1).callback({ data: () => ({ assinatura: value }) }); },
    submit() { forms.at(-1).callbacks.onSubmit({ preventDefault() {} }); } };
}

test('demo does not initialize Firebase; signed out never loads offer', async () => {
  const demo = harness({ demo: true });
  assert.equal(demo.initialized, 0);
  const h = harness(); h.auth(null); await settle();
  assert.equal(h.node('login').hidden, false);
  assert.equal(h.calls.length, 0);
});

test('disabled offer never mounts card form', async () => {
  const h = harness({ offer: { enabled: false } });
  h.auth({ uid: 'a' }); h.snapshot(pending); await settle();
  assert.equal(h.forms.length, 0);
  assert.equal(h.node('checkout').hidden, true);
  assert.match(h.node('message').textContent, /indisponível/);
});

test('server reconciliation and all attempt states block new card activation', async () => {
  for (const extra of [{ checkoutTentativaId: 'attempt' }, { checkoutEstado: 'creating' }, { checkoutEstado: 'created' }, { checkoutEstado: 'confirmed' }, { reconciliacaoNecessaria: true }]) {
    const h = harness(); h.auth({ uid: 'a' }); h.snapshot({ ...pending, ...extra }); await settle();
    assert.equal(h.forms.length, 0);
    assert.equal(h.node('checkout').hidden, true);
    assert.equal(h.calls.length, 0);
  }
});
test('stuck attempt offers server reconciliation without resubmitting the card', async () => {
  const h = harness(); h.auth({ uid: 'a' }); h.snapshot({ ...pending, checkoutTentativaId: 'attempt', reconciliacaoNecessaria: true }); await settle();
  assert.equal(h.node('reconcile').hidden, false);
  await h.node('reconcile').handlers.click();
  assert.deepEqual(h.calls.map(c => c.name), ['reconciliarAssinaturaMercadoPago']);
  assert.match(h.node('message').textContent, /5 minutos/);
});

test('hosted form requires consent and sends only token, payer email and offer acceptance', async () => {
  const h = harness(); h.auth({ uid: 'a' }); h.snapshot(pending); await settle();
  assert.equal(h.forms[0].iframe, true);
  h.submit(); await settle();
  assert.equal(h.calls.filter(c => c.name === 'ativarTesteComCartao').length, 0);
  h.node('consent').checked = true; h.submit(); await settle();
  const call = h.calls.find(c => c.name === 'ativarTesteComCartao');
  assert.deepEqual(JSON.parse(JSON.stringify(call.payload)), { cardTokenId: 'fake-token', payerEmail: 'test@example.invalid', aceite: 'trial7-v1' });
  for (const field of ['cardNumber', 'expirationDate', 'securityCode']) assert.match(html, new RegExp('<div id="form-checkout__' + field + '"'));
  assert.doesNotMatch(source, /localStorage|sessionStorage|console\./);
});

test('uncertain activation cannot mount another form or submit again', async () => {
  const h = harness({ activation: () => Promise.reject(new Error('unknown')) });
  h.auth({ uid: 'a' }); h.snapshot(pending); await settle();
  h.node('consent').checked = true; h.submit(); await settle();
  assert.match(h.node('error').textContent, /bloqueado/);
  h.snapshot(pending); await settle();
  assert.equal(h.forms.length, 1);
  assert.equal(h.node('checkout').hidden, true);
  h.submit(); await settle();
  assert.equal(h.calls.filter(c => c.name === 'ativarTesteComCartao').length, 1);
});

test('account change tears down listener/form and ignores old activation result', async () => {
  let resolve;
  const h = harness({ activation: () => new Promise(done => { resolve = done; }) });
  h.auth({ uid: 'a' }); h.snapshot(pending); await settle();
  h.node('consent').checked = true; h.submit();
  h.auth({ uid: 'b', email: 'b@example.invalid' });
  resolve({ data: { testeTerminaEm: 123456789 } }); await settle();
  assert.equal(h.subscriptions[0].closed, true);
  assert.ok(h.unmounted > 0);
  assert.equal(h.node('account').textContent, 'b@example.invalid');
  assert.doesNotMatch(h.node('message').textContent, /recebida|Fim do teste/);
});

test('existing v2 subscription can cancel without loading offer or editing Firestore', async () => {
  const h = harness(); h.auth({ uid: 'a' }); h.snapshot({ versao: 2, plano: 'teste', mpPreapprovalId: 'sub', mpStatus: 'authorized', checkoutEstado: 'confirmed' });
  assert.equal(h.node('cancel').hidden, false);
  await h.node('cancel').handlers.click();
  assert.deepEqual(h.calls.map(c => c.name), ['cancelarAssinaturaMercadoPago']);
  assert.equal(Object.keys(h.calls[0].payload).length, 0);
  assert.doesNotMatch(source, /\.set\(|\.update\(/);
});
