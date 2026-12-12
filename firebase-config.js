// ============================================================
// CONFIGURAÇÃO DO FIREBASE — preencha com os dados do SEU projeto
// ============================================================
// Como conseguir esses valores:
// 1. Acesse https://console.firebase.google.com e crie um projeto.
// 2. No menu do projeto, clique no ícone "</>" (Adicionar app da Web).
// 3. Dê um nome ao app e clique em "Registrar app".
// 4. O Firebase vai mostrar um objeto "firebaseConfig" — copie os valores
//    dele para dentro do objeto abaixo (substituindo os textos "SUA_...").
//
// Esses valores NÃO são secretos (é normal e seguro expô-los no navegador).
// A segurança real vem da Autenticação + das Regras do Firestore.
//
// Depois de preencher, ative no console do Firebase:
//   - Authentication > Sign-in method > E-mail/senha (Ativar)
//   - Firestore Database > Criar banco de dados (modo produção)
//   - Firestore Database > Regras > cole o conteúdo do arquivo
//     "firestore.rules.txt" que também foi criado nesta pasta.
// ============================================================

window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyD6UTwnU0hdD9-2ypyeZbOPBo6gLik5o1U",
  authDomain: "gestor-financeiro-diarias.firebaseapp.com",
  projectId: "gestor-financeiro-diarias",
  storageBucket: "gestor-financeiro-diarias.firebasestorage.app",
  messagingSenderId: "573275588937",
  appId: "1:573275588937:web:b4740aa4f7daa54a26b298",
  measurementId: "G-WFX6QSD85C"
};
