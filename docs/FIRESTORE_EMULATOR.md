# Testes locais das regras Firestore

## Isolamento

- Projeto fixo: `demo-gestor-pro-rules`, sem projeto Firebase real associado.
- Configuracao: `firebase.emulator.json`, somente Firestore em `127.0.0.1:8080`.
- A suite rejeita host ausente ou diferente e nao importa `firebase-config.js`.
- Fixtures ficticias sao criadas e limpas apenas no projeto do emulador.
- Nenhum login Firebase, segredo, checkout ou deploy e necessario.

## Executar novamente

Validado com Node 24.19.0, pnpm 11.19.0 e Java 21 no PATH.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm test:rules
```

Nesta maquina, Java portatil esta em `tmp/emulator-java/` (ignorado pelo Git).
Para usa-lo na sessao PowerShell, sem instalacao global:

```powershell
$java = Get-ChildItem tmp/emulator-java -Filter java.exe -Recurse | Select-Object -First 1
$env:JAVA_HOME = Split-Path (Split-Path $java.FullName)
$env:PATH = "$env:JAVA_HOME\bin;" + $env:PATH
$env:FIREBASE_EMULATORS_PATH = Join-Path $PWD 'tmp/firebase-emulators'
$env:JAVA_TOOL_OPTIONS = "$env:JAVA_TOOL_OPTIONS -Duser.language=en -Duser.country=US"
pnpm test:rules
```

O primeiro inicio baixa o componente oficial do Firestore. O comando encerra o
emulador ao concluir a suite. Nao use o projeto de producao nem troque o host para
um servidor externo. Se a porta estiver ocupada, identifique seu processo antes
de tentar novamente; nao encerre servicos desconhecidos.

No Windows em pt_BR, o emulador 1.22.0 pode falhar com MissingResourceException
para JValidationMessages_messages ao processar uma recusa. A linha JAVA_TOOL_OPTIONS
acima usa mensagens em inglês nos processos Java desta sessão. Feche a sessão
de teste ao terminar. Não é necessário alterar as regras ou o idioma do computador.

## Limites

Estes testes executam regras reais no emulador, mas simulam a identidade Firebase
Auth. Nao cobrem login real, entrega de email, Mercado Pago, deploy ou browser E2E.
A excecao administrativa legada por email continua sendo uma pendencia separada.

## Resultado em 02/09/2026

14 testes agrupados aprovados, zero falhas, Firestore Emulator 1.22.0.
Os logs PERMISSION_DENIED correspondem aos casos de recusa esperada e sao
verificados com assertFails. O processo encerrou com codigo zero e o emulador
foi desligado. As seis suites locais anteriores tambem passaram.
