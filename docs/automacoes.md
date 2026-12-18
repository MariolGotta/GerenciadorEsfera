# Automações para o GerenciadorEsfera: reunião por voz, e-mail, WhatsApp e outras

Data: 17/12/2026. Base: o código do GerenciadorEsfera (commit `e1dcd84`) e pesquisa nas páginas oficiais da Amazon e da Meta. Nada foi implementado.

## 1. A ideia central: a IA propõe, uma pessoa confirma, o sistema registra

As três automações pedidas (e-mail da ata, WhatsApp, avisos) seguem o mesmo molde, e vale construí-lo uma vez só:

1. O sistema ou a IA **prepara** a ação (um e-mail, uma mensagem, um cartão do Trello).
2. Ela fica numa **fila de aprovação** dentro do Gerenciador, com o texto completo, o destinatário e o motivo.
3. Uma pessoa lê, ajusta se quiser e clica **"Deseja realmente enviar? Sim / Não"**.
4. Só com o "Sim" o sistema executa, e grava **quem aprovou, quando e o que foi enviado**.

Isso resolve o seu pedido de confirmação antes do envio e também dá histórico. Esse módulo é a **primeira peça** do plano.

## 2. Reunião: "Alexa, vou começar uma reunião"

### O que a Alexa consegue e o que não consegue

- **Não consegue gravar o áudio da reunião para o seu sistema.** Não encontrei, na documentação da Amazon, nenhuma forma de uma skill (programa próprio) receber o áudio bruto do microfone. A skill recebe só o que a Alexa entendeu (texto), e a Alexa controla quando o microfone abre. Não achei uma frase da Amazon dizendo "nunca", então vale confirmar nas regras do Alexa Skills Kit antes de apostar nisso. O acesso a áudio bruto existe para fabricantes que criam o próprio aparelho com o Alexa Voice Service.
- **Consegue ser o gatilho por voz.** Uma skill própria pode entender "Alexa, peça ao Gerenciador para iniciar a reunião com o cliente tal" e avisar o seu servidor.

### Como fica, na prática

- **Quem grava:** um computador ou tablet na sala de reunião, com um microfone de conferência USB, abrindo uma página do Gerenciador. Ele grava, e a Alexa só dá a partida e a parada por voz (ou a pessoa clica no botão da tela).
- **Quem transcreve:** um serviço de voz para texto. Pode ser na nuvem (cobrado por minuto de áudio) ou um modelo que roda no próprio servidor, o que mantém o áudio dentro da Esfera, mas exige uma máquina com força e fica mais lento sem placa de vídeo. O Claude resume e organiza **o texto**; ele não faz a transcrição do áudio.
- **O que sai:** ata com resumo, decisões, pendências com responsável e prazo, gerada no modelo Word da Esfera (o Gerenciador já preenche documentos `.docx`).
- **Envio:** a ata aparece na fila de aprovação, com os participantes já sugeridos (cliente e equipe, a partir do cadastro). A pessoa confere, ajusta, escolhe os destinatários e confirma. Nada sai sozinho.
- **Extras que se encaixam bem:** guardar a ata na pasta do cliente (o ArqDrive já existe), criar os cartões das pendências no Trello (com confirmação) e registrar a reunião na ficha do cliente.

### Pontos de atenção

1. **Rede interna x Alexa.** A nuvem da Amazon precisa alcançar a skill, e o Gerenciador está só na rede interna. A solução limpa é uma função pequena na nuvem que apenas recebe o comando e o repassa ao servidor, sem abrir o Gerenciador para a internet. O servidor busca o comando de dentro para fora. Existe também um gatilho nativo de rotinas da Alexa, mas a Amazon o libera só por permissão, então eu não contaria com ele.
2. **Aviso e consentimento (LGPD).** Gravar o cliente exige que ele saiba e concorde. Sugiro: aviso falado no início ("esta reunião está sendo gravada"), registro de que foi avisado, e **apagar o áudio depois da transcrição**, guardando só a ata.
3. **Qualidade.** Uma sala com várias pessoas falando junto atrapalha; identificar "quem disse o quê" é possível, mas erra mais. Por isso a ata passa pela revisão antes de sair.
4. **Dá para começar sem a Alexa.** Um botão "Iniciar reunião" na tela já entrega 90% do valor. A Alexa entra por último, como conforto. Uma skill em desenvolvimento costuma funcionar nos aparelhos da própria conta sem publicar na loja; confirmar na hora de fazer.

## 3. WhatsApp com confirmação antes de enviar

**É possível**, pela WhatsApp Business Platform (a API oficial da Meta). O Gerenciador hoje só abre o WhatsApp com o texto pronto (link `wa.me`) e a pessoa aperta enviar; a API envia de dentro do sistema e mostra se foi entregue e lido.

O que a Meta exige (conferir na página de preços, porque as regras e os valores mudam):
- Conta empresarial na Meta, com verificação do negócio, e um número de telefone cadastrado na plataforma.
- **Mensagens iniciadas pela empresa, fora da janela de 24 horas depois da última mensagem do cliente, só podem ser modelos (templates) aprovados pela Meta.** Parabéns de aniversário e avisos de projeto entram aqui. Texto livre só vale dentro das 24 horas.
- Cobrança por mensagem. Uma fonte de terceiros relata mudanças em 1º de outubro de 2026; não consegui confirmar na página da própria Meta, então precisa conferir antes de contar com o custo.
- O cliente deve ter **aceitado receber** mensagens (registrar isso no cadastro).

Quando vale a pena: com poucas mensagens por dia, o `wa.me` atual é grátis e suficiente, e só ganha a confirmação "Deseja enviar?". A API compensa quando houver volume, mensagens automáticas agendadas ou necessidade de saber se foi entregue.

Desenho com confirmação: o sistema monta a mensagem (modelo + dados do cliente) → fila de aprovação mostra o texto final e o destinatário → "Deseja realmente enviar? Sim / Não" → envia → grava o resultado (entregue, lido ou falhou).

## 4. Outras automações que se encaixam no que o Gerenciador já tem

Todas passam pela fila de aprovação.

| Ideia | Como funciona | Valor |
|---|---|---|
| **Aniversários** | Toda semana o sistema prepara a mensagem de cada aniversariante, com o nome e o tom da Esfera | já existe a lista; falta o texto e o envio |
| **Aviso de andamento** | Quando um cartão do Trello muda de lista (o sistema já detecta), sugere uma mensagem ao cliente: "seu projeto está em aprovação" | cliente informado sem esforço |
| **Projeto parado** | Cartão há X dias em "Aguardando" gera um lembrete ao cliente e à equipe | menos projetos esquecidos |
| **Contrato assinado** | Uma lista de passos prontos: pasta no ArqDrive, acesso do cliente no WordPress, documentos iniciais, mensagem de boas-vindas | hoje são vários cliques separados |
| **Resumo semanal para você** | E-mail ou mensagem com cartões parados, contratos sem assinatura, aniversários, horas lançadas e esquecidas | visão geral em 1 minuto |
| **Horas** | Lembrete a quem não lançou horas na semana; alerta quando um projeto passa do esforço previsto (exige um campo de horas previstas) | controle de rentabilidade |
| **Assistente de consulta** | Um chat dentro do Gerenciador, como o do Esfera Obras: "quantas horas gastamos no cliente X?", "quais clientes estão sem contrato?" | respostas rápidas, só leitura no começo |
| **Documentos lidos por IA** | Arquivo enviado pelo cliente é identificado (matrícula, planta, ART) e sugerido para a pasta certa | menos organização manual |
| **Esfera Obras** | Alertas de obra (conferência pendente, fechamento atrasado) na tela inicial | quando a integração chegar à fase 3 |

## 5. "Agentes de IA": como pensar

Os agentes do Scion que usamos aqui servem para **construir e revisar** o sistema. As automações acima, depois de prontas, rodam **dentro do próprio Gerenciador**: são funções com instruções para o Claude e uma lista fechada do que ele pode consultar ou propor. Isso é mais previsível e barato do que deixar um agente solto no servidor. Cada uma custa por uso na API, então vale começar com poucas e medir.

## 6. Ordem sugerida

1. **Segurança do Gerenciador** (já descrita no estudo anterior). A fila de aprovação depende de perfis e logins confiáveis.
2. **Fila de aprovação + e-mail** (envio por uma conta de e-mail da Esfera) + **WhatsApp pelo `wa.me`** com confirmação. Entrega o pedido de confirmação sem depender da Meta.
3. **Reunião sem Alexa**: botão na tela, gravação, transcrição, ata e e-mail aprovado. Piloto com uma sala.
4. ~~WhatsApp pela API da Meta~~ — **adiado (decisão do Mario, 17/12/2026)**: o volume é pequeno. Fica o botão `wa.me` com a pergunta "Deseja realmente enviar essa mensagem?", gravando quem aprovou, quando e o texto. Migrar para a API só se o volume crescer ou se quiserem envio automático.
5. ~~Alexa como gatilho por voz~~ — **descartada pelo Mario em 17/12/2026**. A reunião começa pelo botão "Iniciar reunião" na tela.
6. Demais automações da seção 4, uma por vez, conforme o uso real.

## 7. Decisões e informações que faltam

1. ~~Sala~~: resolvido (17/12/2026). A página de gravação deve funcionar **tanto em computador quanto em tablet**, cada um com microfone de conferência. Testar nos dois.
2. Transcrição: **decidido (17/12/2026)**. O **áudio bruto é enviado ao servidor da Esfera e fica salvo lá**, junto com o texto, no perfil do cliente. A transcrição roda **fora da nuvem**, num programa instalado no **computador de trabalho** (o que renderiza casas, provavelmente com placa de vídeo), que busca no servidor os áudios pendentes e devolve o texto. O tablet só grava e envia. Se esse computador estiver desligado, o servidor transcreve com o processador, mais devagar. **Guarda e acesso (decidido 17/12/2026):** o áudio fica guardado por **tempo indeterminado**, sempre disponível, e só quem tem perfil **administrador** (admin/dono) pode ouvi-lo. GPU do computador de trabalho: RTX 3060 ou 4060 (o Mario não sabe qual; confirmar a memória, 8 ou 12 GB, na instalação). Em aberto: o aviso/consentimento do cliente para guardar a gravação. Como a guarda é indefinida, o servidor da Esfera já tem backup (confirmado pelo Mario; o Mario confirmou que ele copia todo o C:, então cobre as gravações e o banco; basta manter tudo no C:) e o cliente pode pedir a exclusão (LGPD), então a tela de admin terá o botão "Excluir gravação" (aprovado pelo Mario), com registro de quem apagou e quando. O resumo continua indo ao Claude só como texto.
3. E-mail das atas: **a definir** pela Esfera (conta e responsável). Enquanto isso o envio fica configurável em Configurações, sem e-mail fixo no código.
4. ~~WhatsApp pela API da Meta~~: resolvido. Poucas mensagens por dia, então fica o botão com confirmação.
5. ~~O servidor é Windows ou Linux?~~ **Windows** (confirmado pelo Mario em 17/12/2026).

## Fontes

- [Alexa: áudio de longa duração com AudioPlayer (só reprodução)](https://developer.amazon.com/en-US/docs/alexa/custom-skills/use-long-form-audio.html)
- [Alexa Gadgets: entrada de voz numa skill (o microfone é controlado pela sessão)](https://developer.amazon.com/docs/alexa-gadgets-toolkit/receive-voice-input.html)
- [Alexa Voice Service: perguntas frequentes (acesso a áudio para fabricantes)](https://developer.amazon.com/docs/alexa-voice-service/faqs.html)
- [Alexa Routines: gatilhos personalizados (acesso restrito)](https://developer.amazon.com/en-US/docs/alexa/routines/get-started-custom-triggers-for-routines.html)
- [Meta: preços da WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
- [WATI: mudanças de preços previstas para outubro de 2026 (fonte de terceiros)](https://support.wati.io/en/articles/16954666-whatsapp-business-platform-api-pricing-changes-service-messages-and-click-to-message-ads)

## 8. E-mail das atas (17/12/2026)

Conta provável: `atas@esferarquitetura.com.br` (domínio próprio da Esfera, a confirmar). O Gerenciador precisa de uma tela em Configurações, só para administrador, com servidor SMTP, porta, usuário e senha. A senha fica guardada cifrada e nunca é mostrada de volta. Confirmar com quem hospeda o e-mail (Google, Microsoft, Locaweb etc.) se exige "senha de aplicativo" e configurar SPF/DKIM/DMARC no domínio para as atas não caírem no spam.

Observação (17/12/2026): o e-mail da Esfera parece ser **Microsoft** e o SPF/DKIM/DMARC provavelmente já estão configurados no servidor de e-mail; confirmar. Verificar também se a conta Microsoft permite envio por SMTP com senha ou se exige outro método (a Microsoft vem restringindo o envio com senha simples).

Decisão (17/12/2026): o envio das atas será por **SMTP** (confirmado pelo Mario). Ex-funcionário perde o acesso aos computadores e à VPN, então a falha do login que continua valendo depois do desligamento fica de baixo risco; a correção segue na lista por ser pequena e valer também para rebaixamento de perfil.

## Decisões de 18/12/2026 (reunião e ata)

- **Aviso de gravação:** ao clicar em "Iniciar reunião" abre uma janela com a pergunta "Os participantes foram avisados de que a reunião será gravada e guardada?" e uma caixa para marcar. A gravação só começa depois de marcada. O sistema registra quem confirmou e a hora, e a ata traz isso no rodapé. Não há frase falada obrigatória.
- **Modelo da ata:** o modelo padrão será montado por nós (cabeçalho, participantes, pauta e resumo, decisões, pendências com responsável e prazo, rodapé), para ajuste posterior. Qualquer ata antiga da Esfera ajuda a imitar o estilo.
- **Pedidos de alteração no projeto (regra do Mario):** toda vez que o cliente pedir para mudar algo no projeto, a ata precisa citar o que ele quis mudar e em que parte do projeto. Se depois a arquiteta disser que não deve mudar, a ata registra isso também: quem pediu, o quê, a resposta (aceita, recusada ou pendente) e quem decidiu. O resumo feito pelo Claude deve separar esses pedidos numa seção própria da ata, e a pessoa que revisa na fila de aprovação confere essa seção antes de enviar.
- **Chave do Claude e e-mail:** durante o desenvolvimento, o resumo e o e-mail são de mentira (sem custo e sem envio real). Na produção o Mario configura a chave e a conta `atas@` em Configurações.
- **PDF do projeto na reunião (decisão do Mario, 18/12/2026):** anexo **opcional**, escolhido na janela "Iniciar reunião" por um seletor de arquivo comum (a pessoa procura o PDF no computador ou na pasta de rede, por exemplo a planta que está no servidor). **Não** haverá ligação com a lista de documentos do cliente no Gerenciador, porque em várias reuniões o cliente ainda não tem arquivo cadastrado. Sem PDF, a ata sai normalmente. O PDF só serve de contexto para o resumo (nomes de ambientes e pranchas) e vai ao Claude junto com o texto; há um limite de tamanho por reunião para controlar o custo.
