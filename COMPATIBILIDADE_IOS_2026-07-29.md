# Compatibilidade iOS/Safari — 29/07/2026

Correções aplicadas sobre o ZIP `notifiqueme-logos-central-marketing`:

- Removida a gravação em `localStorage` de dentro do `useMemo` do hook de autenticação.
- A persistência de usuário passou para `useEffect` e usa acesso defensivo ao Web Storage.
- Criado `client/src/lib/safeStorage.ts` para impedir que `SecurityError` ou `QuotaExceededError` do Safari derrubem o React.
- O tema passou a usar o armazenamento defensivo.
- A geração do identificador de diagnóstico passou a usar `globalThis.crypto`, com fallback.
- O ErrorBoundary agora apresenta mensagem em português e orientação de recuperação.
- Adicionado `viewport-fit=cover` para instalação PWA e áreas seguras do iPhone.

## Causa provável do erro pós-login

O código anterior executava `localStorage.setItem()` durante a renderização (`useMemo`) e sem tratamento. No Safari/iOS, Web Storage pode lançar exceção em modo privado, WebView, restauração de sessão, restrição de privacidade ou quota. Uma exceção nesse ponto interrompia a montagem do painel imediatamente após o login.

## Validação

O `npm ci` não pôde concluir neste ambiente porque o espelho interno não possui o pacote `netlify-cli@21.5.0`. Por isso, `npm run check`, `npm test` e `npm run build` devem ser executados no ambiente de desenvolvimento ou no Render antes da publicação.
