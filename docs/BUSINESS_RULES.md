# Regras de negocio

## Nova oferta V1 implementada localmente, NAO publicada

Ver docs/V1_COMMERCIAL.md: PF, suporte definido, trial de 7 dias condicionado
ao cartao, seguido de R$59,90 mensais automaticos com aceite claro. PRO fica fora.
Reembolso proposto de 5 dias exige revisao e nao limita direitos legais.
Contrato e homologacao: docs/BILLING_V2.md. Oferta desabilitada por padrao;
producao bloqueada no adaptador. Nenhum pagamento real testado.

- Novo cadastro: assinatura versao 2, aguardando_cartao; nao inicia trial no cliente.
- Backend confirma contrato/cartao e agenda inicial: concede exatamente 7 dias.
- Apenas parcela aprovada, conferida na API, concede periodo mensal com acessoAte.
- Cancelamento confirmado interrompe recorrencia, preservando periodo ja concedido.
- Legado permanece com as datas/modelo anteriores; checkout antigo desativado.
- Datas/provedor/assinatura sao imutaveis pelo navegador, inclusive com claim de isencao.

## Confirmadas e implementadas

### Assinatura comercial

- Provedor: Mercado Pago.
- Plano mensal: R$ 59,90 em BRL.
- O navegador solicita o checkout, mas somente o backend cria e confirma a assinatura.
- Credenciais e webhooks permanecem em ambiente de teste ate a homologacao final.

### Previsao de recebimento

| Dia trabalhado | Previsao |
| --- | --- |
| 1 a 10 | dia 15 do mesmo mes |
| 11 a 20 | dia 25 do mesmo mes |
| 21 ao fim do mes | dia 5 do mes seguinte |

Nao ha ajuste atual para fim de semana, feriado ou regra por cliente.

- A previsao calculada e apenas uma sugestao e pode ser substituida por uma data escolhida no cadastro/edicao da diaria.
- Em um lancamento por periodo, a data escolhida vale para todas as diarias criadas naquele lote.
- A listagem de diarias e agrupada pela data exata de recebimento previsto, com totais recebido e pendente por grupo.

### Pagamento

- `pendente`: valor recebido igual a zero.
- `parcial`: valor recebido maior que zero e menor que o valor total.
- `pago`: valor recebido igual ao valor total.
- Valor pendente = total menos valor recebido, nunca abaixo de zero.
- Ao registrar uma diaria como parcial ou paga, `recebidoEm` guarda a data real da entrada.
- Ao registrar uma conta como paga, `pagoEm` guarda a data real da saida.
- Registros antigos sem data real continuam no saldo usando previsao/vencimento como data estimada; nao sao migrados silenciosamente para data real.

### Saldo consolidado

- Existe um unico saldo da conta: saldo inicial + diarias recebidas + ajustes de entrada - contas pagas - ajustes de saida.
- O saldo e derivado dos registros a cada renderizacao; alternar status nao incrementa valores de forma cumulativa.
- O usuario informa o novo saldo exato; o sistema registra automaticamente a diferenca como ajuste de entrada ou saida, com data e descricao.
- Valores sao somados em centavos para reduzir erros de ponto flutuante.
- O historico manual nao e comprovante bancario nem autoridade de pagamento; representa os dados informados pelo proprio usuario.

### Conta de gastos diarios

- A conta denominada `VALORS DIARIAS` ou `VALORES DIARIAS` funciona como controle continuo de pequenos gastos.
- Cada lancamento exige valor positivo e descricao; o valor e somado ao total existente, sem reiniciar na troca do mes.
- A conta aparece em todas as competencias e no calendario no mesmo dia mensal do vencimento configurado.
- O detalhe dos gastos fica dentro da edicao da conta; a tabela principal mostra somente o total acumulado.
- O saldo em conta e global e tambem nao reinicia quando o usuario troca a competencia.

### Copia seletiva de contas

- O usuario escolhe individualmente quais contas do mes imediatamente anterior deseja copiar.
- Descricao, valor, categoria, recorrencia e dia do vencimento sao preservados; a copia inicia como `pendente` e sem data de pagamento.
- Quando o dia nao existe no mes de destino, o vencimento usa o ultimo dia daquele mes.
- Duplicidades por descricao, categoria e dia no destino sao ignoradas.
- A conta continua de gastos diarios nao e copiada, pois ja aparece em todas as competencias.

### Periodos

- Incluem todos os dias corridos.
- Aceitam no maximo 92 dias.
- Evitam duplicidade por data, cliente e local.
- Um valor parcial informado em cadastro por periodo vale para cada diaria criada.

### Relatorios

- O resultado de caixa do mes inclui somente entradas e saidas com data efetiva no mes selecionado no relatorio; legado sem data efetiva usa data estimada e apresenta aviso. Saldo inicial nao e uma entrada do mes.
- Servicos do mes e graficos por periodo usam a data de trabalho; recebido por mes usa a data de recebimento. O calendario distingue recebido e saldo a receber pela previsao.
- Comparativo anual exibe os doze meses.
- A V.1 ainda guarda apenas uma data de recebimento por diaria, atribuindo o acumulado a ela. O historico individual de parcelas exige evolucao futura do modelo; nao e possivel reconstruir automaticamente datas que nunca foram armazenadas.
- A pre-nota soma o valor bruto dos servicos selecionados, independentemente do pagamento.

### Clientes

- Cliente com diaria vinculada nao pode ser excluido antes da reatribuicao ou exclusao das diarias.

## Decisoes pendentes do produto

- Ajustar previsoes para dias uteis e feriados?
- Recorrencia de conta deve gerar lancamentos automaticamente? Com qual horizonte?
- O fechamento mensal congela dados ou permanece dinamico?
- Pagamento parcial por periodo deve ser aplicado por diaria ou rateado no periodo?
- Homologar contrato Mercado Pago para trial com cartao e politica de cancelamento/reembolso.
