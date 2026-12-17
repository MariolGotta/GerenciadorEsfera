# Instalar a correção de segurança no servidor do Gerenciador Esfera

Para quem administra o servidor (Windows). Tempo estimado: 10 a 15 minutos.
Versão a instalar: `main` do GitHub `MariolGotta/GerenciadorEsfera`, commit **1b93db7** ("Correções de segurança").

**O que muda para os usuários:** funcionário não apaga mais cliente; após 5 senhas erradas, espera 15 minutos;
quem for rebaixado ou desativado perde o acesso na hora; os campos de segredo em Configurações aparecem vazios
(vazio = manter o atual). Não há dependência nova, variável nova nem mudança no banco. Os logins atuais continuam válidos.

> **NÃO use o `instalar.bat`.** Ele apaga `node_modules` e `package-lock.json` e reinstala tudo. Aqui só é preciso
> atualizar o código, compilar a interface e reiniciar.

## Escolha um horário calmo
O sistema fica fora do ar por alguns minutos. Avise o pessoal antes.

## Passo a passo

1. **Faça uma cópia de segurança antes de mexer.**
   Copie a pasta inteira do Gerenciador para outro lugar (por exemplo `C:\Backup\Gerenciador-antes-seguranca`),
   incluindo o arquivo do banco de dados (`esfera.db`) e a pasta de documentos. O backup automático do servidor
   copia o C:, mas uma cópia feita na hora facilita voltar atrás.

2. **Pare o servidor.** Feche a janela do `iniciar.bat` (ou aperte Ctrl+C nela).

3. **Atualize o código.** Na pasta do Gerenciador, abra o Prompt de Comando ou PowerShell e rode:
   ```
   git status
   ```
   - Se aparecerem arquivos **modificados** (não apenas "não rastreados"), pare e fale com o Mario antes de seguir.
   - Se estiver tudo limpo, rode:
   ```
   git pull origin main
   ```
   Deve terminar com algo como `e1dcd84..1b93db7`. (Se a pasta do servidor **não** for um clone do Git, peça ao Mario
   um arquivo ZIP da versão nova e copie por cima, **sem apagar** `esfera.db`, a pasta de documentos nem os arquivos
   `.env`, `.db-path` e `.docs-path`, se existirem.)

4. **Compile a interface.** Dê dois cliques em `compilar.bat` e espere aparecer "Interface compilada!".
   **Este passo é obrigatório:** sem ele os downloads de documentos dão erro. Se aparecer "ERRO ao compilar", não
   inicie o servidor, anote a mensagem e fale com o Mario.

5. **Inicie o servidor.** Dê dois cliques em `iniciar.bat`. A janela deve mostrar "Servidor rodando em
   http://localhost:3000".

6. **Peça a todos que recarreguem a página** (Ctrl+F5).

## Conferência (5 minutos)

1. Entre como **administrador** e abra um cliente com documentos. Clique em baixar um documento: **deve baixar**.
2. Em Configurações, clique em **Salvar** sem mexer em nada, depois em "Testar" do Trello: **deve continuar funcionando**.
   Os campos de senha e token aparecem vazios; é o esperado.
3. Entre como **funcionário** e tente excluir um cliente: **deve aparecer** "Somente administradores podem excluir
   clientes" e o cliente continua na lista.
4. Numa janela anônima, sem entrar, abra `http://<endereço-do-servidor>:3000/api/docs/download/qualquer.docx`:
   **deve aparecer** `{"error":"Não autenticado."}`.

Se os quatro derem certo, está concluído.

## Se algo der errado: voltar à versão anterior

1. Feche a janela do `iniciar.bat`.
2. Na pasta do Gerenciador: `git checkout e1dcd84`
3. Rode o `compilar.bat` e depois o `iniciar.bat`.
4. Avise o Mario com a mensagem de erro que apareceu.

(Se a pasta não for um clone do Git, restaure a cópia feita no passo 1.)

## Observações

- Quem errar a senha 5 vezes fica bloqueado por 15 minutos. **Reiniciar o servidor (fechar e abrir o `iniciar.bat`)
  libera todos os bloqueios** na hora, se alguém ficar travado.
- Os testes automáticos do projeto (`npm test`) **não devem ser rodados na pasta do servidor**: use uma cópia.
- Itens que ficaram de fora desta correção, para decidir depois: senha da página do WordPress dos clientes visível à
  equipe; token na URL dos downloads; segredos em texto no banco; HTTPS; instalação do zero com banco vazio.
