# Cirurgia v8 — modelos e atualização visual da logo

## Integração de modelos
- Botão compacto **Modelos** restaurado no cabeçalho de **Enviar mensagem**.
- Botão compacto **Modelos** restaurado no cabeçalho de **Agendar mensagem**.
- As duas telas usam o endpoint existente `marketing.list`; nenhum router, schema ou regra de negócio foi alterado.
- Busca por título, texto, segmento, categoria e biblioteca.
- Ao selecionar, preenche título, conteúdo e segmento de reação, mantendo tudo editável.
- O painel recolhe ao aplicar um modelo, tocar fora ou interagir com outra área.

## Logo do branding
- A URL estável da logo recebe um parâmetro de revisão apenas na visualização (`?v=...`).
- Após upload, a imagem recebe uma chave/URL nova e é recarregada imediatamente, sem mostrar a versão antiga do cache do navegador/CDN.
- O valor persistido no banco continua sendo a URL estável original.
- O mesmo refresh visual foi aplicado à gestão de branding pelo Owner.

## Preservado
- Envio, agendamento, destinatários, AWS/S3, banco, push, isolamento, branding persistido, Mercado Pago, Indique e Ganhe e Segurança de Dispositivos.
