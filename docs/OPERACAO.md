# Gestor de Diárias • Operação

## Conferência diária

No menu da conta, confira a situação da sincronização. Se a conexão cair com o app aberto, aguarde a confirmação de salvamento quando a rede voltar. Em caso de conflito, use **Baixar cópia** antes de recarregar e compare as edições. O aplicativo não mescla duas versões automaticamente. Para reabrir a conta e ler o servidor, conecte-se à internet.

Rascunhos pendentes ficam no armazenamento do navegador, por conta e aba. Evite aparelhos compartilhados. A opção **Guardar cópia anterior neste aparelho pessoal** mantém uma versão anterior no dispositivo. Ela pode ser perdida se o navegador for limpo ou ficar sem espaço. Baixe o JSON periodicamente em local privado, fora da pasta publicada. Confira a data e a conta antes de restaurar. Não existe aqui uma rotina de backup externo agendado.

Em **Diárias**, escolha o mês e o critério de data e confira a situação. O CSV segue a seleção. Em **Área MEI**, abra **Gerar pré-nota**, selecione cliente e período, confira os totais e escolha **Salvar como PDF** na impressão. O demonstrativo serve para conferência de serviços.

## Testes e publicação

Use Node 22, Java 21 e pnpm 10. Na raiz execute cada linha e prossiga somente se a anterior passar.

```sh
pnpm install --frozen-lockfile
npm install --prefix functions --ignore-scripts --no-audit --no-fund
npm install --prefix tmp/qa-deps playwright@1.56.1
tmp/qa-deps/node_modules/.bin/playwright install chromium
export NODE_PATH="$PWD/tmp/qa-deps/node_modules"
npm run test:all
npm run test:browser
npm run hosting:prepare
```

Os comandos acima usam Bash. Em PowerShell use `$env:NODE_PATH = (Resolve-Path tmp/qa-deps/node_modules).Path` no lugar de export. As verificações usam o projeto fictício demo-gestor-pro-rules e a porta 8080. Confira os PDFs e as imagens em tmp/qa. No terminal autenticado, `npm run publish:hosting` repete as suítes e publica apenas os arquivos da lista em tools/hosting.js. Para reverter o site, use a versão anterior no histórico do Firebase Hosting. Isso não altera documentos. Não publique a pasta de trabalho inteira.

## Operação restrita

No Cloud Shell autorizado, `npm run painel` gera tmp/painel.html com contagens do Firestore. Requer leitura via IAM e pode consumir leituras. O resultado não conta isenções do Auth. Confira contas marcadas para revisão individualmente antes de alterar acesso. O aviso de tamanho é estimado. Não publique o painel.

O comando `npm run check:comercial` lê os quatro parâmetros públicos do arquivo local do projeto em functions ou do ambiente. O ambiente tem prioridade. Verifica a presença de segredos somente no processo, sem mostrar valores. A saída 1 indica uma verificação local incompleta e não prova ausência de configuração remota. Não copie segredos para o computador para alterar esse resultado. Confira no Cloud Shell os vínculos das versões do Secret Manager com as funções de oferta e webhook. Use o gerenciador de segredos para as credenciais do provedor. Não salve credenciais no Git, HTML ou chat. Antes de liberar vendas, homologue a oferta, a autorização de teste, a recusa, a assinatura de webhook, a repetição de eventos, a conciliação e o cancelamento no ambiente oficial de testes. A implementação atual restringe a ativação a testes. Não prometa acesso por cartão antes da homologação.

O ensaio em tools/ensaio.js só grava no emulador. Antes de mudar o modelo real, valide backup e restauração, regras das subcoleções, leitura compatível, reconciliação e reversão. A versão atual mantém o documento por usuário.
