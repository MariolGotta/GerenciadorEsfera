# Fila de aprovação de e-mails

E-mails preparados por outros recursos entram na fila. Em **Aprovações**, abra o item, confira destinatários, assunto, texto, eventual conteúdo HTML e anexos. Clique em **Aprovar e enviar** e confira novamente antes de escolher **Sim, enviar**. Para não enviar, escolha **Rejeitar** e, se quiser, escreva o motivo. A decisão, a pessoa e os horários ficam registrados. Um item já decidido não é enviado novamente.

Em **Configurações → E-mail de envio (SMTP)**, um administrador informa servidor, porta, se a conexão é segura, usuário, senha e endereço remetente. Salve antes de testar. A senha não é mostrada novamente; deixe-a vazia para mantê-la. Em **Quem pode aprovar**, escolha administradores ou todos os funcionários; o padrão é somente administradores. Para testar a configuração, informe um endereço e clique em **Enviar e-mail de teste**. Esse botão envia a mensagem de teste diretamente ao endereço informado.

Se aparecer **Configure o e-mail em Configurações**, preencha todos os campos. Se um envio falhar, o item fica com status de erro; confira a configuração e prepare um novo item depois de verificar se a mensagem anterior chegou, pois pode haver incerteza em uma falha de comunicação.

## Atualizar o servidor

Depois que o responsável juntar as alterações, no servidor execute `git pull`, `npm install` e `compilar.bat`. Reinicie `iniciar.bat` e aperte F5 nos navegadores. O `npm install` é necessário para instalar a dependência de e-mail.

## Se o envio for interrompido

Se o programa parar durante um envio, o item pode aparecer como **incerto** após dois minutos. Antes de reenviar, confira a caixa de enviados da conta e confirme se o cliente já recebeu: o sistema não reenvia sozinho. Para tentar novamente, abra o item e confirme **Reenviar e-mail**. A pessoa e o horário do reenvio ficam registrados. Itens com erro também podem ser reenviados após conferência.

Por padrão, cada e-mail da fila recebe uma cópia oculta para o endereço remetente. Um administrador pode desligar essa cópia em Configurações. O e-mail de teste não recebe essa cópia automática. A caixa do remetente também deve ser acompanhada para identificar eventuais mensagens de devolução.
