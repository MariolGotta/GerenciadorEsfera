# Login único com o Esfera Obras: lado do Gerenciador

Branch: `feat-login-unico`, criada a partir de `main` em `1b93db7`. Não fiz push, PR, merge nem apaguei branches.
O lado Python (Esfera Obras) é feito por outro agente, com o mesmo contrato. Não mudei nada no contrato.

| # | Item | Commit |
|---|------|--------|
| 1 | Banco: `app_users.obras_login` e tabela `obras_sso_log` | `1c6b830` |
| 2 | Rotas `GET /api/obras/status` e `POST /api/obras/ticket` | `a07de04` |
| 3 | `obras_login` em `POST`/`PUT`/`GET /api/users` | `4ed8044` |
| 4 | Configurações `obras_url` e `obras_sso_secret` | `f0abfe1` |
| 5 | Frontend: item "Obras", campo em Usuários e quadro em Configurações | `b271f6a` |
| 6 | Testes extras: acentos e conferência do POST no frontend | `fee5f3f` |
| 7 | Guia `docs/login-unico.md` | `b903dd9` |

## Resultado dos testes

`npm test` → **144 testes: 144 passaram, 0 falharam, 0 ignorados** (Linux). Antes eram 111, e há 33 novos em 5
arquivos (`item11` a `item15`). Para os testes da lógica de servidor (itens 1 a 4), escrevi o teste antes e
conferi que ele falhava. Os testes usam banco SQLite temporário, porta aleatória e segredos inventados, sem
Trello e sem rede.

O build do frontend (`vite build`) compila sem erro. A saída foi para uma pasta temporária, sem tocar em `public/`.

## 1. Banco (`1c6b830`)

- `server/database.js`: migração idempotente `ALTER TABLE app_users ADD COLUMN obras_login TEXT` e
  `CREATE TABLE IF NOT EXISTS obras_sso_log(id, user_id, obras_login, ip, criado_em)`. Ela fica **depois** do
  `CREATE TABLE app_users`, então também funciona em banco novo.
- `listAppUsers` devolve `obras_login`. `createAppUser` e `updateAppUser` aceitam o campo. Nova função
  `insertObrasSsoLog`.
- O bug conhecido do banco vazio não piorou: continua o mesmo erro (`no such table: clients`), conferido.
- Teste (`item11`): um banco no formato antigo, com dados, migra sem perder usuário, cliente nem configuração.
  Rodar a migração de novo não falha nem duplica.

## 2. Rotas (`a07de04`)

- Arquivo novo `server/routes/obras.js`, montado em `/api/obras` atrás do `authMiddleware`. Usuário inativo ou
  apagado recebe **401**, pela regra que já existia.
- `status` devolve `{ habilitado }`. É `true` só com `obras_url` válida (http/https), `obras_sso_secret` com 32 ou
  mais caracteres e `obras_login` do usuário preenchido. Tudo é lido do banco a cada chamada.
- `ticket`: sem habilitação, responde **403** com mensagem em português. Senão grava uma linha em `obras_sso_log`
  e devolve `{ url: "<obras_url>/sso", ticket }`, com `Cache-Control: no-store`.
- O JWT é HS256, com exatamente `iss`, `aud`, `sub` (texto), `login`, `nome`, `iat`, `exp = iat + 60` e `jti`
  (16 bytes em hex). É assinado com `obras_sso_secret`, **nunca** com o `jwt_secret`.

## 3. Usuários (`4ed8044`)

- `POST` e `PUT /api/users` aceitam `obras_login` (só admin/owner, regra que já existia). A validação pede texto,
  sem espaço nas pontas, até 64 caracteres e sem caracteres de controle (incluindo U+007F a U+009F). Vazio ou
  `null` viram NULL. Se o campo não vier, o valor atual fica. Valor inválido dá 400 e nada muda.
- As respostas e a listagem trazem `obras_login`, sem `password_hash` e sem segredos.

## 4. Configurações (`f0abfe1`)

- `PUT /api/settings` (só owner) valida **antes de gravar qualquer chave**:
  - `obras_url`: só http/https. Tira espaços e barras do fim. Vazio desliga o login único. Recusa endereço com
    usuário/senha, `?` ou `#`, porque o sistema acrescenta `/sso` no fim.
  - `obras_sso_secret`: mínimo de 32 caracteres. Recusa espaço nas pontas e valor igual ao `jwt_secret`. Vazio
    mantém o segredo atual.
- O `GET` já escondia o segredo (aparece só `obras_sso_secret_set`), e agora isso tem teste.

## 5. Frontend (`b271f6a`)

- `Sidebar.jsx`: o item **Obras** aparece só quando `/api/obras/status` responde habilitado. No clique, abre
  `window.open('', '_blank')` na hora, corta o `opener` e chama `POST /api/obras/ticket`. Depois envia um formulário
  POST com o campo `ticket` para a `url` nessa aba. Se der erro, fecha a aba e mostra um aviso. O ticket nunca vai
  em URL. `App.jsx` passa `addToast` para o menu.
- `UsersPage.jsx`: campo "Login no Esfera Obras (vazio = sem acesso)" nos modais Novo e Editar, só para
  admin/owner. Espaços das pontas são tirados antes de enviar.
- `SettingsPage.jsx`: quadro "Esfera Obras" (só owner) com "Endereço do Esfera Obras" e "Segredo do login único".
  O segredo funciona como os outros: vazio mantém, e a tela mostra "Configurado" quando já existe.

## 6. Testes

Cobertos:
- ticket com os claims exatos e o cabeçalho HS256, validado com `jsonwebtoken` e com o HMAC recalculado à mão;
- `exp - iat = 60`, `jti` diferente a cada ticket, e o ticket não vale com o `jwt_secret`;
- 403 sem `obras_login`, sem `obras_url`, sem segredo ou com segredo curto; 401 com usuário inativo e sem login;
- employee recebe 403 ao alterar o próprio `obras_login` e o de outros;
- o `GET /api/settings` não devolve o segredo para nenhum papel;
- o log é gravado (sem o ticket), e nada é gravado quando o ticket é recusado;
- `obras_url` inválida e segredo curto são recusados;
- nome e login com acentos chegam no ticket;
- uma conferência estática de que o frontend usa POST e não põe o ticket na URL.

## 7. Documentação (`b903dd9`)

`docs/login-unico.md` explica, em linguagem simples, como funciona, como gerar e colar o segredo, o endereço e o
login de cada pessoa, como conferir, e traz uma tabela "se der erro".

## Como o dono confere

1. Depois de juntar: rodar `compilar.bat` (o frontend mudou) e reiniciar com `iniciar.bat`. O banco migra sozinho
   e não há dependência nova.
2. Seguir `docs/login-unico.md`: gerar o segredo, colar nos dois lados, preencher o endereço e o login de uma pessoa.
3. Essa pessoa aperta F5, vê **Obras**, clica e entra já logada numa aba nova.
4. Uma pessoa sem login no Esfera Obras não vê o item.

## Pendências e dúvidas (não decidi)

1. **Usuário inativo:** a tarefa lista "usuário inativo" entre os casos de 403, mas a regra existente do
   `authMiddleware` responde **401** antes de chegar na rota (e o frontend desloga). Mantive o 401. Se quiser 403,
   é preciso decidir.
2. **Tela de Usuários do owner:** em `App.jsx`, a rota `/usuarios` só abre para `admin`. O owner vê o item no menu,
   mas é redirecionado. Isso já era assim e não mexi. Hoje só admin preenche o login pela tela, embora a API aceite
   owner.
3. **O próprio usuário:** a tela de Usuários não mostra "Editar" na linha de quem está logado (já era assim). Um
   admin precisa de outro admin para preencher o próprio login no Esfera Obras.
4. **Desligar pelo Gerenciador:** pela tela não dá para apagar o segredo (vazio = manter, como os outros segredos).
   Para desligar, limpa-se o endereço. Se quiser um botão "remover segredo", é preciso decidir.
5. **Segredo em texto puro no banco**, como os demais segredos (`trello_token` etc.). Fora do escopo.
6. **Lado Esfera Obras:** a página `/sso` recebe um POST de outra origem (o Gerenciador). Se o Flask usar proteção
   CSRF global, essa rota precisa ficar isenta. Isso é com o outro agente.
7. A lista de usuários não mostra o login do Esfera Obras (só aparece no modal), para não mexer no visual além do
   pedido.
8. **Não testado em navegador real nem no Windows.** O fluxo de abrir a aba e enviar o formulário foi conferido só
   pelo build e pela leitura do código.
9. O `git commit` mostra um aviso `packed-refs.lock: Read-only file system` (ambiente do agente), mas os commits
   foram gravados normalmente.
