# Segurança de dispositivos — validação de integração

Base: `notifiqueme-gpt-compatibilidade-ios-indique-ganhe-v1`

A funcionalidade de segurança de dispositivos do projeto de referência foi comparada antes de qualquer sobrescrita. Os módulos centrais já estavam presentes nesta base e eram idênticos ao projeto anterior, portanto foram preservados para evitar regressões.

## Cadeia validada

- Perfis protegidos: `admin`, `reseller`, `owner`.
- Usuário comum (`role=user`) continua sem exigência de aparelho confiável.
- Login administrativo verifica cookie `nm_trusted_device`.
- Aparelho desconhecido gera challenge JWT temporário de 10 minutos.
- Primeira ativação gera chave de autorização e armazena apenas hash.
- Chave errada acumula tentativas e bloqueia após 5 falhas por 30 minutos.
- Endpoint de autorização possui rate limit.
- Dispositivo autorizado recebe token aleatório; somente SHA-256 do token é salvo no banco.
- Cookie do dispositivo é HttpOnly e Secure em produção.
- `protectedProcedure` revalida o dispositivo em todas as chamadas autenticadas de admin/revenda/owner.
- Revogação individual e revogação total são suportadas.
- Regeneração de chave pode opcionalmente revogar todos os dispositivos.
- Eventos de segurança são registrados.
- Rota `/security` e item de menu `Segurança` estão presentes.
- Tabelas `admin_security`, `trusted_devices` e `security_events` estão declaradas no schema e criadas pelo `ensureSchema`.
- Router `security` está registrado no router principal.

## Compatibilidade preservada

A funcionalidade `Indique e Ganhe` permanece registrada e não foi substituída. Nenhum arquivo de referrals foi removido ou sobrescrito.

## Observação de build local

A tentativa de executar o build local encontrou `vite: not found` porque o `node_modules` incluído no ZIP não contém os binários necessários neste ambiente. Isso não indica erro de TypeScript da integração; o build deverá ser validado normalmente pelo pipeline do Render com `npm ci && npm run build`.
