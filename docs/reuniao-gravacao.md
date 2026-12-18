# Gravação de reuniões

Em **Reuniões**, clique em **Iniciar reunião**. Escolha o cliente e o título se desejar; também pode anexar um PDF de até 30 MB. Avise todos os participantes de que o áudio será gravado e guardado e marque a confirmação. A gravação começa depois de permitir o uso do microfone no navegador.

Durante a reunião, confira o indicador do microfone e a quantidade de pedaços pendentes. Mantenha a página aberta e o aparelho ligado. Ao terminar, clique em **Finalizar reunião**, confirme e espere todos os pedaços serem enviados. Se a rede cair, a página tenta novamente. Os pedaços são guardados no navegador a cada cinco segundos antes do envio. Se o tablet desligar, abra novamente Reuniões no mesmo aparelho e usuário e escolha enviar o que falta. Em condições normais, pode ser perdido o trecho de até cinco segundos que ainda estava sendo gravado. Falta de espaço, falha do aparelho ou atraso do navegador pode aumentar essa perda. Não limpe os dados do navegador antes de recuperar; se a reunião já tiver sido finalizada, avise um administrador e mantenha os pedaços guardados. Uma reunião sem novos pedaços por 12 horas é finalizada automaticamente ao abrir a lista. O limite é quatro horas ou 2 GB por reunião.

O áudio e o PDF ficam guardados no servidor, sem prazo automático de exclusão. Somente administradores podem ouvir ou excluir o áudio. A exclusão é definitiva e registra quem a fez e quando; a reunião continua na lista. O PDF pode ser aberto por administradores ou pela pessoa que iniciou a reunião. Transcrição e ata ainda não estão disponíveis.

## Microfone e acesso pela rede

O navegador exige uma página segura para liberar o microfone. `localhost` funciona no próprio servidor, mas `http://nome-do-servidor` normalmente não funciona no computador ou tablet da sala. As opções são configurar HTTPS com certificado interno confiável ou, no Chrome/Edge da sala, liberar o endereço pela opção `unsafely-treat-insecure-origin-as-secure`. A segunda opção reduz a proteção da conexão e deve ser feita somente no aparelho e endereço necessários. Esta atualização não configura HTTPS.

## Atualizar o servidor

Depois que o responsável juntar as alterações, no servidor execute `git pull`, `npm install` e `compilar.bat`. Reinicie `iniciar.bat` e aperte F5 nos navegadores. Garanta espaço suficiente na pasta de documentos e inclua-a nas cópias de segurança.
