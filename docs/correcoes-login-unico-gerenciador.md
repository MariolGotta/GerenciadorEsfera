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

---

# Rodada 2 (achados do auditor, `docs/revisao-login-unico-auditor.md` na branch `aud-sso-ger`)

Mesmas regras: para cada item de servidor escrevi o teste antes e conferi que ele falhava. Um commit por item, sem
push nem merge, e só segredos inventados nos testes. O auditor aprovou com ressalvas, sem nada crítico.

Decisões do dono que segui:
- o administrador continua podendo preencher o `obras_login`;
- login-CSRF e HTTP sem HTTPS são riscos aceitos;
- o `obras_login` **não é transformado** (sem minúsculas, sem aparar, sem NFC) e vai no ticket exatamente como
  cadastrado.

| # | Achado | Commit |
|---|--------|--------|
| 1 | SEC-1: registro de trocas (`obras_login_log`) e admin não altera o próprio login | `cbd91a2` |
| 2 | SEC-2: 10 tickets por minuto por usuário e limpeza do `obras_sso_log` com mais de 180 dias | `f9d7c6d` |
| 3 | SEC-3: segredo lido primeiro da variável `OBRAS_SSO_SECRET` | `4111509` |
| 4 | SEC-4: `obras_url` gravada na forma canônica, com regras mais rígidas | `fd29e29` |
| 5 | SEC-5: `obras_login` recusa invisíveis, separadores, espaço nas pontas e texto fora de NFC | `a2df581` |
| 6 | SEC-6: `nome` limpo no ticket | `d70c62d` |
| 7 | SEC-7: formato fechado para o segredo | `5da76cf` |
| 8 | Guia: revogação, ticket sem criptografia, quem pode o quê, tabelas de log | `07f5f46` |
| 9 | Teste do frontend comportamental (executa o trecho do clique) | `e86d20c` |

## Resultado dos testes (rodada 2)

`npm test` → **189 testes: 189 passaram, 0 falharam, 0 ignorados** (Linux). Na rodada 1 eram 144. Arquivos novos:
`item16` a `item22`. `item11`, `item14` e `item15` foram ampliados ou ajustados (o `item14` aceitava espaço nas
pontas da URL e um segredo `'d'×32`, que agora são recusados).

O build do frontend (`vite build`) compila sem erro, com saída em pasta temporária.

## 1. SEC-1: registro de trocas e autoedição (`cbd91a2`)

- Nova tabela `obras_login_log(id, alvo_id, por_id, antes, depois, criado_em)`, criada por migração idempotente
  (conferida no `item11` com um banco antigo).
- `POST /api/users` grava uma linha quando o usuário já é criado com login. `PUT /api/users/:id` grava uma linha
  quando o valor **muda**. O registro e a alteração ficam na mesma transação.
- Um admin que não é owner, tentando **mudar** o próprio `obras_login`, recebe **403** "Peça a outro administrador
  para alterar seu login no Esfera Obras.". Nada do pedido é aplicado (nem o nome junto) e nada é registrado.
  Repetir o mesmo valor ou editar outros campos continua permitido. O owner pode mudar o dele.

## 2. SEC-2: limite e limpeza (`f9d7c6d`)

- `POST /api/obras/ticket` aceita **10 tickets por minuto por usuário**, em janela deslizante e em memória (reiniciar
  o serviço zera). Passando disso: **429** "Muitos pedidos de acesso ao Esfera Obras. Aguarde um minuto e tente de
  novo.", com `Retry-After`, sem ticket e sem linha no log. A conta é feita depois da verificação de acesso, então
  um 403 não gasta o limite.
- O mapa tem teto de 10.000 usuários: primeiro tira os vencidos e, se ainda passar, os mais antigos. O relógio é
  injetável (`definirRelogio`), como em `auth.js`.
- `database.initialize()` apaga as linhas de `obras_sso_log` com mais de 180 dias.

## 3. SEC-3: segredo pela variável de ambiente (`4111509`)

- O segredo vem de `OBRAS_SSO_SECRET`. O código tira das pontas espaços, quebras (CRLF) e BOM. Se a variável
  estiver vazia, o segredo vem do banco. O `dotenv` já lê o `.env` da pasta do Gerenciador.
- Se a variável estiver preenchida mas for inválida, o login único fica **desligado**. Ele não volta a usar o
  banco, porque o pedido foi "só se vazia, do banco".
- O `GET /api/settings` devolve `obras_sso_secret_env_set` (e `obras_sso_secret_set: true`), nunca o valor. Com a
  variável definida, o `PUT` recusa gravar o segredo no banco (**400**, "definido no servidor"). Vazio continua
  aceito.
- A tela mostra o campo travado: "Definido no servidor (variável OBRAS_SSO_SECRET)".
- O guia recomenda a variável e avisa que o `esfera.db` e seus backups valem como senha de administrador do Esfera
  Obras.

## 4. SEC-4: `obras_url` (`fd29e29`)

- Nova função `canonicalizarObrasUrl` (`server/obrasConfig.js`), usada para gravar e para ler.
- Exige `http://` ou `https://` logo no começo. Recusa `?` e `#` (mesmo vazios), qualquer espaço, TAB ou quebra,
  aspas, `<`, `>`, `\`, caracteres de controle ou invisíveis, usuário/senha e outros esquemas.
- Grava `origin + pathname` sem barra no fim. Exemplos: `HTTP://SERVIDOR:8765/` vira `http://servidor:8765`, e
  `http://s/a/../obras` vira `http://s/obras`.
- Os casos do auditor são recusados: `http:obras.invalid`, `http://x/#`, `http://x/y?` e TAB no meio.
- Um valor antigo fora da regra gravado no banco **desliga** o login único.

## 5. SEC-5: `obras_login` (`a2df581`)

- Continua recusando C0/C1. Passa a recusar também `\p{Cf}` (RLO, U+200B, ZWJ, soft hyphen, BOM),
  `\p{Zl}`/`\p{Zp}` (U+2028/U+2029) e qualquer espaço Unicode nas pontas (NBSP, ideográfico). Ele recusa em vez de
  aparar.
- Recusa texto fora de NFC, com a mensagem "acentos em formato não padronizado (NFC). Apague e digite o login de
  novo.".
- **Nada é transformado.** `ADMIN`, `José` e `Maria Silva` são gravados e vão no ticket byte a byte (há teste). A
  unicidade **não** é imposta.
- Frontend: a tela de Usuários **não apara mais** o valor antes de enviar. O servidor recusa e mostra a mensagem.

## 6. SEC-6: `nome` no ticket (`d70c62d`)

Controle (C0/C1) e U+2028/U+2029 viram espaço, e o texto é cortado em 100 caracteres, contados por caractere para
não partir emoji. O nome gravado no Gerenciador não muda.

## 7. SEC-7: formato do segredo (`5da76cf`)

- Só é aceito `^[A-Za-z0-9_-]{32,256}$` com pelo menos 10 caracteres distintos. O hex de 64 caracteres do comando
  do guia e o base64url passam.
- A nova mensagem aponta o comando do guia. A mesma regra vale para a variável e para o valor já gravado no banco:
  se não passar, o login único fica desligado. A recusa de valor igual ao `jwt_secret` continua.

## 8. Guia (`07f5f46`)

`docs/login-unico.md` ganhou:
- (a) desativar no Gerenciador não derruba a sessão já aberta no Esfera Obras; é preciso desativar lá também;
- (b) o ticket viaja sem criptografia (vale 60 s e uma vez);
- (c) quem edita `obras_login` entra em qualquer conta do Esfera Obras, inclusive de administrador, então todo
  administrador do Gerenciador deve ser tratado como administrador do Esfera Obras;
- (d) a tabela dos registros `obras_sso_log` e `obras_login_log`;
- o limite de 10 por minuto, a comparação letra por letra, as regras do segredo e novas linhas na tabela "se der
  erro".

## 9. Teste do frontend (`e86d20c`)

O `item15` agora extrai a função `abrirObras` do `Sidebar.jsx` e a executa com um navegador simulado. Ele confere:
- a ordem exata `open('', '_blank')` → `opener = null` → `POST /obras/ticket` → `submit`;
- o formulário POST com um único campo oculto `ticket`, dentro do documento da aba;
- que o ticket não aparece em nenhum endereço;
- que, se der erro, a aba é fechada e o aviso aparece;
- que, com pop-up bloqueado, o aviso aparece e o ticket nem é pedido.

Mutações conferidas (todas fazem o teste falhar):
- tirar `aba.opener = null`;
- mover o `opener = null` para depois do pedido;
- usar GET;
- colocar o ticket na URL;
- tirar o `close()`;
- tirar o `window.open`.

## Rodada 2: o que o dono precisa fazer ao subir

1. Recompilar o frontend (`compilar.bat`) e reiniciar (`iniciar.bat`). O banco migra sozinho (tabela nova
   `obras_login_log`).
2. **Recomendado:** colocar `OBRAS_SSO_SECRET=<segredo>` no `.env` da pasta do Gerenciador e reiniciar, em vez de
   gravar o segredo pela tela.
3. Se algum endereço ou segredo foi gravado em teste antes desta rodada e não segue as regras novas, o botão
   **Obras** some. É só gravar de novo em Configurações.

## Rodada 2: dúvidas e pendências (não decidi)

1. **Unicidade do `obras_login`:** dois usuários do Gerenciador ainda podem apontar para a mesma conta do Esfera
   Obras (decisão pendente do dono).
2. **Variável inválida:** com `OBRAS_SSO_SECRET` preenchida mas fora das regras (por exemplo, entre aspas), o login
   único **desliga** e não volta a usar o banco. Escolhi falhar fechado. Não há aviso no console; se o dono quiser
   um aviso, é simples de acrescentar.
3. **Autoedição:** o bloqueio vale só quando o valor **muda** (repetir o mesmo valor passa). Um admin ainda pode
   pedir a um colega admin para trocar o dele. Isso fica registrado em `obras_login_log`, mas não é impedido
   (decisão do dono de manter os admins).
4. **`obras_login_log` não é apagado** e não há tela para vê-lo. Hoje só dá para consultar direto no banco.
5. **`nome` no ticket:** conforme o pedido, só controle e separadores de linha viram espaço. Caracteres `\p{Cf}`
   (por exemplo RLO) e HTML no nome continuam passando, então o Esfera Obras deve escapar o `nome` no log e no HTML.
6. O limite de tickets é em memória: reiniciar zera, e com mais de um processo do Gerenciador cada um teria o seu
   (hoje é um só).
7. Continua **sem teste em navegador real e no Windows**.
