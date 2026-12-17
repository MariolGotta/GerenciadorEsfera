# Correções de segurança — GerenciadorEsfera

Branch: `corr-seguranca` (criada a partir de `main` em `e1dcd84`). Nada foi enviado (push), juntado (merge) ou apagado.
Um commit por item, mais um commit de preparação dos testes e este relatório.

| # | Item | Commit |
|---|------|--------|
| 0 | Preparação dos testes | `78f74d4` |
| 1 | Download de documentos exige login e não sai da pasta | `d4afa47` |
| 2 | Configurações e usuários não devolvem segredos nem `password_hash` | `5158af9` |
| 3 | Somente admin e owner excluem clientes | `d1e6749` |
| 4 | Limite de tentativas no login e na recuperação de senha | `72ed790` |
| 5 | Papel e status do usuário lidos do banco a cada requisição | `52d7992` |

## Resultado dos testes

`npm test` (na raiz do projeto), depois do ajuste da Rodada 3 → **111 testes, 111 passaram, 0 falharam, 0 ignorados**
no Linux. Num Windows sem privilégio para criar link de arquivo, espera-se 107 passando e 4 ignorados (*skipped*),
o que foi conferido simulando o `EPERM` no Linux. (Rodada 1: 51/51; Rodada 2: 110/110.)

Os testes ficam em `server/tests/` e usam o executor nativo do Node (`node --test`), sem dependência nova.
Cada arquivo sobe o app numa porta aleatória com banco SQLite e pasta de documentos **temporários em `/tmp`**
(apagados no fim), sem polling do Trello e sem nenhuma integração externa (WordPress/ArqDrive/Trello ficam sem
configuração, então nada sai para a rede). Todas as senhas e tokens dos testes são inventados.

Build do frontend (`vite build`) conferido: compila sem erro. Foi gerado numa pasta temporária, sem tocar em
`public/` (que não é versionada).

---

## 0. Preparação (`78f74d4`)

- `server/index.js`: o servidor (`app.listen`) e o polling do Trello só iniciam quando o arquivo é executado
  diretamente (`node server/index.js`, que é o que o `iniciar.bat` faz). Nos testes o app é importado sem subir
  nada disso. Funcionamento normal inalterado (conferido subindo o servidor de verdade com banco temporário).
- `package.json`: novo script `"test"`.
- `server/tests/helper.js`: monta banco/pasta temporários via `DB_PATH`/`DOCS_PATH` (variáveis que já existiam).
  **Proteção**: se existir `.db-path` ou `.docs-path` na raiz do projeto (que têm prioridade sobre as variáveis),
  os testes param na hora, para nunca tocarem no banco real. Ou seja: no servidor, rode os testes numa cópia do
  projeto, não na pasta de produção.

**Bug pré-existente encontrado (fora da lista, NÃO corrigido):** com um banco **novo/vazio**, o app não sobe:
`server/database.js:48` faz `ALTER TABLE clients` (migrações) antes do `CREATE TABLE clients`, e dá
`no such table: clients`. Só afeta instalação nova (o banco atual já tem as tabelas). Nos testes, o helper
pré-cria as tabelas usando o próprio SQL de `database.js`. Sugestão para o dono decidir: mover as migrações para
depois do `CREATE TABLE`.

---

## 1. Download de documentos (`d4afa47`)

**Confirmado:** `server/index.js` linhas 67-78 (rota pública `/api/docs/download/:filename`), com
`path.join(pasta, decodeURIComponent(nome))` sem checar o resultado. Como o Express já decodifica o parâmetro
uma vez, `..%2F` e até `..%252F` (dupla codificação) saíam da pasta. O teste confirmou o vazamento de um arquivo
da pasta-pai antes da correção. Havia ainda uma **cópia idêntica e vulnerável** da rota em
`server/routes/documents.js` (que ficava "escondida" pela pública).

**O que mudou:**
- `server/index.js`: removida a rota pública. No lugar, um pequeno trecho que, só para `/api/docs/download`,
  aceita o token por `?token=` (igual ao SSE `/api/events`), porque os downloads são feitos por link
  `<a href>`/`window.open`, que não mandam cabeçalho. A rota que responde agora é a de
  `routes/documents.js`, que já fica atrás do `authMiddleware` (mesmo JWT das outras rotas).
- `server/routes/documents.js`: não decodifica de novo; rejeita com **400** nome vazio/só espaços, `.`, `..`,
  nomes com `/`, `\` ou `%00`; resolve o caminho e confere que fica **dentro** da pasta de documentos; só baixa
  arquivo (não pasta). Inexistente continua 404.
- Frontend (mínimo): os 3 links de download (`DocumentsPage.jsx` linhas 95 e 435, `ClientDetail.jsx` linha 357)
  passam a levar `?token=...`.
- O gerador de contratos **não** foi apagado nem alterado.

**Testes:** baixa com login (cabeçalho e `?token=`); sem login 401; token inválido 401; `..%2F`, `..%5C`,
`..%2f`, `..%252F`, `..%255C`, `%2E%2E%2F`, `..%2F..%2F`, caminho absoluto, `%00`, espaço, nome vazio, `.`, `..`
— nenhum sai da pasta (400/404).

**Como conferir:**
1. Logado, abra um cliente/Documentos e clique em "baixar" num documento gerado → baixa normalmente.
2. Num navegador **sem login** (janela anônima), abra `http://<servidor>:3000/api/docs/download/qualquer.docx`
   → `{"error":"Não autenticado."}`.
3. Teste de ataque (sem login): `curl -i "http://<servidor>:3000/api/docs/download/..%2Fesfera.db"` → 401.
   Com login (cole um token): `curl -i "http://<servidor>:3000/api/docs/download/..%2Fesfera.db?token=SEU_TOKEN"`
   → 400 "Nome de arquivo inválido".

**Observações:**
- Com `?token=`, o token aparece no histórico do navegador e em logs de proxy, como já acontece com o SSE.
  Alternativa futura: baixar via `fetch` com cabeçalho (mudança maior no frontend).
- Nomes de arquivo com `%` agora funcionam (antes a dupla decodificação quebrava).
- Arquivos enviados ao ArqDrive aparecem na lista com `file_path` vazio e não existem na pasta local; o "baixar"
  deles já dava 404 antes e continua igual (fora do escopo).

---

## 2. Segredos em Configurações e Usuários (`5158af9`)

**Confirmado:** `server/routes/settings.js` linhas 8-14 montava `safe` mas devolvia `settings` com tudo
(`jwt_secret`, `trello_token`, `wp_app_password`, `totp_secret`, `totp_secret_pending`, `app_password_hash`),
para **qualquer** usuário logado. Em usuários: `PUT /api/users/:id` (linha 52) devolvia a linha inteira com
`password_hash`. **Divergência com a descrição:** `GET /api/users` e `POST /api/users` **já não** devolviam o
hash (`listAppUsers` seleciona só colunas seguras e o POST monta o objeto à mão) — agora isso fica garantido por
teste. Login, `/verify`, `/setup` também já montavam o usuário sem hash.

**O que mudou:**
- `GET /api/settings`: chaves cujo nome contém `secret`, `token`, `password` ou `hash` nunca saem com valor;
  no lugar vem `<chave>_set: true/false` (ex.: `trello_token_set`, `wp_app_password_set`, `totp_secret_set`).
  `jwt_secret` e as chaves de hash não saem **nem** como indicador.
- `PUT /api/settings` (só owner, como antes): segredo enviado **vazio = mantém o atual**; preenchido = troca.
  Os indicadores `*_set` que a tela reenvia são ignorados (não viram configuração).
- `PUT /api/users/:id`: devolve o usuário sem `password_hash`.
- Frontend (mínimo): o campo "Token" do Trello mostra o texto "Configurado — deixe em branco para manter"
  quando já há token. A tela já tratava a senha do WordPress assim.

**Testes:** owner, admin e employee: resposta sem nenhum valor secreto, sem `jwt_secret`, sem `password_hash`;
salvar com segredo vazio mantém, com valor troca; `GET/POST/PUT /api/users` e login/verify sem hash.

**Como conferir:**
1. Logado, abra Configurações → salve sem mexer no Token do Trello → o Trello continua funcionando
   (botão "Testar"). Os campos de segredo aparecem vazios; é esperado.
2. No navegador: F12 → Rede → recarregue Configurações → clique em `settings` → a resposta não tem
   `jwt_secret`, `trello_token`, `wp_app_password`, `totp_secret`; tem `trello_token_set: true` etc.

**Pendente/dúvidas para o dono:**
- `trello_api_key` continua sendo devolvida (no Trello a chave de API não é o segredo — o token é; e a tela usa a
  chave para montar o link "Gerar Token"). Se quiser escondê-la também, é só incluí-la na regra.
- `GET /api/settings` continua acessível a qualquer logado (agora sem segredos). Restringir a admin/owner não foi
  pedido.
- O owner ainda consegue **gravar** qualquer chave via `PUT /api/settings` (inclusive `jwt_secret`). Não mexi.
- `GET /api/clients` devolve `wp_password_hash` e `wp_page_password` dos clientes (dados do site do cliente).
  Não mexi: é regra de negócio saber se a equipe precisa ver a senha da página do cliente.

---

## 3. Permissão para excluir cliente (`d1e6749`)

**Confirmado:** `server/routes/clients.js` não tinha nenhuma checagem de papel.

**O que mudou:** `DELETE /api/clients/:id` responde **403** "Somente administradores podem excluir clientes."
para `employee`. Admin e owner excluem. Criar e editar continuam liberados a todos os logados.
`POST /api/users` (admin criando owner) **não foi mexido**, conforme decisão do dono.

**Testes:** employee cria e edita; employee recebe 403 ao apagar e o cliente continua no banco; admin e owner
apagam; sem login 401.

**Como conferir:** entre como funcionário, abra um cliente e clique em Excluir → aparece o aviso em vermelho
"Somente administradores podem excluir clientes." e o cliente continua na lista. Como admin, exclui normalmente.

**Observação:** o botão Excluir continua aparecendo para o funcionário (não mexi na tela além do necessário).
Outras exclusões (documentos `DELETE /api/docs/:id`, "assinar contrato") continuam liberadas a todos — não
estavam na lista.

---

## 4. Limite de tentativas de login (`72ed790`)

> **Atualizado na Rodada 2** (itens 7 e 8): o limite de 5 passou a ser por **usuário+IP**, há um limite global
> por usuário (30) e um global do `/recover` (10). A descrição abaixo é a da Rodada 1.

**Confirmado:** `server/routes/auth.js` `/login` (linha ~49) e `/recover` (linha ~127) sem nenhum limite.

**O que mudou (só `server/routes/auth.js`, em memória, sem dependência nova):**
- **Por usuário:** 5 falhas em 15 minutos bloqueiam aquele usuário por 15 minutos.
- **Por IP:** 20 falhas em 15 minutos bloqueiam o IP por 15 minutos. É maior que o do usuário de propósito: assim
  um funcionário errando a senha não trava os colegas, mas alguém testando muitos usuários a partir do mesmo
  computador é barrado.
- Bloqueado → **429** com `"Muitas tentativas sem sucesso. Tente novamente em N minuto(s)."` (e cabeçalho
  `Retry-After`). A tela de login já mostra essa mensagem, sem alteração no frontend.
- O bloqueio tem prazo fixo: tentativas durante o bloqueio **não** o prolongam (não trava para sempre).
- Login com sucesso zera o contador daquele usuário. Usuário inexistente também conta falha.
- `/recover` (código do Google Authenticator) tem contadores **separados** do login, para o admin que errou a
  senha 5 vezes ainda conseguir recuperar. Recuperação com sucesso zera os contadores do usuário (inclusive o do
  login).
- Senha mínima de 4 caracteres mantida (decisão do dono).
- Relógio injetável para os testes (`definirRelogio`), sem esperar 15 minutos.

**Testes:** 5 falhas bloqueiam a 6ª mesmo com a senha certa; outro usuário (mesmo IP) entra; após 15 min volta;
tentativas durante o bloqueio não prolongam; sucesso zera; falhas antigas (fora da janela) não contam; limite por
IP; `/recover` bloqueia após 5 códigos errados, outro admin não é afetado, e volta após 15 min.

**Como conferir:** na tela de login, erre a senha de um usuário 5 vezes; na 6ª, mesmo com a senha certa,
aparece "Muitas tentativas sem sucesso. Tente novamente em 15 minuto(s)." Outro usuário entra normalmente.
Depois de 15 minutos (ou reiniciando o serviço) volta a funcionar.

**Observações:**
- Os contadores ficam na memória: **reiniciar o serviço zera todos os bloqueios** (útil se alguém ficar travado).
- O IP considerado é o da conexão. Se um dia houver proxy reverso na frente do servidor, todos pareceriam o mesmo
  IP; aí seria preciso configurar `trust proxy`. Hoje (acesso direto na rede interna) está certo.
- Os limites (5 / 20 / 15 min) são constantes no topo do arquivo; não criei variável de ambiente.
- As mensagens de erro diferentes ("Usuário não encontrado" × "Senha incorreta") revelam se um usuário existe.
  Fora da lista; não mexi.

---

## 5. Papel e status lidos do banco (`52d7992`)

**Confirmado:** `server/middleware/auth.js` linhas 13-14 usavam `req.user = payload` (papel do token); o campo
`active` só era conferido em `/api/auth/verify`. O SSE `/api/events` (`server/index.js` linhas 35-45) tinha
verificação própria, só do token.

**O que mudou:**
- `server/middleware/auth.js`: depois de validar o token, lê o usuário no banco pelo id do token. Se não existe
  ou está inativo → **401**. `req.user` passa a ter o papel e o nome do **banco**. Uma consulta simples por
  requisição.
- `server/index.js` (SSE `/api/events`): mesma checagem (inexistente/inativo → 401).

**Testes:** rebaixar admin → employee vale no pedido seguinte com o mesmo token (direto no banco e pela tela de
Usuários); promoção também vale na hora; desativado recebe 401 com token antigo em rotas, download e SSE;
apagado idem; admin rebaixado não consegue mais excluir cliente.

**Como conferir:** com dois navegadores, entre como um funcionário em um e como admin no outro. No admin,
desative o funcionário (Usuários). No navegador do funcionário, clique em qualquer coisa → ele volta para a
tela de login. Para papel: rebaixe um admin para funcionário → no navegador dele, sem sair e entrar, tentar excluir um
cliente passa a dar "Somente administradores podem excluir clientes." (e as ações da tela de Usuários são
recusadas com "Acesso restrito ao administrador.").

**Observação:** o menu/tela do usuário rebaixado pode continuar mostrando opções de admin até recarregar a página
(o frontend guarda o papel do login), mas o servidor já recusa as ações.

---

## O que o dono precisa fazer ao subir no servidor

1. Trazer a branch `corr-seguranca` para a pasta do servidor (depois de revisar e juntar).
2. **Recompilar o frontend** (`compilar.bat` ou `npm run build:client`) — **obrigatório**: os links de download e
   a tela de Configurações mudaram. Sem recompilar, os downloads dão 401.
3. **Reiniciar o serviço** (fechar a janela do servidor e rodar `iniciar.bat`).
4. Pedir para quem estiver com o sistema aberto **recarregar a página** (F5 / Ctrl+F5).

- **Variáveis novas:** nenhuma. **Dependências novas:** nenhuma (não precisa `npm install`).
- **Logins existentes continuam válidos** (o formato do token não mudou); ninguém precisa entrar de novo.
  Exceção intencional: usuários desativados ou apagados perdem o acesso imediatamente.
- Banco: nenhuma mudança de estrutura e nenhum dado alterado.
- O que muda para o usuário: funcionário não exclui mais cliente; após 5 senhas erradas espera 15 minutos;
  quem for rebaixado/desativado perde o acesso na hora; os campos de segredo em Configurações aparecem vazios
  (vazio = mantém o atual).
- Para rodar os testes: numa **cópia** do projeto (sem `.db-path`/`.docs-path`), `npm install` e `npm test`.

## Fora do escopo (não mexi; só registro)

- CORS aberto (`app.use(cors())`), JWT no `localStorage`, segredos em texto puro no banco, sem HTTPS, TOTP único
  do sistema, senha temporária sem troca obrigatória, backups, política de senha — conforme a tarefa, o dono decide.
- Token na URL (`?token=`) no SSE e agora nos downloads.
- `POST /api/auth/change-password` feito por **admin** troca o `jwt_secret` e desloga todo mundo (comportamento
  antigo; `/recover` também).
- `GET /api/settings/paths` mostra a qualquer logado os caminhos do banco e da pasta de documentos.
- Bug de instalação nova em `database.js:48` (ver item 0).

---

# Rodada 2 (achados do auditor, `docs/revisao-seguranca-auditor.md` na branch `aud-seg`)

Mesmas regras: teste primeiro (cada teste falhou antes da correção), um commit por item, sem push/merge.
SEC-6 (lista branca de settings) e SEC-7 (limpeza do mapa de tentativas) **não foram feitos**, por decisão do
dono. Ficam registrados abaixo.

| # | Achado | Commit |
|---|--------|--------|
| 6 | SEC-1: rotas de TOTP só para admin e owner | `8bf7f4c` |
| 7 | SEC-2: contador global de falhas no `/recover` | `f58b87f` |
| 8 | SEC-3: limite de login por usuário+IP, global por usuário, nome exato | `14f7ca9` |
| 9 | SEC-4: tipos validados em login/recover e tratador final de erros | `561e157` |
| 10 | SEC-5: download resolve links simbólicos e usa `path.relative` | `503a58f` |

## 6. TOTP só para admin e owner (`8bf7f4c`)

**Confirmado:** `POST /setup-totp`, `POST /confirm-totp` e `DELETE /remove-totp` (`server/routes/auth.js`) só
exigiam login. Um funcionário trocava o TOTP do sistema e usava `/recover` para assumir um admin.

**O que mudou:** as três rotas passam por um filtro `adminOuOwner` depois do `authMiddleware`. O papel vem do
banco, como no item 5. Funcionário recebe **403** "Acesso restrito ao administrador.". Como só admin/owner chegam
nas rotas, só eles podem sobrescrever um TOTP ativo. Frontend sem mudança: a seção do Google Authenticator já
aparece só para o owner.

**Testes:** employee recebe 403 nas três rotas, e `totp_secret` e `totp_secret_pending` não mudam (nem com um
pendente gerado por admin e um código válido). Admin rebaixado, com o token antigo, também recebe 403. Admin e
owner configuram, confirmam e removem. Sem login, 401.

**Como conferir:** com o token de um funcionário (F12 → Application → Local Storage → `esfera_token`),
`curl -i -X POST -H "Authorization: Bearer SEU_TOKEN" http://<servidor>:3000/api/auth/setup-totp` responde 403.
Como owner, em Configurações → Segurança, o Google Authenticator continua configurável.

**Pendente:** o pedido foi admin **e** owner (o auditor sugeria só owner). Com isso, um admin ainda pode trocar
o TOTP e redefinir a senha de outro admin, o que já é possível hoje via `PUT /api/users` (INFO-2 do auditor).
Sobrescrever um TOTP ativo não exige o código atual. Não foi pedido.

## 7. Contador global do `/recover` (`f58b87f`)

**Confirmado:** o limite por usuário do `/recover` era contornado trocando o `username`, e só o limite por IP
(20) segurava. O segredo TOTP é um só para o sistema.

**O que mudou:** além dos contadores de antes, uma chave global `recover:global`. **10 falhas em 15 min, de
quaisquer usuários ou IPs, bloqueiam o `/recover` para todos por 15 min** (429). Sucesso não zera o global nem o
contador de outros usuários. O login normal não é afetado.

**Testes:** 10 falhas com usernames diferentes bloqueiam, inclusive quem tem o código certo; após 15 min volta;
9 falhas não bloqueiam; falhas fora da janela não contam; sucesso de um admin não zera o global nem o contador de
outro admin.

**Como conferir:** na tela "Esqueci a senha", erre o código 10 vezes (pode variar o usuário). A 11ª tentativa,
mesmo com o código certo, mostra "Muitas tentativas sem sucesso...". Reiniciar o serviço também libera.

**Efeito colateral (para o dono saber):** alguém na rede pode, de propósito, travar a recuperação de senha por 15
min com 10 códigos errados. Está aceito no pedido: `/recover` é raro e o reinício libera.

## 8. Limite por usuário+IP, global por usuário e nome exato (`14f7ca9`)

**Confirmado:** 5 falhas contra o **nome** de um usuário, vindas de qualquer máquina, travavam esse usuário para
todos. O `toLowerCase` juntava `FUNC2` e `func2` no mesmo contador, embora a busca no banco seja exata.

**O que mudou (login e recover, `server/routes/auth.js`):**
- **5 falhas por usuário+IP** em 15 min bloqueiam só essa combinação (limite principal).
- **30 falhas por usuário**, de qualquer IP, em 15 min bloqueiam o usuário (contra ataque distribuído).
- **20 falhas por IP**, como estava.
- Nome de usuário **exatamente como enviado** (sem `toLowerCase`).
- Login com sucesso zera o contador usuário+IP. O global por usuário não é zerado (senão um login legítimo
  "daria" novas tentativas a um atacante distribuído). Ele vence sozinho em 15 min.

**Testes** (os pedidos saem de IPs diferentes do loopback, `127.0.x.y`, sem mexer no código de produção):
5 falhas de um IP contra `func2` não travam `func2` vindo de outro IP; 5 falhas do mesmo IP travam a combinação
(o mesmo IP entra com outro usuário) e liberam após 15 min; 30 falhas espalhadas em 10 IPs travam `func2` de
qualquer IP; 29 não travam; `FUNC2` e `func2` são contadores distintos; o limite de 20 por IP continua.

**Como conferir:** no computador A, erre a senha de um colega 5 vezes. No computador A ele fica bloqueado, mas no
computador B ele entra normalmente.

## 9. Tipos validados e erro sem stack trace (`561e157`)

**Confirmado:** `POST /api/auth/login {"username":["a","b"],...}` devolvia 500 com página HTML contendo stack
trace e caminhos da instalação (testado antes da correção).

**O que mudou:**
- `/login`: `username` e `password` têm que ser texto não vazio. Senão **400** "Informe usuário e senha.".
- `/recover`: `username`, `totpCode` e `newPassword` têm que ser texto não vazio. Senão **400** "Informe usuário,
  código do Google Authenticator e nova senha.".
- `server/index.js`, no fim: tratador final de erros. Erro interno vira **500 `{ "error": "Erro interno." }`**,
  sem stack trace (a pilha vai só para o console do servidor). Erros 4xx do próprio Express, como JSON
  malformado, mantêm o status e respondem `{ "error": "Requisição inválida." }`.

**Testes:** array, objeto, número, booleano, vazio e `null` em cada campo de `/login` e `/recover` dão 400 sem
stack; login válido segue funcionando. Erro forçado real: `POST /api/auth/change-password` com `currentPassword`
numérico faz o bcrypt lançar exceção, e a resposta é só `{"error":"Erro interno."}`. JSON malformado dá 400 sem
stack.

**Como conferir:**
`curl -i -X POST -H "Content-Type: application/json" -d "{\"username\":[1,2],\"password\":\"x\"}" http://<servidor>:3000/api/auth/login`
responde 400 com `{"error":"Informe usuário e senha."}`, sem HTML.

**Pendente:** várias rotas ainda devolvem `err.message` cru nos `catch` (o auditor contou 38). É vazamento menor,
não foi pedido. Também não defini `NODE_ENV=production` no `iniciar.bat` (o tratador novo já cobre a pilha).

## 10. Download: links simbólicos e `path.relative` (`503a58f`)

**Confirmado:** um link simbólico dentro da pasta de documentos apontando para fora era seguido (o teste baixou
um arquivo de fora antes da correção). Com `docs_path` na raiz da unidade (`D:\`), o prefixo virava `D:\\` e
**todo** download dava 400 (confirmado com `path.win32`).

**O que mudou (`server/routes/documents.js`):**
- Nova função `dentroDaPasta(base, alvo)`, que usa `path.relative` e rejeita relativo vazio, que comece com `..`
  ou que seja absoluto (outra unidade).
- A base passa por `fs.realpathSync`. O alvo é checado antes (pelo nome) e depois de resolver links
  (`fs.realpathSync`). Só então baixa o arquivo real.
- Pasta de documentos inexistente dá 404 (antes dava 500 com o caminho na mensagem).

**Testes:** link para arquivo de fora dá 400 sem vazar; link para pasta de fora não serve nada; link para dentro
baixa; link quebrado dá 404; pasta de documentos configurada por um link continua funcionando; pasta inexistente
dá 404 sem expor caminho. Com `path.win32`: raiz `D:\` aceita `D:\Contrato.docx` e recusa `E:\`; letra de unidade
e pasta sem diferenciar maiúsculas; `documentos2` não passa por `documentos`; UNC `\\servidor\docs`. Também
testado com `path.posix`.

**Como conferir:** baixar documentos pela tela continua igual. Se `docs_path` for uma raiz (ex.: `D:\`), os
downloads passam a funcionar.

**Observações:**
- Nomes de arquivo que **começam** com `..` (ex.: `..rascunho.docx`) são recusados, conforme a regra pedida.
  Os geradores do sistema nunca criam nomes assim.
- **Não rodou em Windows.** Junções e links do Windows, pastas em compartilhamento e unidades mapeadas foram
  cobertos só pela lógica com `path.win32`. Vale o teste no servidor sugerido pelo auditor, numa cópia do projeto.
- **Testes de link no Windows (ajuste da rodada 3):** os testes com link simbólico de **arquivo** são ignorados
  (aparecem como *skipped*) no Windows sem privilégio de administrador, que nega a criação com `EPERM`. A
  **junção de pasta** (`'junction'` no Windows, link de pasta no Linux), que não exige privilégio, é testada nos
  dois sistemas e também exercita o `realpathSync`. Os testes que não dependem de link ficam fora desse preparo
  e passam em qualquer sistema.

## Rodada 2: o que o dono precisa fazer ao subir

- Só **reiniciar o serviço**. O frontend não mudou nesta rodada, mas se a Rodada 1 ainda não foi publicada,
  valem os passos dela (recompilar e reiniciar).
- Sem variáveis, dependências ou mudanças no banco. Os logins existentes continuam válidos.
- Muda para o usuário: funcionário não configura mais o Google Authenticator (a tela já não mostrava); 10 códigos
  errados na recuperação travam a recuperação de todos por 15 min; errar a senha 5 vezes trava só naquele
  computador.

## Registrado para o dono decidir (não feito)

- **SEC-6:** `GET /api/settings` filtra por lista negra (regex no nome). Uma chave futura com nome fora do padrão
  sairia para qualquer logado. Sugestão do auditor: lista branca.
- **SEC-7:** a limpeza do mapa de tentativas percorre o mapa inteiro a cada falha acima de 10 mil entradas.
  Sugestão: limpar por tempo.
- INFO-1 (token completo na URL de download), INFO-2 (admin pode virar owner) e INFO-3 (senhas WP dos clientes e
  `/settings/paths`), como no relatório do auditor.
