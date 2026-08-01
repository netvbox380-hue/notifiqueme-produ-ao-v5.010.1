# Cirurgia de branding e agendamento — 2026-07-31

- Logo: upload continua sendo a única fonte de gravação da URL estável; salvar branding não reenvia a rota relativa.
- updateBranding preserva campos omitidos e não apaga mais a logo ao salvar outros dados.
- Mercado Pago: link aceita entrada com ou sem https://, é normalizado e validado com mensagem clara.
- Owner/Revenda: salvar branding também não reenvia a URL da logo.
- Agendamento: apenas apresentação visual foi reorganizada para o padrão de conversa usado em Mensagens.
- Destinatários no agendamento recolhem ao tocar fora, mantendo as seleções em chips removíveis.
- Payloads, mutations, queries, regras de destinatários, recorrência, prioridade, reações e isolamento foram preservados.
