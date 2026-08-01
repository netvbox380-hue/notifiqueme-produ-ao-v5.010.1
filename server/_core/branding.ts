import { TRPCError } from "@trpc/server";

function trimToNull(value?: string | null) {
  const v = String(value ?? "").trim();
  return v ? v : null;
}

function normalizeHttpUrl(value?: string | null, fieldLabel = "URL") {
  const raw = trimToNull(value);
  if (!raw) return null;

  // Facilita links comerciais digitados sem protocolo (ex.: link.mercadopago.com.br/loja),
  // mas continua aceitando apenas HTTP/HTTPS.
  const candidate = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
      throw new Error("invalid_protocol");
    }
    return url.toString();
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: `${fieldLabel} inválido. Use um endereço http:// ou https:// válido.` });
  }
}

function normalizeBrandLogoUrl(value?: string | null) {
  const v = trimToNull(value);
  if (!v) return null;
  // A logo enviada pelo próprio sistema usa uma rota estável relativa.
  if (v.startsWith("/")) return v;
  return normalizeHttpUrl(v, "URL da logo");
}

function normalizeColor(value?: string | null) {
  const v = trimToNull(value);
  if (!v) return null;
  const color = v.startsWith("#") ? v : `#${v}`;
  if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Cor principal inválida" });
  }
  return color.toUpperCase();
}

function normalizePhone(value?: string | null) {
  const v = trimToNull(value);
  if (!v) return null;
  return v.replace(/[^\d+()\-\s]/g, "").trim() || null;
}

export function sanitizeBrandingInput(input: {
  brandName?: string | null;
  brandLogoUrl?: string | null;
  brandPrimaryColor?: string | null;
  supportPhone?: string | null;
  pixKey?: string | null;
  mercadoPagoLink?: string | null;
}) {
  return {
    brandName: trimToNull(input.brandName),
    brandLogoUrl: input.brandLogoUrl === undefined ? undefined : normalizeBrandLogoUrl(input.brandLogoUrl),
    brandPrimaryColor: input.brandPrimaryColor === undefined ? undefined : normalizeColor(input.brandPrimaryColor),
    supportPhone: input.supportPhone === undefined ? undefined : normalizePhone(input.supportPhone),
    pixKey: input.pixKey === undefined ? undefined : trimToNull(input.pixKey),
    mercadoPagoLink: input.mercadoPagoLink === undefined ? undefined : normalizeHttpUrl(input.mercadoPagoLink, "Link Mercado Pago"),
  };
}
