# Gestor Pro MEI — V.1

Aplicação web para autônomos e microempreendedores que trabalham por diária. Reúne agenda, clientes, pagamentos e despesas para responder a três perguntas no fim do mês: quanto trabalhei, quanto recebi e quanto ainda tenho a receber?

[Experimentar a demonstração](https://gestorpromei.com.br/GestorPro.html?demo=1) · [Página do projeto](https://gestorpromei.com.br/)

## Como funciona

1. Cadastre o cliente e registre uma diária ou um período de trabalho.
2. Informe o valor combinado e a previsão de recebimento.
3. Registre cada pagamento na data em que o dinheiro entrou.
4. Confira o saldo pendente, organize as contas e gere um demonstrativo para o cliente.

Por exemplo, uma diária de R$ 350 com um pagamento de R$ 150 deixa R$ 200 a receber. O demonstrativo de serviços continua mostrando os R$ 350 do trabalho realizado.

O gestor também oferece calendário, relatórios mensais, exportação CSV e backup em JSON. A demonstração usa dados fictícios, dispensa login e não grava no Firestore.

## Diárias na V.1

- Filtre por mês, cliente ou status. Marque uma linha, um grupo ou todos os resultados da consulta, inclusive grupos fechados. Alterar o filtro limpa a seleção.
- Em **Editar em massa**, preencha apenas o que deseja mudar. O valor é por diária. Para preservar o caixa, ajuste individualmente o valor de diárias com recebimentos. O campo de observações substitui o texto anterior.
- **Excluir selecionadas** informa a quantidade, o valor dos serviços e os recebimentos que sairão do caixa. Confira antes de confirmar. A exclusão é definitiva.
- Em **Registrar recebimento**, informe quanto entrou agora e a data. O sistema soma ao recebido e identifica se ainda há saldo. A V.1 guarda uma data por diária e atribui o total acumulado à última data informada. Use o lápis para corrigir os dados de uma diária já quitada.

## Executar localmente

O frontend usa HTML, CSS e JavaScript puro e dispensa compilação. Na raiz do projeto, com Python 3 instalado, inicie um servidor local no Windows:

```powershell
py -m http.server 8000 --bind 127.0.0.1
```

Abra [a demonstração local](http://127.0.0.1:8000/GestorPro.html?demo=1). Use Ctrl+C para encerrar o servidor. Algumas bibliotecas são carregadas pela internet. Fora da demonstração, o aplicativo pode acessar o Firebase configurado em `firebase-config.js`.

## Estrutura

| Arquivos | Responsabilidade |
| --- | --- |
| `index.html` e `onboarding.js` | Apresentação e cadastro |
| `GestorPro.html`, `gestor-dia.css` e `theme-engine.js` | Painel, telas e aparência |
| `business-rules.js` e `validation-rules.js` | Cálculos e validações |
| `gestor-sync.js` e `firestore.rules.txt` | Sincronização e controle de acesso |
| `assinatura.html`, `assinatura.js` e `functions/` | Checkout e processamento de assinaturas |
| `tests/` | Testes de regras, interface e integrações |

## Testes

Use Node.js 22 e pnpm 10. Para testar as regras do Firestore, instale também o Java 21.

```sh
pnpm install --frozen-lockfile
pnpm --dir functions install --frozen-lockfile
npm test
npm run test:gestor
npm run test:payments
npm run test:rules
```

O comando `npm run test:all` reúne essas quatro suítes. Com Playwright e Chromium disponíveis, `npm run test:browser` verifica a interface em larguras de 360, 390 e 1366 pixels. Veja também o [fluxo de integração contínua](.github/workflows/gestor.yml).

## Assinaturas e segurança

O plano comercial do Mercado Pago foi conferido pela API. A configuração padrão do código mantém as vendas desligadas. O modo de produção exige configuração explícita no servidor e validação do vendedor. A oferta inclui sete dias de avaliação com cartão e mensalidade de R$ 59,90. Os testes automatizados não comprovam uma cobrança real.

A autenticação usa Firebase Authentication. Os dados de cada conta ficam em `usuarios/{uid}` no Cloud Firestore. Apenas o backend pode confirmar a assinatura e conceder acesso pago.

Mantenha tokens, segredos de webhook, arquivos de ambiente e credenciais administrativas fora do repositório. O comando `npm run check:comercial` verifica a configuração local sem consultar o provedor.

## Como verificar uma publicação

Compare os 12 arquivos gerados por `npm run hosting:prepare` com o domínio publicado e confira se as regras ativas do Firestore coincidem com `firestore.rules.txt`. Verifique também a versão dos segredos usada pelas funções e teste a entrega no painel de Webhooks do Mercado Pago. O retorno HTTP 200 para um evento sem contrato correspondente apenas confirma o recebimento. Para validar a assinatura, confira o estado da conta após o evento.

## Validação antes de vender

1. Execute os testes acima e confira cadastro, recuperação de senha e isolamento de duas contas.
2. Com o vendedor fictício, valide cartão, início do teste, pagamento, cancelamento e notificações assinadas.
3. Configure os segredos no Secret Manager e confira o plano, a chave pública e o identificador do vendedor da mesma aplicação. Mantenha os dados de teste separados.
4. Em produção, use `MERCADOPAGO_LIVE_MODE=true`, `MERCADOPAGO_TEST_SELLER_MODE=false` e deixe `MERCADOPAGO_TEST_SELLER_ID` vazio. Mantenha as novas adesões desativadas até concluir as verificações. Nunca publique o arquivo de ambiente.
5. Para suspender novas adesões, desative a opção de novas vendas no servidor e preserve as credenciais para processar cancelamentos e notificações de contratos existentes.
