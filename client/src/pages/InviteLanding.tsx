import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Download, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

export default function InviteLanding() {
  const [currentLocation, setLocation] = useLocation();
  const token = useMemo(
    () => decodeURIComponent(currentLocation.split("/convite/")[1] || ""),
    [currentLocation],
  );
  const preview = trpc.referrals.preview.useQuery({ token }, { enabled: token.length >= 20, retry: false });
  const accept = trpc.referrals.accept.useMutation({ onSuccess: () => { toast.success("Acesso criado com sucesso"); setLocation("/login"); }, onError: (e) => toast.error(e.message) });
  const [form, setForm] = useState({ name: "", loginId: "", password: "", email: "" });
  const platform = useMemo(() => {
    if (typeof navigator === "undefined") return "other" as const;
    const ua = navigator.userAgent || "";
    const ios = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios) return "ios" as const;
    if (/Android/i.test(ua)) return "android" as const;
    return "other" as const;
  }, []);

  if (preview.isLoading) return <div className="min-h-screen grid place-items-center">Carregando convite...</div>;
  if (preview.error || !preview.data) return <div className="min-h-screen grid place-items-center p-6"><Card className="max-w-md"><CardContent className="p-8 text-center">Convite inválido ou expirado.</CardContent></Card></div>;

  return <div className="min-h-screen bg-background p-4 grid place-items-center">
    <Card className="w-full max-w-lg">
      <CardHeader className="text-center">
        {preview.data.companyLogo ? <img src={preview.data.companyLogo} className="mx-auto h-16 w-16 rounded-xl object-cover border" /> : null}
        <CardTitle>Você foi convidado para {preview.data.companyName}</CardTitle>
        <p className="text-sm text-muted-foreground">Indicação de {preview.data.inviterName}. Crie seu acesso de usuário comum com segurança.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {platform !== "ios" ? <a href={preview.data.playStoreUrl} target="_blank" rel="noreferrer"><Button variant="outline" className="w-full"><Download className="w-4 h-4 mr-2"/>Baixar no Android</Button></a> : null}
        {platform === "ios" ? <div className="rounded-lg border p-3 text-sm"><strong>iPhone/iPad:</strong> este convite funciona normalmente no Safari. Depois de criar seu acesso, use <strong>Compartilhar → Adicionar à Tela de Início</strong> para instalar o app como atalho.</div> : null}
        <div className="rounded-lg border p-3 text-sm flex gap-2"><ShieldCheck className="w-5 h-5 shrink-0"/><span>A senha é criada por você e não aparece no link compartilhado.</span></div>
        <Input placeholder="Seu nome" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
        <Input placeholder="Crie um usuário" value={form.loginId} onChange={e=>setForm({...form,loginId:e.target.value})}/>
        <Input type="password" placeholder="Crie uma senha" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/>
        <Input type="email" placeholder="E-mail (opcional)" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
        <Button className="w-full" disabled={accept.isPending || !form.name || !form.loginId || !form.password} onClick={()=>accept.mutate({token,name:form.name,loginId:form.loginId,password:form.password,email:form.email||undefined})}>{accept.isPending?"Criando...":"Criar meu acesso"}</Button>
        {platform === "other" ? <p className="text-xs text-center text-muted-foreground">Android usa a Play Store. No iPhone/iPad, abra este convite no Safari e use Compartilhar → Adicionar à Tela de Início.</p> : null}
      </CardContent>
    </Card>
  </div>;
}
