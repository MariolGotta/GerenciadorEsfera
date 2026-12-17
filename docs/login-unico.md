# Login único: botão "Obras"

## Como funciona

1. O funcionário já está logado no Gerenciador e clica em **Obras** no menu lateral.
2. O Gerenciador gera um "ticket" que vale por **60 segundos** e só pode ser usado **uma vez**. Ele vai assinado com um
   segredo que só os dois sistemas conhecem.
3. O Esfera Obras abre numa nova aba, confere o ticket e entra com o usuário dele que foi indicado, sem pedir senha.

O botão só aparece para quem o administrador liberou. No Esfera Obras, a pessoa continua com o **perfil e as obras
do cadastro de lá**. O login único não cria usuário, não muda perfil e não muda senha.

## Como configurar (uma vez)

### 1. Gerar o segredo

No servidor, abra o Prompt de Comando na pasta do Gerenciador e rode:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Aparece um texto de 64 letras e números. **Esse é o segredo.** Copie. Não mande por e-mail nem por WhatsApp, e não
salve em arquivo solto.

Regras do Gerenciador: de 32 a 256 caracteres, **só letras sem acento, números, `-` e `_`**, com pelo menos 10
caracteres diferentes. Sem aspas, sem espaços e sem quebra de linha. Tem que ser **diferente** de qualquer outra senha do
sistema. O texto gerado pelo comando acima já segue essas regras: use sempre ele, sem inventar um segredo à mão.
Um segredo fora dessas regras é recusado na tela e, se vier da variável `OBRAS_SSO_SECRET`, desliga o login único.

### 2. Colar o MESMO segredo nos dois sistemas

- **Esfera Obras:** no arquivo `.env` da pasta de dados do Esfera Obras, acrescente uma linha
  `ESFERA_SSO_SEGREDO=<cole aqui o segredo>` e reinicie o Esfera Obras.
- **Gerenciador (recomendado):** no arquivo `.env` da pasta do Gerenciador (a mesma onde fica o `iniciar.bat`;
  se não existir, crie), acrescente uma linha `OBRAS_SSO_SECRET=<cole aqui o segredo>` e reinicie o Gerenciador.
  Em Configurações, o campo do segredo passa a mostrar **"Definido no servidor (variável OBRAS_SSO_SECRET)"** e
  não pode ser alterado pela tela. Se essa variável estiver preenchida, o segredo gravado no banco é ignorado.
- **Gerenciador (alternativa, pela tela):** entre como **Owner** → **Configurações** → quadro **Esfera Obras**:
  - **Endereço do Esfera Obras:** o endereço que se usa para abrir o Esfera Obras na rede, por exemplo
    `http://servidor:8765`. Só `http://` ou `https://`. A barra do fim é tirada automaticamente.
  - **Segredo do login único:** cole o segredo (só se você **não** usou a variável `OBRAS_SSO_SECRET`). Ele fica
    guardado no banco do Gerenciador (`esfera.db`).
  - Clique em **Salvar Configurações**. Depois de salvo, o campo do segredo aparece vazio com o texto
    "Configurado — deixe em branco para manter". Isso é normal: o segredo nunca é mostrado de novo.

Se o segredo for diferente nos dois lados, ninguém consegue entrar pelo botão.

> **Cuidado com o banco e os backups.** Se o segredo estiver gravado pela tela, quem tiver uma cópia do
> `esfera.db` (ou de um backup dele) consegue entrar no Esfera Obras como **qualquer** usuário, inclusive
> administrador. Trate o `esfera.db` e todos os backups como uma **senha de administrador do Esfera Obras**:
> guarde em local fechado e não deixe em pasta compartilhada. O ideal é usar a variável `OBRAS_SSO_SECRET`
> no `.env` (e não copiar esse `.env` junto com os backups).

### 3. Liberar cada pessoa

O usuário tem que **já existir e estar ativo no Esfera Obras**. Para cada pessoa:

1. No Esfera Obras, veja qual é o **login** dela.
2. No Gerenciador, como administrador: **Usuários** → **Editar** a pessoa → campo **"Login no Esfera Obras (vazio = sem
   acesso)"** → escreva o login de lá **exatamente igual** → **Salvar**.

Para tirar o acesso, apague esse campo e salve, ou desative a pessoa no Esfera Obras.

## Como conferir

1. Peça para a pessoa liberada **recarregar a página** do Gerenciador (F5). O item **Obras** aparece no menu.
2. Ela clica em **Obras**. Abre uma aba nova e o Esfera Obras entra direto, já logado com o usuário dela.
3. Uma pessoa **sem** login preenchido não vê o item **Obras**.
4. Registro: cada clique fica gravado no banco do Gerenciador, na tabela `obras_sso_log` (quem, qual login, data e
   hora, IP do computador). No Esfera Obras, cada entrada aceita ou recusada fica no log do aplicativo.

## Se der erro

| O que aparece | O que fazer |
|---|---|
| O item **Obras** não aparece | Confira em Configurações se o endereço e o segredo estão preenchidos, e em Usuários se a pessoa tem o login no Esfera Obras. Peça para ela apertar F5. |
| "O navegador bloqueou a nova aba" | Permita pop-ups para o endereço do Gerenciador no navegador e clique de novo. |
| "O acesso ao Esfera Obras não está configurado" | Falta o endereço ou o segredo, ou o segredo está fora das regras (por exemplo, com aspas ou espaços na variável `OBRAS_SSO_SECRET`). Gere outro com o comando do guia. |
| "Seu usuário não tem acesso ao Esfera Obras" | O campo "Login no Esfera Obras" da pessoa está vazio. Um administrador precisa preencher. |
| A aba abre, mas aparece "Seu usuário não está liberado no Esfera Obras" | O login escrito no Gerenciador não existe no Esfera Obras, está diferente (maiúsculas, pontos) ou o usuário está inativo lá. |
| A aba abre com erro de ticket ou pede senha | Os segredos estão diferentes nos dois lados, ou o relógio de um dos servidores está errado (o ticket vale 60 s). Cole o segredo de novo nos dois lados e reinicie o Esfera Obras. |
| A aba não abre página nenhuma | O endereço do Esfera Obras está errado ou ele está desligado. Teste o endereço direto no navegador. |

**Suspeita de vazamento do segredo:** gere um novo (passo 1) e troque nos dois lados. Os tickets antigos deixam de
valer na hora.

**Desligar o login único:** apague o segredo do `.env` do Esfera Obras e reinicie, e limpe o endereço em
Configurações do Gerenciador. O botão some e o Esfera Obras deixa de aceitar tickets. O login normal com senha
continua funcionando.
