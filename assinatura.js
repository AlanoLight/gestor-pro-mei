(function () {
  'use strict';
  const el = id => document.getElementById(id);
  const offerVersion = 'trial7-v1';
  let generation = 0, unsubscribe = null, cardForm = null, user = null;
  let subscription = null, offer = null, busy = false, uncertain = false, mounted = false;
  let reconciliationFeedback = '';
  let retries = 0, functions = null, loadingOffer = false;
  const message = text => { el('message').textContent = text; };
  function error(text) { el('error').textContent = text; el('error').hidden = !text; }
  function date(value) {
    const ms = typeof value?.toMillis === 'function' ? value.toMillis() : value;
    return typeof ms === 'number' && Number.isFinite(ms) ? new Date(ms).toLocaleString('pt-BR') : '';
  }
  function unmount() {
    const previous = cardForm;
    cardForm = null;
    mounted = false;
    try { previous?.unmount(); } catch (_) { /* SDK teardown must not retain a previous account's form. */ }
    el('form-checkout').reset();
    ['cardNumber', 'expirationDate', 'securityCode'].forEach(name => el('form-checkout__' + name).replaceChildren());
    document.querySelectorAll('input[name="MPHiddenInputToken"]').forEach(input => input.remove());
    el('activate').disabled = true;
  }
  function eligible() {
    return subscription?.versao === 2 && subscription.plano === 'aguardando_cartao' && !subscription.checkoutTentativaId && !subscription.checkoutEstado && !subscription.reconciliacaoNecessaria && !subscription.mpPreapprovalId;
  }
  function render() {
    const state = subscription;
    el('subscription').hidden = !state;
    const labels = { aguardando_cartao: 'Aguardando autorização do cartão', teste: 'Período de teste', mensal: 'Plano mensal' };
    el('subscription-state').textContent = state ? (labels[state.plano] || 'Consulte o suporte sobre sua assinatura.') + (state.mpStatus === 'cancelled' ? ' · Próximas cobranças canceladas' : '') : '';
    const trial = date(state?.testeTerminaEm), access = date(state?.acessoAte);
    el('subscription-dates').textContent = [trial && 'Fim do teste: ' + trial + '.', access && 'Acesso disponível até: ' + access + '.'].filter(Boolean).join(' ');
    el('cancel').hidden = !(state?.versao === 2 && state.mpPreapprovalId && state.mpStatus !== 'cancelled');
    el('cancel').disabled = busy;
    const canReconcile = state?.versao === 2 && state.plano === 'aguardando_cartao' && !state.mpPreapprovalId && !!(state.checkoutTentativaId || state.reconciliacaoNecessaria);
    el('reconcile').hidden = !canReconcile;
    el('reconcile').disabled = busy;
    const showForm = eligible() && offer && !uncertain;
    el('checkout').hidden = !showForm;
    if (!showForm && cardForm) unmount();
    if (showForm && !cardForm) mount(generation);
    el('activate').disabled = !mounted || busy || uncertain || !el('consent').checked;
    if (reconciliationFeedback) message(reconciliationFeedback);
    else if (state?.reconciliacaoNecessaria) message('A autorização precisa ser conferida pelo suporte. Não envie o cartão novamente. Use Verificar tentativa abaixo.');
    else if ((state?.checkoutTentativaId || state?.checkoutEstado) && state.plano === 'aguardando_cartao') message('A autorização está em processamento. Aguarde a confirmação; não envie o cartão novamente. Em caso de demora, fale com o suporte.');
  }
  function mount(current) {
    if (typeof window.MercadoPago !== 'function') { unavailable(); return; }
    try {
      const provider = new window.MercadoPago(offer.publicKey, { locale: 'pt-BR' });
      const fields = {};
      ['cardNumber', 'expirationDate', 'securityCode', 'cardholderName', 'issuer', 'installments', 'identificationType', 'identificationNumber', 'cardholderEmail'].forEach(name => { fields[name] = { id: 'form-checkout__' + name }; });
      fields.cardNumber.placeholder = 'Número do cartão';
      fields.expirationDate.placeholder = 'MM/AA';
      fields.securityCode.placeholder = 'Código de segurança';
      cardForm = provider.cardForm({
        amount: '59.90', iframe: true, form: { id: 'form-checkout', ...fields },
        callbacks: {
          onFormMounted: failure => {
            if (current !== generation) return;
            if (failure) { unavailable(); return; }
            mounted = true;
            el('activate').disabled = busy || !el('consent').checked;
          },
          onSubmit: event => { event.preventDefault(); activate(current); },
          onError: () => { if (current === generation && !busy) error('Não foi possível validar o cartão. Confira os campos e tente novamente.'); },
          onFetching: () => {
            if (current === generation) el('card-status').textContent = 'Validando dados com o Mercado Pago...';
            return () => { if (current === generation) el('card-status').textContent = ''; };
          }
        }
      });
    } catch (_) { unavailable(); }
  }
  function unavailable() {
    offer = null;
    unmount();
    el('checkout').hidden = true;
    message('A ativação com cartão está indisponível no momento. Tente carregar novamente ou entre em contato com o suporte.');
    el('retry').hidden = retries >= 3 || uncertain;
  }
  async function loadOffer(current) {
    if (loadingOffer || !user || uncertain) return;
    loadingOffer = true;
    el('retry').hidden = true;
    try {
      const result = await functions.httpsCallable('obterOfertaAssinatura')({});
      if (current !== generation) return;
      const value = result.data;
      if (!value?.enabled || typeof value.publicKey !== 'string' || !value.publicKey.trim() || value.price !== 59.90 || value.trialDays !== 7 || value.offerVersion !== offerVersion) { unavailable(); return; }
      offer = value;
      message(value.liveMode === false ? 'Ambiente de teste do Mercado Pago: utilize somente contas e cartões oficiais de teste. Não informe um cartão real.' : 'Confira as condições antes de autorizar o cartão.');
      render();
    } catch (_) { if (current === generation) unavailable(); }
    finally { if (current === generation) loadingOffer = false; }
  }
  async function activate(current) {
    if (current !== generation || !user || busy || uncertain || !eligible() || !offer || !cardForm || !el('consent').checked || !el('form-checkout').reportValidity()) return;
    const { token, cardholderEmail } = cardForm.getCardFormData();
    if (!token || !cardholderEmail) { error('Confira os dados do cartão e o e-mail do pagador.'); return; }
    busy = true;
    el('activate').disabled = true;
    error('');
    message('Solicitando autorização. Aguarde a confirmação.');
    try {
      const result = await functions.httpsCallable('ativarTesteComCartao')({ cardTokenId: token, payerEmail: cardholderEmail, aceite: offerVersion });
      if (current !== generation) return;
      uncertain = true;
      const end = date(result.data?.testeTerminaEm);
      message('Solicitação recebida. ' + (end ? 'Fim do teste confirmado: ' + end + '. ' : 'Aguarde a atualização da situação da assinatura. ') + 'Você pode acompanhar o acesso no sistema.');
      unmount();
    } catch (_) {
      if (current !== generation) return;
      uncertain = true;
      error('Não foi possível confirmar o resultado da autorização. Para evitar uma segunda solicitação, o envio foi bloqueado. Aguarde a atualização da assinatura ou fale com o suporte antes de tentar novamente.');
      unmount();
    } finally { if (current === generation) { busy = false; render(); } }
  }
  el('form-checkout').addEventListener('submit', event => event.preventDefault());
  el('consent').addEventListener('change', () => { el('activate').disabled = !mounted || busy || uncertain || !el('consent').checked; });
  el('retry').addEventListener('click', () => { if (retries++ < 3) loadOffer(generation); });
  el('reconcile').addEventListener('click', async () => {
    if (!user || busy || el('reconcile').hidden) return;
    const current = generation; busy = true; error(''); render();
    message('Consultando o Mercado Pago sem reenviar o cartão...');
    try {
      const result = await functions.httpsCallable('reconciliarAssinaturaMercadoPago')({});
      if (current !== generation) return;
      uncertain = false;
      if (result.data?.liberada) reconciliationFeedback = 'Nenhuma assinatura foi criada. Você já pode conferir os dados e tentar novamente.';
      else if (result.data?.aguarde) reconciliationFeedback = 'Nenhuma assinatura foi encontrada. Por segurança, aguarde 5 minutos e clique em Verificar tentativa novamente.';
      else reconciliationFeedback = 'A situação encontrada foi sincronizada.';
    } catch (_) { if (current === generation) error('Não foi possível concluir a verificação. Nenhum novo pedido foi enviado. Tente novamente mais tarde ou fale com o suporte.'); }
    finally { if (current === generation) { busy = false; render(); } }
  });
  el('cancel').addEventListener('click', async () => {
    if (!user || busy || subscription?.versao !== 2 || !subscription.mpPreapprovalId || subscription.mpStatus === 'cancelled') return;
    if (!window.confirm('Cancelar as próximas cobranças? Seu acesso permanece até o fim do período de teste ou do período já pago, conforme a data confirmada na assinatura.')) return;
    const current = generation;
    busy = true;
    render();
    error('');
    try {
      await functions.httpsCallable('cancelarAssinaturaMercadoPago')({});
      if (current === generation) message('Cancelamento solicitado. Acompanhe a confirmação na situação da assinatura.');
    } catch (_) { if (current === generation) error('Não foi possível confirmar o cancelamento. Verifique a situação da assinatura e tente novamente ou fale com o suporte.'); }
    finally { if (current === generation) { busy = false; render(); } }
  });
  if (new URLSearchParams(location.search).get('demo') === '1') { el('account').textContent = 'Demonstração'; message('A demonstração não permite ativar assinaturas nem registrar cartões.'); return; }
  try {
    if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
    functions = firebase.app().functions('southamerica-east1');
    firebase.auth().onAuthStateChanged(nextUser => {
      const current = ++generation;
      unsubscribe?.(); unsubscribe = null;
      unmount(); user = nextUser; subscription = null; offer = null;
      busy = false; uncertain = false; loadingOffer = false; retries = 0; reconciliationFeedback = '';
      error(''); el('retry').hidden = true; el('login').hidden = !!user;
      el('account').textContent = user?.email || 'Entre com sua conta para consultar a assinatura.';
      message(user ? 'Consultando a situação da assinatura...' : 'Use a mesma conta do Gestor de Diárias.');
      render();
      if (!user) return;
      unsubscribe = firebase.firestore().collection('usuarios').doc(user.uid).onSnapshot(snapshot => {
        if (current !== generation) return;
        subscription = snapshot.data()?.assinatura || null;
        render();
        if (!subscription) message('Não foi encontrada uma assinatura para esta conta. Entre em contato com o suporte.');
        else if (eligible() && !offer && !loadingOffer && retries === 0) { retries = 1; loadOffer(current); }
        else if (!eligible() && !subscription.checkoutTentativaId && !subscription.checkoutEstado && !subscription.reconciliacaoNecessaria) message('Consulte abaixo os dados confirmados da sua assinatura.');
      }, () => {
        if (current !== generation) return;
        subscription = null; offer = null; unmount(); render();
        error('Não foi possível consultar sua assinatura. Recarregue a página ou entre em contato com o suporte.');
      });
    }, () => {
      ++generation;
      unsubscribe?.(); unsubscribe = null;
      user = null; subscription = null; offer = null;
      unmount(); render();
      el('account').textContent = '';
      error('Não foi possível verificar sua conta. Recarregue a página ou entre em contato com o suporte.');
    });
  } catch (_) { el('account').textContent = ''; message('Não foi possível conectar ao serviço. Recarregue a página ou fale com o suporte.'); }
}());
