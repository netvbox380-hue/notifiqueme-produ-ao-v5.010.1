import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck, Smartphone, Laptop, RefreshCw, Trash2, Copy } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";

function labelFromAgent(agent?: string | null) {
  const a = String(agent || "");
  const os = /iPhone|iPad/i.test(a) ? "iOS" : /Android/i.test(a) ? "Android" : /Windows/i.test(a) ? "Windows" : /Mac OS/i.test(a) ? "macOS" : "Dispositivo";
  const browser = /Edg\//i.test(a) ? "Edge" : /Chrome\//i.test(a) ? "Chrome" : /Safari\//i.test(a) ? "Safari" : /Firefox\//i.test(a) ? "Firefox" : "Navegador";
  return `${os} • ${browser}`;
}
export default function Security(){
  const utils=trpc.useUtils();
  const devices=trpc.security.devices.useQuery();
  const events=trpc.security.events.useQuery();
  const revoke=trpc.security.revokeDevice.useMutation({onSuccess:async()=>{toast.success("Aparelho removido");await utils.security.devices.invalidate();}});
  const revokeAll=trpc.security.revokeAllDevices.useMutation({onSuccess:async()=>{toast.success("Todos os aparelhos foram revogados");await utils.security.devices.invalidate();}});
  const regenerate=trpc.security.regenerateKey.useMutation({onSuccess:r=>{setNewKey(r.authorizationKey);toast.success("Nova chave criada");}});
  const [newKey,setNewKey]=useState<string|null>(null);
  return <DashboardLayout><div className="p-4 md:p-8 space-y-6"><div><h1 className="text-4xl font-bold uppercase">Segurança</h1><div className="h-1 w-32 bg-primary mt-2"/></div>
    {newKey&&<Card className="border-4 border-primary"><CardHeader><CardTitle>Nova chave de autorização</CardTitle><CardDescription>Copie e guarde agora. Ela não ficará visível depois.</CardDescription></CardHeader><CardContent><div className="text-2xl font-mono font-bold">{newKey}</div><Button className="mt-3" onClick={()=>{navigator.clipboard.writeText(newKey);toast.success("Chave copiada");}}><Copy className="w-4 h-4 mr-2"/>Copiar chave</Button></CardContent></Card>}
    <Card className="border-4 border-border"><CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck/>Chave de autorização</CardTitle><CardDescription>Solicitada somente quando um aparelho novo tenta entrar.</CardDescription></CardHeader><CardContent className="flex flex-wrap gap-3"><Button variant="outline" onClick={()=>regenerate.mutate({revokeDevices:false})}><RefreshCw className="w-4 h-4 mr-2"/>Gerar nova chave</Button><Button variant="destructive" onClick={()=>regenerate.mutate({revokeDevices:true})}>Nova chave e revogar aparelhos</Button><Button variant="destructive" onClick={()=>revokeAll.mutate()}><Trash2 className="w-4 h-4 mr-2"/>Desconectar todos</Button></CardContent></Card>
    <Card className="border-4 border-border"><CardHeader><CardTitle>Aparelhos autorizados</CardTitle><CardDescription>{devices.data?.length||0} aparelho(s) ativo(s)</CardDescription></CardHeader><CardContent className="space-y-3">{devices.isLoading?<p>Carregando...</p>:devices.data?.length?devices.data.map((d:any)=><div key={d.id} className="border-2 border-border p-4 flex items-center justify-between gap-4"><div className="flex gap-3 items-center">{/Android|iPhone|iPad/i.test(d.userAgent||"")?<Smartphone/>:<Laptop/>}<div><div className="font-bold">{d.deviceName||labelFromAgent(d.userAgent)}</div><div className="text-sm text-muted-foreground">{labelFromAgent(d.userAgent)} • último acesso {new Date(d.lastSeenAt).toLocaleString("pt-BR")}</div></div></div><Button variant="outline" onClick={()=>revoke.mutate({id:d.id})}>Remover</Button></div>):<p className="text-muted-foreground">Nenhum aparelho autorizado.</p>}</CardContent></Card>
    <Card className="border-4 border-border"><CardHeader><CardTitle>Eventos recentes</CardTitle></CardHeader><CardContent className="space-y-2">{events.data?.slice(0,20).map((e:any)=><div key={e.id} className="border-b py-2 text-sm"><b>{e.eventType}</b> — {new Date(e.createdAt).toLocaleString("pt-BR")}</div>)}</CardContent></Card>
  </div></DashboardLayout>;
}
