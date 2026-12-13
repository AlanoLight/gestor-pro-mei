# Contexto do projeto

## Produto

O Gestor de Diarias e uma aplicacao web para autonomos e MEIs registrarem trabalhos, clientes, recebimentos, contas e demonstrativos de servico.

## Stack confirmada

- `index.html`: landing page publica.
- `GestorPro.html`: SPA monolitica em HTML, CSS e JavaScript puro.
- Firebase Hosting: publicacao estatica.
- Firebase Authentication: e-mail e senha.
- Cloud Firestore: documento `usuarios/{uid}`.
- Chart.js e Firebase Web SDK compat carregados por CDN.
- Nao ha build ou Storage.
- Cloud Functions em `southamerica-east1` iniciam a assinatura Mercado Pago e recebem o webhook de teste.
- Existem testes Node.js sem dependencias para regras financeiras, migracao e smoke estatico.

## Estado dos recursos

### Implementado

- Cadastro na landing com nome, WhatsApp, e-mail e senha, integrado ao mesmo Firebase Auth e UID usados no trial e na assinatura.
- Autenticacao, CRUD de diarias/clientes/contas/eventos e sincronizacao Firestore.
- Dashboard, calendario, relatorios, CSV, backup JSON e demonstrativo para impressao.
- Modo publico de demonstracao sem gravacao.

### Indisponivel

- Credenciais e cobranca de producao; a integracao Mercado Pago permanece em teste.
- Notificacoes por e-mail, push ou SMS.
- Autenticacao em dois fatores.
- Formulario de suporte e chat ao vivo.
- Upload persistente de fotos ou comprovantes.

### Legado

- `nuvem.js` nao e carregado nem publicado.
- Chaves `gestorDiarias_*` no LocalStorage existem apenas para compatibilidade e limpeza.

## Restricoes atuais

- Todos os dados do usuario ocupam um documento Firestore unico.
- As gravacoes reescrevem arrays completos.
- Dependencias externas sao carregadas por CDN.
- Nao existe ambiente separado de homologacao.
