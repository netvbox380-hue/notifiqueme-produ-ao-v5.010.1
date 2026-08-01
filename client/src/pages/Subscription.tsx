import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, CreditCard, ShieldCheck, AlertTriangle, Crown, RefreshCw, Palette, Users, Send, Copy } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

function normalizeOptionalHttpUrl(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  const candidate = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export default function Subscription() {
  const { data: subscription, isLoading, error, refetch } = trpc.tenant.getSubscription.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const { data: catalog } = trpc.tenant.getPlanCatalog.useQuery();
  const { data: usageToday } = trpc.tenant.getUsageToday.useQuery(undefined, {
    enabled: Boolean(subscription) && !subscription?.isSuperAdmin,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const saveBranding = trpc.tenant.updateBranding.useMutation({
    onSuccess: async () => {
      toast.success("White-label salvo com sucesso");
      await refetch();
    },
    onError: (err) => toast.error(err.message || "Falha ao salvar branding"),
  });
  const uploadLogo = trpc.tenant.uploadLogo.useMutation({
    onSuccess: async (result) => {
      setBrandLogoUrl(result.url);
      setBrandLogoRevision(Date.now());
      toast.success("Logo enviada e aplicada");
      await refetch();
    },
    onError: (err) => toast.error(err.message || "Falha ao enviar logo"),
  });
  const handleLogoFile = (file?: File) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast.error("Use PNG, JPG ou WebP");
    if (file.size > 2 * 1024 * 1024) return toast.error("A logo deve ter no máximo 2 MB");
    const reader = new FileReader();
    reader.onload = () => uploadLogo.mutate({ filename: file.name, mimeType: file.type as any, fileData: String(reader.result || "") });
    reader.readAsDataURL(file);
  };
  const billingStatus = trpc.billing.status.useQuery(undefined, {
    enabled: Boolean(subscription) && !subscription?.isSuperAdmin,
    refetchOnWindowFocus: false,
  });
  const billingHistory = trpc.billing.history.useQuery(undefined, {
    enabled: Boolean(subscription) && !subscription?.isSuperAdmin,
    refetchOnWindowFocus: false,
  });
  const createPlanCheckout = trpc.billing.createPlanCheckout.useMutation({
    onSuccess: (result) => {
      if (result.checkoutUrl) window.location.href = result.checkoutUrl;
      else toast.error("Mercado Pago não retornou o endereço de pagamento");
    },
    onError: (err) => toast.error(err.message || "Falha ao iniciar assinatura"),
  });
  const createCreditCheckout = trpc.billing.createCreditCheckout.useMutation({
    onSuccess: (result) => {
      if (result.checkoutUrl) window.location.href = result.checkoutUrl;
      else toast.error("Mercado Pago não retornou o endereço de pagamento");
    },
    onError: (err) => toast.error(err.message || "Falha ao comprar créditos"),
  });

  const [brandName, setBrandName] = useState("");
  const [brandLogoUrl, setBrandLogoUrl] = useState("");
  const [brandLogoRevision, setBrandLogoRevision] = useState(0);
  const [brandPrimaryColor, setBrandPrimaryColor] = useState("");
  const [supportPhone, setSupportPhone] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [mercadoPagoLink, setMercadoPagoLink] = useState("");

  const displayedBrandLogoUrl = useMemo(() => {
    if (!brandLogoUrl) return "";
    const separator = brandLogoUrl.includes("?") ? "&" : "?";
    return `${brandLogoUrl}${separator}v=${brandLogoRevision || 1}`;
  }, [brandLogoUrl, brandLogoRevision]);

  useEffect(() => {
    if (!subscription?.branding) return;
    setBrandName(subscription.branding.brandName || "");
    setBrandLogoUrl(subscription.branding.brandLogoUrl || "");
    setBrandPrimaryColor(subscription.branding.brandPrimaryColor || "");
    setSupportPhone(subscription.branding.supportPhone || "");
    setPixKey(subscription.branding.pixKey || "");
    setMercadoPagoLink(subscription.branding.mercadoPagoLink || "");
  }, [subscription?.branding]);

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="p-8 flex flex-col items-center justify-center min-h-[50vh]">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="animate-pulse font-bold mono">CARREGANDO DETALHES DO PLANO...</p>
        </div>
      </DashboardLayout>
    );
  }

  if (error || !subscription) {
    return (
      <DashboardLayout>
        <div className="p-8">
          <div className="p-6 border-4 border-destructive bg-destructive/10 text-destructive brutalist-card">
            <h2 className="text-2xl font-bold mb-2 flex items-center gap-2 uppercase">
              <AlertTriangle /> Erro de Conexão
            </h2>
            <p className="mb-4">{error?.message || "Não foi possível carregar o plano."}</p>
            <Button onClick={() => refetch()} variant="outline" className="border-2 border-destructive hover:bg-destructive hover:text-white gap-2">
              <RefreshCw className="w-4 h-4" /> Tentar Novamente
            </Button>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const canWhiteLabelByPlan = Boolean(subscription?.limits?.whiteLabel);
  const canEditWhiteLabel = canWhiteLabelByPlan && !subscription?.isOwner && !subscription?.isSuperAdmin;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 space-y-6">
        <div>
          <h1 className="text-4xl font-bold text-foreground mono mb-2 uppercase">
            {subscription.isSuperAdmin ? "Planos & Cobrança" : "Plano, Cobrança e White-label"}
          </h1>
          <div className="h-1 w-40 bg-primary"></div>
        </div>

        {subscription.isSuperAdmin && (
          <div className="p-4 bg-primary/10 border-2 border-primary flex items-center gap-3">
            <Crown className="w-6 h-6 text-primary" />
            <span className="font-bold uppercase">Owner com acesso global irrestrito.</span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-4 border-border brutalist-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 uppercase"><ShieldCheck className="w-6 h-6 text-primary" /> Status do Plano</CardTitle>
              <CardDescription>Resumo comercial e operacional do tenant</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="p-4 bg-secondary border-2 border-border">
                  <div className="text-xs uppercase text-muted-foreground">Plano atual</div>
                  <div className="text-2xl font-bold uppercase">{subscription.planDisplayName || subscription.plan}</div>
                  <div className="text-sm text-primary font-semibold">R$ {subscription.monthlyPrice}/mês</div>
                </div>
                <div className="p-4 bg-secondary border-2 border-border">
                  <div className="text-xs uppercase text-muted-foreground">Status</div>
                  <Badge variant={subscription.status === "active" ? "default" : "destructive"} className="mt-2 uppercase">{subscription.status}</Badge>
                  <div className="text-sm mt-2">{subscription.isExpired ? "Acesso bloqueado até renovação" : `${subscription.daysRemaining} dia(s) restantes`}</div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="p-4 border-2 border-border">
                  <div className="text-xs uppercase text-muted-foreground flex items-center gap-2"><CreditCard className="w-4 h-4" /> Créditos/dia</div>
                  <div className="text-xl font-bold">{subscription.limits?.dailyCredits ?? 0}</div>
                </div>
                <div className="p-4 border-2 border-border">
                  <div className="text-xs uppercase text-muted-foreground flex items-center gap-2"><Send className="w-4 h-4" /> Limite por envio</div>
                  <div className="text-xl font-bold">{subscription.limits?.maxRecipientsPerSend ?? 0}</div>
                </div>
                <div className="p-4 border-2 border-border">
                  <div className="text-xs uppercase text-muted-foreground flex items-center gap-2"><Users className="w-4 h-4" /> Usuários no plano</div>
                  <div className="text-xl font-bold">até {subscription.limits?.maxUsers ?? 0}</div>
                </div>
              </div>

              {!subscription.isSuperAdmin ? (
                <div className="p-4 border-2 border-border">
                  <div className="text-xs uppercase text-muted-foreground flex items-center gap-2"><CreditCard className="w-4 h-4" /> Uso de créditos hoje</div>
                  <div className="mt-2 text-2xl font-bold">{usageToday?.creditsUsed ?? 0} / {usageToday?.limit ?? subscription.limits?.dailyCredits ?? 0}</div>
                  <div className="text-sm text-primary font-semibold mt-1">Restantes: {usageToday?.remaining ?? subscription.limits?.dailyCredits ?? 0}</div>
                </div>
              ) : null}

              <div className="p-4 border-2 border-dashed border-border">
                <div className="flex items-center gap-2 text-sm font-bold uppercase mb-2"><Calendar className="w-4 h-4" /> Vencimento</div>
                <div>
                  {subscription.subscriptionExpiresAt ? format(new Date(subscription.subscriptionExpiresAt), "dd 'de' MMMM 'de' yyyy", { locale: ptBR }) : "Sem vencimento"}
                </div>
                <div className="text-xs text-muted-foreground mt-2">Quando expira, o tenant passa automaticamente para status expirado e o acesso administrativo é bloqueado até renovação.</div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-4 border-border brutalist-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 uppercase"><CreditCard className="w-6 h-6 text-primary" /> Cobrança</CardTitle>
              <CardDescription>Valores sugeridos para venda com Mercado Pago e PIX</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                {(catalog?.plans || []).map((plan: any) => (
                  <div key={plan.id} className="border-2 border-border p-4">
                    <div className="font-bold uppercase">{plan.displayName}</div>
                    <div className="text-2xl font-black mt-1">R$ {plan.monthlyPrice}</div>
                    <div className="text-xs text-muted-foreground mt-1">{plan.dailyCredits} créditos/dia</div>
                    <div className="text-xs text-muted-foreground">até {plan.maxUsers} usuários</div>
                    <div className="text-xs text-muted-foreground">até {plan.maxRecipientsPerSend} por envio</div>
                    {!subscription.isSuperAdmin ? (
                      <Button
                        type="button"
                        size="sm"
                        className="w-full mt-3"
                        disabled={!billingStatus.data?.configured || createPlanCheckout.isPending}
                        onClick={() => createPlanCheckout.mutate({ plan: plan.id, recurring: true, payerEmail: undefined })}
                      >
                        Assinar
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="p-4 border-2 border-border">
                <div className="font-bold uppercase mb-2">Créditos extras</div>
                <div className="grid gap-2 sm:grid-cols-3 text-sm">
                  {(catalog?.extraCredits || []).map((pack: any) => (
                    <div key={pack.id} className="bg-secondary p-3 border border-border">
                      <div>+{pack.credits} créditos — <span className="font-bold">R$ {pack.price}</span></div>
                      {!subscription.isSuperAdmin ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full mt-2"
                          disabled={!billingStatus.data?.configured || createCreditCheckout.isPending}
                          onClick={() => createCreditCheckout.mutate({ packId: pack.id })}
                        >
                          Comprar
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
                {!subscription.isSuperAdmin ? (
                  <div className="mt-3 space-y-1 text-sm">
                    <div><strong>Saldo extra:</strong> {billingStatus.data?.wallet?.balance ?? 0} créditos</div>
                    {!billingStatus.data?.configured ? <p className="text-xs text-yellow-600">Configure MERCADO_PAGO_ACCESS_TOKEN e APP_URL no servidor para ativar os botões.</p> : null}
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>

        {!subscription.isSuperAdmin ? (
          <Card className="border-4 border-border brutalist-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 uppercase"><CreditCard className="w-6 h-6 text-primary" /> Histórico financeiro</CardTitle>
              <CardDescription>Pagamentos, assinaturas e compras de créditos</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {(billingHistory.data || []).length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma movimentação registrada.</p> : (billingHistory.data || []).map((payment: any) => (
                <div key={payment.id} className="border-2 border-border p-3 flex flex-wrap justify-between gap-3 text-sm">
                  <div><div className="font-bold uppercase">{payment.kind}</div><div className="text-muted-foreground">{new Date(payment.createdAt).toLocaleString("pt-BR")}</div></div>
                  <div className="text-right"><div className="font-bold">R$ {(Number(payment.amountCents || 0) / 100).toFixed(2).replace(".", ",")}</div><Badge variant={payment.status === "approved" ? "default" : "secondary"}>{payment.status}</Badge></div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        <Card className="border-4 border-border brutalist-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 uppercase"><Palette className="w-6 h-6 text-primary" /> White-label</CardTitle>
            <CardDescription>Personalize nome da marca, suporte e cobrança do tenant</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!canWhiteLabelByPlan ? (
              <div className="p-4 border-2 border-yellow-500 bg-yellow-500/10 text-sm">White-label liberado automaticamente a partir do plano Pro.</div>
            ) : subscription?.isOwner || subscription?.isSuperAdmin ? (
              <div className="p-4 border-2 border-primary bg-primary/10 text-sm">Como owner, altere o branding na Área do Dono, pela gestão de tenants.</div>
            ) : null}
            <div className="grid gap-4 md:grid-cols-2">
              <Input placeholder="Nome da marca" value={brandName} onChange={(e) => setBrandName(e.target.value)} disabled={!canEditWhiteLabel} />
              <div className="space-y-2"><Input type="file" accept="image/png,image/jpeg,image/webp" disabled={!canEditWhiteLabel || uploadLogo.isPending} onChange={(e) => handleLogoFile(e.target.files?.[0])} /><p className="text-xs text-muted-foreground">PNG, JPG ou WebP, até 2 MB. Disponível no Pro e Business.</p>{displayedBrandLogoUrl ? <img key={displayedBrandLogoUrl} src={displayedBrandLogoUrl} alt="Logo atual" className="h-20 w-20 object-contain border-2 border-border" /> : null}</div>
              <Input placeholder="Cor principal (#e11d48)" value={brandPrimaryColor} onChange={(e) => setBrandPrimaryColor(e.target.value)} disabled={!canEditWhiteLabel} />
              <Input placeholder="WhatsApp/suporte" value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} disabled={!canEditWhiteLabel} />
              <Input placeholder="Chave PIX" value={pixKey} onChange={(e) => setPixKey(e.target.value)} disabled={!canEditWhiteLabel} />
              <div className="space-y-1">
                <Input placeholder="https://link.mercadopago.com.br/suaempresa" value={mercadoPagoLink} onChange={(e) => setMercadoPagoLink(e.target.value)} disabled={!canEditWhiteLabel} />
                <p className="text-xs text-muted-foreground">Link de pagamento Mercado Pago. Você pode colar com ou sem https://.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button disabled={!canEditWhiteLabel || saveBranding.isPending} onClick={() => {
                const normalizedMercadoPagoLink = normalizeOptionalHttpUrl(mercadoPagoLink);
                if (normalizedMercadoPagoLink === null) {
                  toast.error("Link Mercado Pago inválido. Informe um endereço válido.");
                  return;
                }
                saveBranding.mutate({
                  brandName,
                  brandPrimaryColor,
                  supportPhone,
                  pixKey,
                  mercadoPagoLink: normalizedMercadoPagoLink || null,
                });
              }}>{saveBranding.isPending ? "Salvando..." : "Salvar white-label"}</Button>
              {pixKey ? <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(pixKey); toast.success("Chave PIX copiada"); }}><Copy className="w-4 h-4 mr-2" />Copiar PIX</Button> : null}
              {normalizeOptionalHttpUrl(mercadoPagoLink) ? <a href={normalizeOptionalHttpUrl(mercadoPagoLink) || undefined} target="_blank" rel="noreferrer" className="inline-flex items-center px-4 py-2 border-2 border-border hover:bg-secondary">Abrir checkout Mercado Pago</a> : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
