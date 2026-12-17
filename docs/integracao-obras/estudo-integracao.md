# Estudo: colocar o Esfera Obras dentro do GerenciadorEsfera

Data: 17/12/2026. Base: leitura do código do repositório GerenciadorEsfera (commit `e1dcd84`) e do Esfera Obras (`main`, commit `f90527f`). Nada foi alterado em nenhum dos dois, e nenhum teste foi feito no servidor da Esfera.

## 1. Resumo

1. **Antes de integrar, há falhas graves de segurança no GerenciadorEsfera**, que já está no servidor. Duas delas permitem que qualquer pessoa, ou qualquer funcionário logado, chegue ao banco e às senhas de integração (seção 3). Isso vem antes de tudo.
2. **Não recomendo reescrever o Esfera Obras em Node** para "entrar" no Gerenciador. Ele tem leitura de notas por IA, bot, fechamentos, PDFs e cerca de 860 testes; o Gerenciador não tem nenhum teste.
3. **Recomendo integrar em fases, mantendo os dois programas**: primeiro um login único e um item "Obras" no menu; depois o cadastro de clientes compartilhado e a aba "Obras" dentro do cliente; por fim, uma tela inicial única. Cada fase entrega algo usável.

## 2. Os dois sistemas lado a lado

| | GerenciadorEsfera | Esfera Obras |
|---|---|---|
| Para quê | Escritório de arquitetura: clientes, projetos (Trello), documentos Word, horas, aniversários, WordPress/ArqDrive | Gestão financeira das obras: lançamentos, conferência, fechamento mensal, honorários, notas lidas por IA, bot do Telegram |
| Tecnologia | Node + Express + React/Vite/Tailwind, SQLite (`better-sqlite3`) | Python + Flask (waitress) + SQLite, telas em HTML, PyInstaller |
| Login | JWT guardado no navegador; perfis owner, admin, employee | Sessão por cookie com proteção CSRF; perfis admin, engenheiro; senha provisória com troca obrigatória |
| Clientes | `clients`: nome em maiúsculas, CPF/CNPJ, e-mail, telefone, dois endereços, lote, quadra, aniversário | `clientes`: nome, CPF/CNPJ, telefone, e-mail (poucos campos) |
| Obras | não existe (só "projetos" ligados a cartões do Trello) | `obras`: ref, título, cliente, engenheiro, lote, quadra, honorários |
| Hospedagem | já no servidor da Esfera | hoje no seu PC (`C:\EsferaObras`, porta 8765, tarefa agendada) |
| Testes | nenhum | 859 testes |
| Backup | não encontrei | automático diário, com verificação |

Pontos em comum: SQLite nos dois, clientes, usuários e telefone/WhatsApp.

## 3. Segurança do GerenciadorEsfera (urgente)

Cada item abaixo foi lido no código. O item 1 eu reproduzi numa **cópia local** com a mesma lógica; não testei no servidor da Esfera.

1. **Download de arquivos sem login e sem limite de pasta** (`server/index.js:68-78`). A rota `/api/docs/download/:filename` é pública e junta o nome recebido ao caminho dos documentos sem barrar `..`. Na cópia local, `/api/docs/download/..%2Fsegredo.txt` devolveu um arquivo de fora da pasta. No servidor, quem souber o caminho pode baixar `esfera.db` (clientes, hashes de senha, chave de assinatura dos logins, tokens do Trello e do WordPress), o `.env` e os templates. **Crítico.**
2. **Qualquer usuário logado lê todos os segredos** (`server/routes/settings.js`, `GET /`). O código monta uma versão "segura" e depois devolve a original (`res.json(settings)`), com `jwt_secret`, token do Trello, senha de aplicativo do WordPress e segredo do Google Authenticator. Com o `jwt_secret`, um funcionário consegue gerar um login de Owner. **Crítico.**
3. **O perfil vem de dentro do token** (`server/middleware/auth.js:13-14`). Mudar o perfil ou desativar alguém só vale quando o token expira (8 h, ou 30 dias em "lembrar de mim"). O "usuário inativo" só é checado na tela de verificação, não nas rotas da API.
4. **Perfis não são aplicados** (`server/routes/clients.js`). O README diz que funcionário só lê clientes, mas qualquer usuário logado cria, altera e exclui clientes. Um admin também pode criar outro Owner (`routes/users.js`), e a resposta de `PUT /api/users/:id` devolve o `password_hash`.
5. **Recuperação por Google Authenticator sem limite de tentativas** (`routes/auth.js:125`). `/recover` aceita tentativas ilimitadas do código de 6 dígitos, e `/login` também não tem limite. Além disso, qualquer usuário logado pode ligar ou **remover** o autenticador (`setup-totp`, `remove-totp`), que é um só para o sistema inteiro.
6. **Outros:** CORS aberto a qualquer origem (`server/index.js:23`); login guardado no `localStorage` e enviado na URL do SSE (aparece em logs); senha mínima de 4 caracteres; senha temporária de funcionário sem troca obrigatória; senhas de integração em texto puro no banco; sem HTTPS próprio.

**O que fazer já** (pequeno, mas mexe num sistema em produção):
- Barrar o `..` no download e exigir login (ou usar o id do documento em vez do nome).
- Devolver em `GET /api/settings` só o que a tela precisa, sem segredos.
- Conferir o perfil e o "ativo" no banco a cada pedido.
- Aplicar os perfis nas rotas de clientes, usuários e autenticador.
- Limitar tentativas de login e de recuperação.
- **Depois da correção, trocar** o `jwt_secret` (isso desloga todos), a senha de aplicativo do WordPress, o token do Trello e o autenticador, porque podem já ter sido lidos.
- Olhar os registros do servidor por pedidos com `/api/docs/download/` e `%2F`, `%5C` ou `..`, para saber se houve acesso.

Ainda não sei se o Gerenciador está aberto na internet ou só na rede interna; isso define a gravidade real (pergunta 1 na seção 7).

## 4. Opções de integração

| | O que é | Prós | Contras |
|---|---|---|---|
| **A. Reescrever o Esfera Obras dentro do Gerenciador** | Refazer tudo em Node/React | uma só base de código | meses de trabalho; perde os testes, a leitura por IA, os PDFs e o bot já validados; alto risco de erro em dinheiro |
| **B. Dois programas, um "portal"** (recomendada) | Cada um continua com seu banco e sua tecnologia, ligados por login único, menu e uma API entre eles | rápida, segura, reaproveita tudo; dá para evoluir por etapas | duas tecnologias no servidor; é preciso manter a ligação |
| **C. Gerenciador como única tela** | O Esfera Obras vira só API, e as telas de obras são refeitas em React | experiência totalmente única | trabalho grande; só vale depois que B estiver funcionando e se fizer falta |
| D. Um banco só | Os dois programas no mesmo SQLite | — | não recomendo: duas linguagens escrevendo no mesmo arquivo |

Caminho sugerido: **B agora, C só se a necessidade aparecer**.

## 5. Plano proposto (opção B)

**Fase 0: segurança e base** (pré-requisito)
- Corrigir os itens da seção 3.
- Criar testes automatizados para as rotas e perfis.
- Backup diário do `esfera.db` com cópia fora do servidor.
- Rodar como serviço que reinicia sozinho, com registros em arquivo.

**Fase 1: portal com login único**
- Instalar o Esfera Obras no servidor da Esfera, em endereço próprio (por exemplo `obras.<domínio da Esfera>`), com HTTPS por um servidor intermediário (Caddy ou IIS). Um endereço próprio evita mexer nos caminhos internos das telas do Esfera Obras.
- Item **Obras** no menu do Gerenciador. O clique gera um bilhete assinado e de curta duração (cerca de 1 minuto) para o Esfera Obras, que valida a assinatura, identifica o usuário e abre a sessão dele. Sem digitar senha de novo.
- Dois perfis do Gerenciador (owner e admin) viram administrador no Esfera Obras. Engenheiros continuam com login próprio, porque têm Telegram e chave de IA.
- Mesmo visual: o Esfera Obras já usa o logo e o vinho; falta levar a paleta ao Gerenciador.

**Fase 2: clientes e obras conversando**
- O Gerenciador é o dono do cadastro de clientes. Ao criar ou editar um cliente, ele avisa o Esfera Obras, que guarda a ligação (novo campo com o id do cliente no Gerenciador).
- Na ficha do cliente, nova aba **Obras**: lista de obras, gasto no mês e no total, honorários e último fechamento, só leitura, vindos da API do Esfera Obras.
- No Esfera Obras, a escolha do cliente passa a vir dessa lista, e o cadastro duplicado deixa de existir.

**Fase 3: visão única**
- Tela inicial do Gerenciador com alertas de obras (pendências de conferência, fechamento atrasado, chave de IA faltando).
- Contratos e documentos Word usando dados da obra.
- Decidir se vale a opção C para telas específicas.

Cada fase termina com teste, revisão por agente e conferência com você antes de ir para o servidor, como fizemos nas últimas entregas.

## 6. Melhorias sugeridas para o GerenciadorEsfera (além da segurança)

- **Testes:** criar uma base de testes (por exemplo `node:test`), começando pelas rotas de login, perfis, documentos e horas.
- **Banco:** migrações numeradas em vez de `ALTER TABLE` condicional em `createTables()`; validar dados de entrada (CPF/CNPJ, e-mail, datas).
- **Auditoria:** registrar quem criou, alterou ou excluiu clientes, documentos e apontamentos. Hoje a exclusão de um cliente apaga projetos, documentos e horas em cascata, sem volta.
- **Exclusão segura:** exigir confirmação e preferir "arquivar" a apagar.
- **Operação:** versão do Node fixada, `/saude` para monitorar, atualização por script (hoje `instalar.bat` apaga `node_modules` e recria), e aviso quando o Trello ou o WordPress deixarem de responder.
- **Horas:** hoje o apontamento não distingue custo interno de obra; na fase 2, ligar horas ao cliente já mostra o esforço por obra.
- **Interface:** ícones em emoji e uma única paleta azul; alinhar com o logo e a paleta vinho; telas com 20 a 28 KB cada (`ClientDetail`, `HoursPage`, `DocumentsPage`) merecem ser divididas.
- **Documentação:** o README fala em login `admin` / `admin123`, que o código não cria (o primeiro acesso é pela tela de configuração inicial); `package.json` tem texto com acento corrompido.
- **Aniversários e WhatsApp:** já existem; vale um modelo de mensagem editável e registro de quem foi cumprimentado.
- **Trello:** o monitoramento por consulta a cada 60 s funciona, mas perde eventos se o servidor ficar parado; guardar o estado no banco evita isso.

## 7. O que preciso saber para fechar o plano

1. O Gerenciador está acessível pela **internet** ou só pela rede interna? Qual é o endereço?
2. O servidor da Esfera é **Windows**? Como o Gerenciador roda lá hoje (janela do `iniciar.bat`, serviço, outra forma)? Quem faz o acesso e as atualizações?
3. O Esfera Obras deve ir para o mesmo servidor? O Telegram e a leitura de notas passariam a rodar lá (hoje rodam no seu PC).
4. Quem vai usar o quê: engenheiros e funcionários só do Gerenciador, só do Esfera Obras, ou os dois?
5. Um mesmo cliente do Gerenciador pode ter várias obras? (O cadastro do Gerenciador tem um endereço de obra, um lote e uma quadra por cliente; o Esfera Obras já permite várias obras por cliente.)
6. Posso corrigir a segurança primeiro (fase 0)? Tudo que eu alterar no Gerenciador vai por uma branch e só vai para o servidor com a sua aprovação.

## 8. Decisões do Mario (17/12/2026)

- **Ligação entre os sistemas:** botão/item "Obras" dentro do Gerenciador que leva ao programa de obras. Quem vê e usa o botão é controlado pelo **administrador** (permissão por usuário). O Esfera Obras também confere a permissão por conta própria, não só esconde o botão.
- **Clientes:** o cadastro de clientes fica no **Gerenciador**. Os clientes que hoje estão no Esfera Obras serão ligados aos cadastros do Gerenciador (os que já fizeram projeto com o escritório); quem não fez projeto é cadastrado no Gerenciador com a opção "tem obra". Migração com conferência manual, sem fusão automática.
- **Obras por cliente:** **um cliente pode ter várias obras** (clientes construtores: obra em 2026 e outra casa no futuro). A obra aponta para o cliente; o perfil do cliente no Gerenciador lista todas as suas obras.
- **Quem usa o quê:** decidido pelo administrador, na tela de usuários.

### Correções de segurança acordadas (17/12/2026)
- **Download de documentos:** a rota pública existia por causa da geração automática de contrato, que não será mais usada (os contratos e documentos de obra são feitos à mão pelos funcionários). Passa a exigir login e a ficar presa à pasta de documentos (ou é desativada).
- **Configurações:** nunca devolver segredos (chave interna, Trello, WordPress, TOTP) a ninguém além do que for estritamente necessário.
- **Permissões:** conferir papel e "ativo" no banco a cada requisição, não só no login.
- **Clientes:** funcionário comum não apaga cliente. Administrador criar dono: **fica como está por enquanto**.
- **Senhas:** mínimo de 4 caracteres **fica**. Adicionar **limite de tentativas de login**.
