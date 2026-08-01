# Análise pré-Bubblewrap

## Ajustes aplicados

- Removida a orientação `portrait-primary` dos dois manifests.
- Unificados `start_url`, `scope`, `display` e `short_name`.
- Atualizada a versão dos caches do Service Worker de v11 para v12.
- Confirmada a validade JSON dos manifests e do `assetlinks.json`.
- Confirmados os ícones PNG em 192x192 e 512x512.
- Confirmado que o fingerprint SHA-256 do APK enviado (`54:59:AA:...:35:E1`) está publicado no `assetlinks.json`.

## Procedimento correto

O Bubblewrap não empacota o código React/Node dentro do AAB. A TWA abre o site publicado. Portanto:

1. publicar este projeto no Render;
2. confirmar publicamente `/manifest.json`, `/.well-known/assetlinks.json`, `/icon-192.png` e `/icon-512.png`;
3. somente depois gerar um novo wrapper com Bubblewrap;
4. usar o mesmo package ID `work.notifique_me.twa` e a mesma chave de assinatura;
5. aumentar o versionCode antes de enviar ao Google Play.

## Limitação da análise

A instalação completa das dependências npm não terminou no ambiente de auditoria dentro do tempo disponível. Portanto, o build e os testes completos devem ser executados localmente ou no Render antes da publicação.
