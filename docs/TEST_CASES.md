# Casos de teste

## Assinatura V2 - rodada 02/09/2026

- Suite Node completa: 54 resultados aprovados; `pnpm test` e `pnpm test:payments`.
- Rules no emulador: 24 grupos aprovados. Novo create legado/trial direto deve ser
  NEGADO; apenas pending v2 serverTimestamp permitido. Secao historica abaixo
  descreve rodadas anteriores, nao substitui este novo contrato.
- Matriz/cenarios financeiros e pendencias de E2E: docs/BILLING_V2.md.
- Checkout em 320/360/375/390/414/430/768/1366 e cadastro320/390/1366 sem overflow,
  com DOM/SDK simulados somente para QA visual. Safari e cartao real NAO TESTADOS.
- Antes de publicar: coordenar cadastro, app, Functions e Rules. Regras novas
  isoladas quebram cadastro antigo. Nao seguir rollout antigo sem esta revisao.

## Publicacao de Rules

Em 02/09/2026: 14 testes agrupados aprovados no Firestore Emulator 1.22.0.
Suite: tests/firestore-emulator.test.js, comando pnpm test:rules.
Cadastro Auth real e smoke apos publicacao continuam pendentes.

Rodada posterior de autorizacao: 19 testes agrupados aprovados; emails antigos
nao concedem isencao, claim booleana permite somente proprio documento e campos
em perfil/raiz nao funcionam como claims. tests/session-permissions.test.js cobre
seis cenarios de tipo, falha, resposta antiga entre consultas/sessoes e renovacao
de token ocorrida durante o carregamento antes de liberar a interface.
Concessao/revogacao real, renovacao de token no browser e smoke publicado: pendentes.

- Create antigo sem recursos: permitir apenas dono, trial de servidor e schema valido.
- Create atual com recursos.personalizacaoPro=false e personalizacao padrao: permitir.
- Create com PRO true, recursos null/string/map vazio ou campos extras de recursos: negar.
- Create com plano mensal ou timestamp de trial escolhido pelo navegador: negar.
- Leitura/escrita sem login e em UID alheio: negar, inclusive email administrativo em UID alheio.
- Update legado sem recursos: permitir com trial ativo e incremento de revisao.
- Update legado adicionando recursos false: permitir; true: negar.
- Alterar assinatura/trial ou pular revisao: negar.
- Alterar personalizacao sem entitlement: negar; com entitlement preexistente de servidor e valores validos: permitir.
- Trial expirado: manter leitura propria; negar escrita de usuario comum.
- Executar cadastro real controlado somente apos emulador aprovado, sem reutilizar dados pessoais de clientes.
- Na publicacao, preservar versao anterior das regras para recuperacao e verificar cadastro antigo/atual. Nao publicar Hosting/Functions junto por conveniencia.

## Temas e topbar

1. Selecionar Sistema, Claro e Escuro em Aparencia e conferir contraste nas telas existentes.
2. Usar o botao rapido e confirmar alternancia Claro/Escuro.
3. Recarregar e confirmar aplicacao imediata sem flash do tema anterior.
4. Em Sistema, alterar a preferencia do aparelho e confirmar a atualizacao.
5. Sair e entrar novamente e confirmar sincronizacao de `perfil.tema`.
6. Abrir o avatar em 320, 360, 375, 390, 414 e 430 px sem cortar o dropdown.
7. Abrir Minha conta, Aparencia, Assinatura e Ajuda.
8. Exportar backup e confirmar arquivo JSON; importar somente em conta controlada e confirmar a advertencia.
9. Refazer tutorial pelo menu e confirmar que dados existentes permanecem intactos.
10. Abrir Nova Diaria pela topbar e confirmar o formulario real.
11. Sair pelo menu e confirmar retorno a tela de login.

## Onboarding

- Informar CNPJ invalido, corrigir o mesmo campo para um CNPJ valido e salvar sem reabrir o modal.
- Aceitar CNPJ numerico existente e CNPJ alfanumerico com digitos verificadores validos; rejeitar digitos verificadores incorretos.
- Durante uma etapa ativa, exibir somente o coach; ao pausar, exibir somente o progresso compacto.
- Ao concluir, ocultar welcome, coach e progresso em mobile e desktop; Refazer tutorial permanece no menu Ajuda.
- Ao abrir perfil, cliente ou diaria pelo tutorial, ocultar coach, progresso e destaque ate salvar ou fechar o formulario.
- Em 320, 360, 390 e 430 px, confirmar que o coach compacto nao cobre o botao Salvar do modal.
- Salvar um cliente no desktop e confirmar que a mesma conta aberta no mobile recebe o registro sem recarregar.
- Confirmar que mensagens de sincronizacao aparecem no topo, expiram e nao cobrem as acoes do tutorial.

## Landing V2

- Verificar navbar, hero, CTAs e cadastro em 320, 360, 375, 390, 414, 430, 768, 1024, 1366 e 1920 px.
- Confirmar que Testar gratis abre o cadastro da Fase 1 e Entrar abre `GestorPro.html`.
- Confirmar que Ver demonstracao navega para a galeria e que as sete abas atualizam o mesmo iframe.
- Confirmar `demo=1`, dados ficticios, zero inicializacao Firebase e nenhuma gravacao remota.
- Confirmar preco mensal de R$ 59,90, trial aproximado de 24 horas e ausencia de promessa de recurso futuro como pronto.
- Confirmar iframe da galeria com `loading=lazy` e `sandbox="allow-scripts"`.
- Confirmar ausencia de scroll horizontal, texto cortado e CTA fora da tela.

1. Em conta nova, confirmar boas-vindas e os botoes Comecar e Pular por enquanto.
2. Pular, recarregar e entrar novamente; confirmar que o checklist permite continuar na mesma etapa.
3. Confirmar que nome e WhatsApp vindos da landing aparecem sem nova digitacao.
4. Preencher ou pular dados financeiros usando o modal real de perfil.
5. Salvar o primeiro cliente no formulario real e confirmar avanco para diaria.
6. Fechar o cliente sem salvar e confirmar que a etapa nao avanca.
7. Salvar a primeira diaria no formulario real e confirmar o retorno ao dashboard.
8. Recarregar em cliente/diaria e confirmar que nenhum registro e criado automaticamente ou duplicado.
9. Percorrer valores pendentes, proximos recebimentos, contas e relatorios.
10. Concluir, entrar novamente e confirmar o checklist concluido e o botao Refazer tutorial.
11. Refazer e confirmar retorno as boas-vindas sem apagar cliente ou diaria.
12. Validar 320, 360, 375, 390, 414, 430 e desktop sem overflow.

## Cadastro pela landing

1. Abrir a landing e confirmar `Entrar` e `Começar grátis` em desktop e mobile.
2. Abrir o cadastro e validar nome, WhatsApp, e-mail, senha minima e confirmacao.
3. Criar uma conta controlada e confirmar o mesmo UID no Authentication e em `usuarios/{uid}`.
4. Confirmar perfil com nome, e-mail e telefone, listas vazias e trial iniciado pelo servidor.
5. Confirmar que e-mail existente, falha de rede e falha do Firestore exibem erro e liberam o botao.
6. Em falha do perfil, confirmar que a conta Auth incompleta foi removida ou que a sessao foi encerrada.
7. Abrir `GestorPro.html`, clicar em criar conta e confirmar o retorno ao cadastro da landing.

## Inicializacao

1. Abrir sem `demo=1` e confirmar que a tela de acesso aparece sem erro JavaScript.
2. Abrir com `demo=1` e confirmar que nao inicia autenticacao nem gravacao.
3. Simular Firebase indisponivel e confirmar mensagem de erro.

## Backup

1. Exportar e validar `versao`, arrays e perfil.
2. Restaurar autenticado, confirmar substituicao e recarregar para validar persistencia remota.
3. Cancelar a confirmacao e verificar que nada muda.
4. Importar arquivo invalido ou sem autenticacao e verificar mensagem clara.

## Pagamento parcial

1. Pendente salva recebido zero.
2. Pago salva recebido igual ao total.
3. Parcial rejeita zero, valor negativo, igual ou maior que o total.
4. Parcial valido atualiza dashboard, calendario e relatorios.
5. Editar parcial preserva o valor recebido.
6. Alternancia rapida nunca cria parcial sem valor.

## Concorrencia e erro

1. Executar alteracoes rapidas e verificar ordem das gravacoes.
2. Interromper a rede durante uma gravacao e verificar aviso persistente.
3. Testar duas abas e registrar o comportamento atual antes de mudar o modelo.

## Schema e migracao

1. Carregar documento sem `schemaVersion` e confirmar normalizacao como versao 1.
2. Confirmar que status invalido e convertido a partir do valor recebido.
3. Confirmar que valores negativos sao normalizados para zero.
4. Recusar documento com versao superior a suportada pela interface.

## Regressao

- CRUD de cliente, diaria, conta e evento.
- Dashboard, relatorios, calendario e demonstrativo.
- Login, logout e recuperacao de senha.
- Viewports de 320, 390, 768, 1366 e 1920 px sem overflow global.
# Personalizacao PRO - Fase 5

- Conta sem PRO: exibe bloqueio honesto, nao mostra botao de compra e nao permite salvar.
- Conta com entitlement concedido por backend: abre presets, cor, hexadecimal e intensidade.
- DevTools/request: alterar `recursos.personalizacaoPro` deve ser negado pelas Rules.
- Sem PRO: adicionar ou alterar `personalizacao` deve ser negado pelas Rules.
- Com PRO: aceitar somente preset conhecido, `#RRGGBB`, schema 1 e intensidade de 25 a 100.
- Aplicar Clean, Moderno e Neon; confirmar contraste minimo do texto do botao.
- Salvar, recarregar e confirmar a mesma personalizacao.
- Restaurar padrao e confirmar persistencia.
- Validar 320, 360, 375, 390, 414, 430, tablet e desktop sem overflow.
- Confirmar que a assinatura mensal de R$ 59,90 permanece separada do adicional.
# Hardening - Fase 6

- Duas contas: iniciar escrita na conta A, sair e entrar na B; nenhum dado de A pode chegar ao documento B.
- Documento legado sem assinatura: migrar com revisao +1 e trial de servidor.
- Backup PRO: restaurar dados sem alterar entitlement, personalizacao ou onboarding.
- Duplo toque em Salvar cliente/diaria: criar apenas um registro.
- Checkout: duas chamadas concorrentes devem criar uma preapproval e reutilizar o checkout pendente.
- Callable sem documento completo deve retornar `failed-precondition`.
- Webhook com valor, moeda, produto ou recorrencia divergente deve ser ignorado.
- Landing: modal prende foco, Escape fecha e devolve foco ao CTA.
- Demo: tabs respondem a setas, Home e End.
- App: navegacao lateral responde a Enter/Espaco; menu da conta fecha com Escape.

# Periodos de recebimento e saldo - 08/09/2026

- Alterar a previsao sugerida e confirmar que a diaria aparece no bloco da nova data.
- Em lote, confirmar que todas as diarias recebem a data prevista escolhida.
- Pago/parcial exige data real; pendente limpa `recebidoEm`.
- Conta paga exige data real; pendente limpa `pagoEm`.
- Confirmar saldo = saldo inicial + recebimentos + ajustes de entrada - contas pagas - ajustes de saida.
- Alternar um status repetidamente e confirmar que o saldo nao acumula em duplicidade.
- Confirmar que legado pago sem data real usa previsao/vencimento apenas como estimativa.
- Criar entrada e saida manual, recarregar e conferir persistencia e historico.
- Exportar/importar caixa valido; rejeitar saldo invalido, ajuste invalido e mais de 500 ajustes.
- Validar Diarias e Contas Fixas em 320, 360, 375, 390, 414, 430, 768 e 1366 px, sem overflow global.
