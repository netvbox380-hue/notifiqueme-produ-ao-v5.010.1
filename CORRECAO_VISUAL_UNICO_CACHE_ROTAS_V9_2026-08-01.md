# Correção visual único — v9

- Um único shell visual (`MessageComposerLayout`) é usado por envio e agendamento.
- Compositores permanecem em tela cheia também no desktop, evitando o modal visual antigo.
- `/messages`, `/conversations` e `/schedule` são os caminhos oficiais.
- `/notifications` redireciona para `/messages`; `/admin-messages` redireciona para `/conversations`.
- Service Worker v13 usa rede primeiro para navegação e só usa `index.html` armazenado quando offline.
- Assets Vite com hash continuam seguros em cache.
- Nenhuma mutation, query, payload, AWS/S3, push, destinatário, modelo, isolamento ou regra de negócio foi alterada.
