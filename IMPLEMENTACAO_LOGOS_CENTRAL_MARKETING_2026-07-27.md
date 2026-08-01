# Logos e Central de Marketing

## Logos
- Owner/revendedor pode enviar logo ao criar ou editar uma empresa.
- Admin pode trocar a logo da própria empresa somente nos planos Pro e Business.
- Formatos: PNG, JPG e WebP; máximo 2 MB.
- A logo usa o storage já configurado no projeto (S3 em produção, armazenamento local em desenvolvimento) e uma URL estável `/api/tenant-logo/:tenantId`.

## Central de Marketing
- Menu: **Central de Marketing** (`/marketing`).
- Bibliotecas: Global (Owner), Empresa e Meus modelos.
- Owner/revendedor define segmentos por administrador.
- Modelos globais são filtrados pelos segmentos liberados ao administrador.

## Planos
- Starter: modelos globais genéricos + até 15 modelos pessoais; sem biblioteca da empresa e sem segmentos especializados.
- Pro: segmentos especializados, biblioteca da empresa e modelos pessoais.
- Business: mesmos recursos completos de marketing do Pro, além dos diferenciais Business já existentes (API, webhooks, domínio personalizado e admins ilimitados).
