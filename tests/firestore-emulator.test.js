const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { before, after, beforeEach, test } = require('node:test');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } = require('firebase/firestore');

// Fail closed before creating any Firebase context; never use production config.
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080',
  'Execute pelo emulador local com FIRESTORE_EMULATOR_HOST=127.0.0.1:8080.');

let environment;
before(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-gestor-pro-rules',
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules.txt'), 'utf8')
    }
  });
});
beforeEach(async () => { await environment.clearFirestore(); });
after(async () => { if (environment) await environment.cleanup(); });

function account(overrides = {}) {
  return {
    schemaVersion: 1,
    revisao: 1,
    diarias: [],
    contasFixas: [],
    eventos: [],
    clientes: [],
    perfil: { nome: 'Conta de teste' },
    assinatura: pendingSubscription(),
    ...overrides
  };
}

function pendingSubscription(overrides = {}) {
  return { versao: 2, oferta: 'trial7-v1', plano: 'aguardando_cartao', criadoEm: serverTimestamp(), ...overrides };
}

function userDocument(uid = 'owner', claims = {}, targetUid = uid) {
  const token = { email: `${uid}@example.test`, email_verified: false, ...claims };
  return doc(environment.authenticatedContext(uid, token).firestore(), 'usuarios', targetUid);
}

async function seed(data = {}, uid = 'owner') {
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'usuarios', uid), account({
      assinatura: { plano: 'teste', testeIniciadoEm: serverTimestamp() }, ...data
    }));
  });
}

function customization(overrides = {}) {
  return { schemaVersion: 1, preset: 'moderno', corPrincipal: '#22D3EE', intensidade: 70, ...overrides };
}

test('cadastro pendente sem recursos e com recursos false sao aceitos', async () => {
  await assertSucceeds(setDoc(userDocument('legacy'), account()));
  await assertSucceeds(setDoc(userDocument('current'), account({
    recursos: { personalizacaoPro: false }, personalizacao: customization()
  })));
  const legacy = await assertSucceeds(getDoc(userDocument('legacy')));
  assert.equal(Object.hasOwn(legacy.data(), 'recursos'), false);
  const current = await assertSucceeds(getDoc(userDocument('current')));
  assert.equal(current.data().recursos.personalizacaoPro, false);
});

test('cadastro nao concede PRO, plano mensal ou data de trial escolhida pelo cliente', async () => {
  await assertFails(setDoc(userDocument(), account({ recursos: { personalizacaoPro: true } })));
  await assertFails(setDoc(userDocument(), account({ assinatura: { plano: 'mensal', testeIniciadoEm: serverTimestamp() } })));
  await assertFails(setDoc(userDocument(), account({ assinatura: { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(0) } })));
  await assertFails(setDoc(userDocument(), account({ assinatura: { plano: 'teste', testeIniciadoEm: serverTimestamp() } })));
  for (const assinatura of [
    pendingSubscription({ versao: 1 }), pendingSubscription({ oferta: 'outra-oferta' }),
    pendingSubscription({ criadoEm: Timestamp.fromMillis(0) }), pendingSubscription({ plano: 'teste' }),
    pendingSubscription({ testeIniciadoEm: serverTimestamp() }),
    pendingSubscription({ acessoAte: Timestamp.fromMillis(Date.now() + 86400000) })
  ]) await assertFails(setDoc(userDocument(), account({ assinatura })));
});

test('cadastro rejeita formatos invalidos de recursos e dados basicos', async () => {
  const invalid = [
    { recursos: null }, { recursos: false }, { recursos: 'false' }, { recursos: {} },
    { recursos: { personalizacaoPro: 'false' } },
    { recursos: { personalizacaoPro: false, administrador: true } },
    { diarias: {} }, { contasFixas: null }, { eventos: 'eventos' },
    { clientes: {} }, { perfil: [] }, { schemaVersion: '1' },
    { revisao: 0 }, { revisao: 1.5 }
  ];
  for (const data of invalid) await assertFails(setDoc(userDocument(), account(data)));
});

test('caixa opcional aceita criacao e atualizacao do dono com revisao seguinte', async () => {
  const ajustes = [{ id: 'ajuste-1', data: '2026-09-08', tipo: 'entrada', valor: 50, descricao: 'Acerto' }];
  await assertSucceeds(setDoc(userDocument('new-with-cash'), account({ caixa: { saldoInicial: 125.50, ajustes } })));

  await seed({ caixa: { ajustes: [] } }, 'owner-with-cash');
  const reference = userDocument('owner-with-cash');
  await assertSucceeds(updateDoc(reference, { revisao: 2, caixa: { ajustes } }));
  assert.deepEqual((await getDoc(reference)).data().caixa.ajustes, ajustes);
});

test('caixa rejeita tipo invalido, campo extra e mais de quinhentos ajustes', async () => {
  const invalid = [
    { caixa: null },
    { caixa: [] },
    { caixa: { ajustes: {} } },
    { caixa: { saldoInicial: '100', ajustes: [] } },
    { caixa: { saldoInicial: 1000000000001, ajustes: [] } },
    { caixa: { saldoInicial: -1000000000001, ajustes: [] } },
    { caixa: { ajustes: [], saldoOculto: 1000 } },
    { caixa: { ajustes: Array.from({ length: 501 }, (_, index) => ({ id: `ajuste-${index}` })) } }
  ];
  for (let index = 0; index < invalid.length; index += 1) {
    await assertFails(setDoc(userDocument(`invalid-cash-${index}`), account(invalid[index])));
  }
});

test('caixa respeita isolamento, acesso ativo e revisao exatamente seguinte', async () => {
  await seed({ caixa: { ajustes: [] } });
  const own = userDocument();
  const other = userDocument('other', {}, 'owner');
  const caixa = { ajustes: [{ id: 'entrada', data: '2026-09-08', tipo: 'entrada', valor: 10 }] };
  await assertFails(updateDoc(other, { revisao: 2, caixa }));
  await assertFails(updateDoc(own, { revisao: 3, caixa }));
  await assertSucceeds(updateDoc(own, { revisao: 2, caixa }));

  await seed({
    assinatura: { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(0) },
    caixa: { ajustes: [] }
  }, 'expired-cash');
  await assertFails(updateDoc(userDocument('expired-cash'), { revisao: 2, caixa }));
});

test('dono le e grava seu documento com revisao seguinte, mas nao o apaga', async () => {
  await seed();
  const reference = userDocument();
  await assertSucceeds(getDoc(reference));
  await assertSucceeds(updateDoc(reference, { revisao: 2, perfil: { nome: 'Nome atualizado' } }));
  assert.equal((await getDoc(reference)).data().perfil.nome, 'Nome atualizado');
  await assertFails(deleteDoc(reference));
});

test('anonimo, outra conta e email administrativo nao acessam documento alheio', async () => {
  await seed();
  const references = [
    doc(environment.unauthenticatedContext().firestore(), 'usuarios', 'owner'),
    userDocument('other', {}, 'owner'),
    userDocument('admin-one', { email: 'alanolighttec@gmail.com' }, 'owner'),
    userDocument('admin-two', { email: 'zangado@gmail.com' }, 'owner')
  ];
  for (const reference of references) {
    await assertFails(getDoc(reference));
    await assertFails(updateDoc(reference, { revisao: 2, perfil: { nome: 'Intruso' } }));
    await assertFails(deleteDoc(reference));
  }
  await assertFails(setDoc(userDocument('other', {}, 'missing-owner'), account()));
  await assertFails(setDoc(doc(environment.unauthenticatedContext().firestore(), 'usuarios', 'new'), account()));
});

test('legado preserva ausencia de recursos e pode materializar somente false', async () => {
  await seed();
  const reference = userDocument();
  await assertSucceeds(updateDoc(reference, { revisao: 2, perfil: { nome: 'Legado' } }));
  assert.equal(Object.hasOwn((await getDoc(reference)).data(), 'recursos'), false);
  await assertFails(updateDoc(reference, { revisao: 3, recursos: { personalizacaoPro: true } }));
  await assertSucceeds(updateDoc(reference, { revisao: 3, recursos: { personalizacaoPro: false } }));
});

test('legado sem assinatura migra para aguardando cartao sem receber trial', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    const data = account();
    delete data.assinatura;
    await setDoc(doc(context.firestore(), 'usuarios', 'owner'), data);
  });
  await assertFails(updateDoc(userDocument(), {
    revisao: 2, recursos: { personalizacaoPro: false },
    assinatura: { plano: 'teste', testeIniciadoEm: serverTimestamp() }
  }));
  await assertSucceeds(updateDoc(userDocument(), {
    revisao: 2, recursos: { personalizacaoPro: false }, assinatura: pendingSubscription()
  }));
  await assertSucceeds(getDoc(userDocument()));
  await assertFails(updateDoc(userDocument(), { revisao: 3, clientes: [{ nome: 'Bloqueado' }] }));
});

test('cliente nao altera plano, reinicia trial ou ativa PRO', async () => {
  await seed({ recursos: { personalizacaoPro: false } });
  const reference = userDocument();
  await assertFails(updateDoc(reference, { revisao: 2, 'assinatura.plano': 'mensal' }));
  await assertFails(updateDoc(reference, { revisao: 2, 'assinatura.testeIniciadoEm': Timestamp.fromMillis(0) }));
  await assertFails(updateDoc(reference, { revisao: 2, 'recursos.personalizacaoPro': true }));
  await assertSucceeds(updateDoc(reference, { revisao: 2, clientes: [{ nome: 'Cliente' }] }));
});

test('revisao deve avancar exatamente uma vez', async () => {
  await seed();
  await assertFails(updateDoc(userDocument(), { revisao: 1 }));
  await assertFails(updateDoc(userDocument(), { revisao: 3 }));
  await assertSucceeds(updateDoc(userDocument(), { revisao: 2 }));
});

test('trial expirado permite leitura e recusa gravacao', async () => {
  await seed({ assinatura: { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(Date.now() - 48 * 60 * 60 * 1000) } });
  await assertSucceeds(getDoc(userDocument()));
  await assertFails(updateDoc(userDocument(), { revisao: 2, clientes: [{ nome: 'Cliente' }] }));
});

test('mensal concedido pelo servidor permite escrita apos trial antigo sem liberar campos protegidos', async () => {
  await seed({
    assinatura: { plano: 'mensal', testeIniciadoEm: Timestamp.fromMillis(Date.now() - 48 * 60 * 60 * 1000) },
    recursos: { personalizacaoPro: false }
  });
  const reference = userDocument();
  await assertSucceeds(updateDoc(reference, { revisao: 2, clientes: [{ nome: 'Cliente mensal' }] }));
  assert.equal((await getDoc(reference)).data().clientes[0].nome, 'Cliente mensal');
  await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.plano': 'teste' }));
  await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.testeIniciadoEm': serverTimestamp() }));
  await assertFails(updateDoc(reference, { revisao: 3, 'recursos.personalizacaoPro': true }));
});

test('sem PRO nao pode adicionar nem alterar personalizacao', async () => {
  await seed();
  await assertFails(updateDoc(userDocument(), { revisao: 2, personalizacao: customization() }));
  await seed({ recursos: { personalizacaoPro: false }, personalizacao: customization() }, 'current');
  await assertFails(updateDoc(userDocument('current'), { revisao: 2, personalizacao: customization({ preset: 'neon' }) }));
  await assertSucceeds(updateDoc(userDocument('current'), { revisao: 2, perfil: { nome: 'Permitido' } }));
});

test('PRO concedido pelo servidor permite personalizacao valida sem mudar entitlement', async () => {
  await seed({ recursos: { personalizacaoPro: true } });
  const reference = userDocument();
  for (const [index, preset] of ['clean', 'moderno', 'neon'].entries()) {
    await assertSucceeds(updateDoc(reference, { revisao: index + 2, personalizacao: customization({ preset }) }));
  }
  assert.equal((await getDoc(reference)).data().recursos.personalizacaoPro, true);
  await assertFails(updateDoc(reference, { revisao: 5, 'recursos.personalizacaoPro': false }));
});

test('PRO rejeita personalizacao com formato ou valores invalidos', async () => {
  await seed({ recursos: { personalizacaoPro: true } });
  const invalid = [
    { schemaVersion: 2 }, { preset: 'desconhecido' }, { corPrincipal: '#abcdef' },
    { corPrincipal: 'red' }, { intensidade: 24 }, { intensidade: 101 },
    { intensidade: 70.5 }, { intensidade: '70' }, { extra: true }
  ];
  for (const data of invalid) {
    await assertFails(updateDoc(userDocument(), { revisao: 2, personalizacao: customization(data) }));
  }
  await assertSucceeds(updateDoc(userDocument(), { revisao: 2, personalizacao: customization({ intensidade: 25 }) }));
  await assertSucceeds(updateDoc(userDocument(), { revisao: 3, personalizacao: customization({ intensidade: 100 }) }));
});

test('emails antigos nao dispensam trial expirado, mesmo verificados', async () => {
  await seed({ assinatura: { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(0) } });
  for (const email of ['alanolighttec@gmail.com', 'zangado@gmail.com']) {
    for (const email_verified of [false, true]) {
      const reference = userDocument('owner', { email, email_verified });
      await assertSucceeds(getDoc(reference));
      await assertFails(updateDoc(reference, { revisao: 2, perfil: { nome: 'Sem permissao' } }));
    }
  }
});

test('claim true dispensa trial proprio sem conceder plano, PRO ou revisao livre', async () => {
  await seed({
    assinatura: { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(0) },
    recursos: { personalizacaoPro: false }
  });
  const reference = userDocument('owner', { gestorTrialExempt: true });
  await assertSucceeds(updateDoc(reference, { revisao: 2, clientes: [{ nome: 'Conta autorizada' }] }));
  const data = (await assertSucceeds(getDoc(reference))).data();
  assert.equal(data.clientes[0].nome, 'Conta autorizada');
  assert.equal(data.assinatura.plano, 'teste');
  assert.equal(data.recursos.personalizacaoPro, false);
  await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.plano': 'mensal' }));
  await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.testeIniciadoEm': serverTimestamp() }));
  await assertFails(updateDoc(reference, { revisao: 3, 'recursos.personalizacaoPro': true }));
  await assertFails(updateDoc(reference, { revisao: 3, personalizacao: customization() }));
  await assertFails(updateDoc(reference, { revisao: 4, perfil: { nome: 'Revisao invalida' } }));
  await assertFails(deleteDoc(reference));
});

test('claim true nao concede acesso a outro UID nem cadastro privilegiado', async () => {
  await seed({ assinatura: { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(0) } });
  const other = userDocument('other', { gestorTrialExempt: true }, 'owner');
  await assertFails(getDoc(other));
  await assertFails(updateDoc(other, { revisao: 2, perfil: { nome: 'Intruso com claim' } }));
  await assertFails(deleteDoc(other));
  await assertFails(setDoc(userDocument('other', { gestorTrialExempt: true }, 'new-owner'), account()));
  const ownNew = userDocument('new-account', { gestorTrialExempt: true });
  await assertFails(setDoc(ownNew, account({ recursos: { personalizacaoPro: true } })));
  await assertFails(setDoc(ownNew, account({ assinatura: { plano: 'mensal', testeIniciadoEm: serverTimestamp() } })));
  await assertSucceeds(setDoc(ownNew, account()));
});

test('claim ausente, false, textual ou numerica nao dispensa trial expirado', async () => {
  await seed({ assinatura: { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(0) } });
  for (const claims of [{}, { gestorTrialExempt: false }, { gestorTrialExempt: 'true' }, { gestorTrialExempt: 1 }, { admin: true }]) {
    await assertFails(updateDoc(userDocument('owner', claims), { revisao: 2, perfil: { nome: 'Sem dispensa' } }));
  }
});

test('gestorTrialExempt em perfil ou raiz nao funciona como custom claim', async () => {
  const expired = { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(0) };
  await seed({ assinatura: expired });
  await assertFails(updateDoc(userDocument(), { revisao: 2, gestorTrialExempt: true }));
  await assertFails(updateDoc(userDocument(), { revisao: 2, 'perfil.gestorTrialExempt': true }));
  for (const [index, fields] of [
    { gestorTrialExempt: true },
    { perfil: { nome: 'Claim falsa', gestorTrialExempt: true } }
  ].entries()) {
    const uid = `document-claim-${index}`;
    await assertFails(setDoc(userDocument(uid), account(fields)));
    // Mesmo um documento antigo com esses campos nao equivale a um token assinado.
    await seed({ ...fields, assinatura: expired }, uid);
    await assertFails(updateDoc(userDocument(uid), { revisao: 2, clientes: [{ nome: 'Ainda bloqueado' }] }));
  }
});

test('aguardando cartao permite leitura e nega escrita e ativacao pelo navegador', async () => {
  const reference = userDocument();
  await assertSucceeds(setDoc(reference, account()));
  const data = (await assertSucceeds(getDoc(reference))).data();
  assert.equal(data.assinatura.plano, 'aguardando_cartao');
  assert.equal(data.assinatura.versao, 2);
  await assertFails(updateDoc(reference, { revisao: 2, clientes: [{ nome: 'Sem cartao' }] }));
  for (const fields of [
    { 'assinatura.plano': 'teste' },
    { 'assinatura.testeIniciadoEm': serverTimestamp() },
    { 'assinatura.testeTerminaEm': Timestamp.fromMillis(Date.now() + 7 * 86400000) },
    { 'assinatura.acessoAte': Timestamp.fromMillis(Date.now() + 30 * 86400000) },
    { assinatura: { plano: 'teste', testeIniciadoEm: serverTimestamp() } },
    { assinatura: { plano: 'mensal' } }
  ]) await assertFails(updateDoc(reference, { revisao: 2, ...fields }));
});

test('trial v2 exige periodo valido de ate sete dias concedido pelo servidor', async () => {
  const now = Date.now();
  const hour = 3600000;
  const start = now - hour;
  const cases = [
    { name: 'sete-dias', start, end: start + 7 * 24 * hour, allowed: true },
    { name: 'periodo-menor', start, end: now + hour, allowed: true },
    { name: 'acima-sete-dias', start, end: start + 7 * 24 * hour + 1, allowed: false },
    { name: 'expirado', start: now - 7 * 24 * hour - hour, end: now - hour, allowed: false },
    { name: 'futuro', start: now + hour, end: now + 7 * 24 * hour, allowed: false },
    { name: 'invertido', start, end: start - hour, allowed: false }
  ];
  for (const item of cases) {
    await seed({ assinatura: pendingSubscription({
      plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(item.start),
      testeTerminaEm: Timestamp.fromMillis(item.end)
    }) }, item.name);
    const reference = userDocument(item.name);
    await assertSucceeds(getDoc(reference));
    const write = updateDoc(reference, { revisao: 2, clientes: [{ nome: item.name }] });
    await (item.allowed ? assertSucceeds(write) : assertFails(write));
    if (item.allowed) {
      await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.versao': 1 }));
      await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.testeTerminaEm': Timestamp.fromMillis(item.end + hour) }));
      await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.plano': 'mensal' }));
    }
  }
  for (const [index, dates] of [
    {}, { testeIniciadoEm: Timestamp.fromMillis(start) },
    { testeIniciadoEm: 'ontem', testeTerminaEm: Timestamp.fromMillis(now + hour) },
    { testeIniciadoEm: Timestamp.fromMillis(start), testeTerminaEm: 'amanha' }
  ].entries()) {
    const uid = `malformed-trial-${index}`;
    await seed({ assinatura: pendingSubscription({ plano: 'teste', ...dates }) }, uid);
    await assertFails(updateDoc(userDocument(uid), { revisao: 2 }));
  }
});

test('mensal v2 exige acessoAte futuro e preserva periodo pago apos cancelamento no servidor', async () => {
  const now = Date.now();
  const cases = [
    { name: 'pago', fields: { acessoAte: Timestamp.fromMillis(now + 86400000) }, allowed: true },
    { name: 'cancelado-pago', fields: { acessoAte: Timestamp.fromMillis(now + 86400000), mpStatus: 'cancelled' }, allowed: true },
    { name: 'vencido', fields: { acessoAte: Timestamp.fromMillis(now - 3600000) }, allowed: false },
    { name: 'sem-prazo', fields: {}, allowed: false },
    { name: 'prazo-texto', fields: { acessoAte: '2099-01-01' }, allowed: false }
  ];
  for (const item of cases) {
    await seed({ assinatura: pendingSubscription({ plano: 'mensal', ...item.fields }) }, item.name);
    const reference = userDocument(item.name);
    await assertSucceeds(getDoc(reference));
    const write = updateDoc(reference, { revisao: 2, perfil: { nome: item.name } });
    await (item.allowed ? assertSucceeds(write) : assertFails(write));
    await assertFails(updateDoc(reference, {
      revisao: item.allowed ? 3 : 2, 'assinatura.acessoAte': Timestamp.fromMillis(now + 60 * 86400000)
    }));
  }
});

test('claim propria dispensa cartao sem permitir alterar assinatura v2', async () => {
  await seed({ assinatura: pendingSubscription() });
  const reference = userDocument('owner', { gestorTrialExempt: true });
  await assertSucceeds(updateDoc(reference, { revisao: 2, perfil: { nome: 'Isento' } }));
  await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.plano': 'mensal' }));
  await assertFails(updateDoc(reference, { revisao: 3, 'assinatura.testeIniciadoEm': serverTimestamp() }));
});

test('colecoes financeiras internas nao permitem acesso direto pelo navegador', async () => {
  for (const collection of ['assinaturas', 'pagamentos', 'billingEvents', 'billingPayments', 'billingInvoices']) {
    const reference = doc(environment.authenticatedContext('owner', { gestorTrialExempt: true }).firestore(), collection, 'owner');
    await assertFails(getDoc(reference));
    await assertFails(setDoc(reference, { uid: 'owner', status: 'approved' }));
    await assertFails(deleteDoc(reference));
  }
});

function appPayload() {
  return {
    schemaVersion: 1, diarias: [], contasFixas: [], eventos: [], clientes: [],
    perfil: {
      nome: 'Teste', funcao: 'Operador', email: 'teste@example.test', telefone: '',
      endereco: '', cnpj: '00.000.000/0001-00', pix: '', banco: '', agencia: '', conta: '',
      notificarEmail: true, notificarPush: true, notificarSms: false, doisFatores: false,
      tema: 'escuro', idioma: 'Portugues (Brasil)', regiao: 'Brasil'
    },
    onboarding: { concluido: false, etapaAtual: 'boasVindas', relatoriosVisto: false, pausado: false },
    recursos: { personalizacaoPro: false }, atualizadoEm: serverTimestamp()
  };
}

test('cadastro da landing, ativacao pelo servidor e dois salvamentos com merge', async () => {
  const ref = userDocument();
  await assertSucceeds(setDoc(ref, account({ ...appPayload(), personalizacao: customization() })));
  await assertFails(updateDoc(ref, { revisao: 2, clientes: ['pendente'] }));
  const assinatura = { versao: 2, oferta: 'trial7-v1', plano: 'teste',
    testeIniciadoEm: Timestamp.fromMillis(Date.now() - 60000),
    testeTerminaEm: Timestamp.fromMillis(Date.now() + 3600000) };
  await environment.withSecurityRulesDisabled(ctx =>
    updateDoc(doc(ctx.firestore(), 'usuarios', 'owner'), { assinatura }));
  const payload = { ...appPayload(), caixa: { saldoInicial: 55.75, ajustes: [] },
    diarias: [{ id: 'd1', cliente: 'Teste', valor: 650, recebido: 300 }], revisao: 2 };
  await assertSucceeds(setDoc(ref, payload, { merge: true }));
  await assertFails(setDoc(ref, payload, { merge: true }));
  await assertSucceeds(setDoc(ref, { ...payload, revisao: 3, atualizadoEm: serverTimestamp() }, { merge: true }));
  const saved = (await getDoc(userDocument())).data();
  assert.deepEqual(saved.diarias, payload.diarias);
  assert.deepEqual(saved.assinatura, assinatura);
  assert.equal(saved.revisao, 3);
});

test('primeira revisao do legado e merge preservam campos anteriores', async () => {
  const old = { nome: 'Teste', email: 'teste@example.test', criadoEm: '2026-01-01', lancamentos: [{ valor: 20 }],
    assinatura: { status: 'ativa', expiraEm: Timestamp.fromMillis(Date.now() + 3600000) } };
  await environment.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'usuarios', 'owner'), old));
  const ref = userDocument();
  await assertSucceeds(setDoc(ref, { ...appPayload(), revisao: 1 }, { merge: true }));
  await assertSucceeds(setDoc(ref, { ...appPayload(), revisao: 2 }, { merge: true }));
  assert.deepEqual((await getDoc(ref)).data().lancamentos, old.lancamentos);
  await assertFails(updateDoc(ref, { revisao: 3, criadoEm: 'outra data' }));
});

test('campos extras e tipos invalidos sao bloqueados inclusive para conta ativa', async () => {
  await seed();
  const invalid = [{ admin: true }, { uid: 'owner' }, { perfil: { admin: true } },
    { perfil: { nome: 'x'.repeat(121) } }, { perfil: { notificarSms: 'false' } },
    { perfil: { diasTrabalho: [7] } }, { perfil: { valorDiariaCentavos: 1.5 } },
    { atualizadoEm: 'amanha' }, { onboarding: { ...appPayload().onboarding, etapaAtual: 'fake' } },
    { recursos: { schemaVersion: 2, personalizacaoPro: false } }, { diarias: Array(5001).fill(0) }];
  for (const [i, fields] of invalid.entries()) {
    await assertFails(setDoc(userDocument('new-'+i), account(fields)));
    await assertFails(updateDoc(userDocument(), { revisao: 2, ...fields }));
  }
  await assertFails(setDoc(userDocument('jump'), account({ revisao: 2 })));
  await assertFails(setDoc(userDocument('custom'), account({ personalizacao: customization({ preset: 'neon' }) })));
});

test('caixa em centavos, tema padrao e recursos versionados nao concedem PRO', async () => {
  await seed({ schemaVersion: 2, recursos: { schemaVersion: 1, personalizacaoPro: false } });
  const ref = userDocument();
  const caixa = { saldoInicialCentavos: 12500, atualizadoEm: '2026-12-11' };
  await assertSucceeds(updateDoc(ref, { revisao: 2, caixa, personalizacao: customization({ preset: 'clean', corPrincipal: '#14B8A6' }) }));
  await assertFails(updateDoc(ref, { revisao: 3, caixa: { ...caixa, saldoInicialCentavos: 0.5 } }));
  await assertFails(updateDoc(ref, { revisao: 3, 'recursos.personalizacaoPro': true }));
  await assertFails(updateDoc(ref, { revisao: 3, personalizacao: customization() }));
});

test('plano mensal pendente, vencido ou com prazo invalido nao concede acesso', async () => {
  const ref = userDocument();
  await assertSucceeds(setDoc(ref, account({ assinatura: pendingSubscription({ plano: 'mensal', status: 'aguardando_cartao' }) })));
  await assertFails(updateDoc(ref, { revisao: 2 }));
  for (const assinatura of [
    { plano: 'mensal', status: 'ativa', expiraEm: Timestamp.fromMillis(0) },
    { plano: 'mensal', status: 'ativa', expiraEm: '2099-01-01' },
    { plano: 'mensal', versao: 3 },
    { plano: 'teste', testeIniciadoEm: Timestamp.fromMillis(Date.now() + 3600000) }
  ]) {
    await seed({ assinatura });
    await assertFails(updateDoc(ref, { revisao: 2 }));
  }
});

test('ensaio isolado separa mais de um lote e conserva a fonte', async()=>{
  await seed({diarias:Array.from({length:125},(_,i)=>({id:'d'+i,valor:i+0.25})),caixa:{saldoInicial:20,ajustes:[]}});
  await environment.withSecurityRulesDisabled(ctx=>require('../tools/ensaio').ensaio(ctx.firestore(),'owner'));
  await assertFails(getDoc(doc(environment.authenticatedContext('owner').firestore(),'ensaio','owner')));
});

test('fila no emulador sincroniza após reconexão e preserva a edição de outro aparelho', async () => {
  const {criarFilaGestor}=require('../gestor-sync');
  const {runTransaction}=require('firebase/firestore');
  const ref=userDocument('owner',{gestorTrialExempt:true});
  await assertSucceeds(setDoc(ref, account({...appPayload()})));
  let online=false;
  const cache=new Map();
  const storage={get length(){return cache.size;},key:i=>[...cache.keys()][i],getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
  const fila=criarFilaGestor({uid:'owner',origem:'qa',storage,online:()=>online,avisar:()=>{},
    gravar:(dados,base)=>runTransaction(ref.firestore,async tx=>{
      const atual=await tx.get(ref);
      if(atual.data().revisao!==base)throw Object.assign(new Error('Conflito'),{code:'gestor/conflito'});
      tx.set(ref,{...dados,revisao:base+1,atualizadoEm:serverTimestamp()},{merge:true});
    })
  });
  assert.equal(await fila.enviar({diarias:[{id:'turno',valor:650,valorRecebido:300,status:'parcial'}]},1),false);
  online=true;
  assert.equal(await fila.tentar(),true);
  assert.equal((await getDoc(ref)).data().diarias[0].valorRecebido,300);
  await assertSucceeds(updateDoc(ref,{revisao:3,atualizadoEm:serverTimestamp()}));
  assert.equal(await fila.enviar({diarias:[]},2),false);
  assert.equal(fila.pendencias().length,1);
  assert.equal((await getDoc(ref)).data().diarias.length,1);
});
