import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { trpc } from "@/lib/trpc";
import { KeyRound, User as UserIcon, ShieldCheck, Copy } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
function msg(err:unknown){const e=err as any;return e?.message||e?.data?.message||"Erro ao entrar";}
export default function Login(){
  const {login,authorizeDevice,loading,userData,isAuthenticated}=useAuth(); const [,setLocation]=useLocation();
  const inbox=trpc.notifications.inboxCount.useQuery(undefined,{enabled:isAuthenticated&&userData?.role==="admin",retry:false});
  const [loginId,setLoginId]=useState(""); const [password,setPassword]=useState(""); const [challenge,setChallenge]=useState<string|null>(null); const [key,setKey]=useState(""); const [issuedKey,setIssuedKey]=useState<string|null>(null); const [deviceName,setDeviceName]=useState("");
  const finalLoginId=useMemo(()=>loginId.trim().toLowerCase(),[loginId]);
  useEffect(()=>{if(!isAuthenticated||!userData)return;if(userData.role==="user")setLocation("/my-notifications");else if(userData.role==="owner"||userData.role==="reseller")setLocation("/superadmin");else if(userData.role==="admin"&&!inbox.isLoading)setLocation(Number((inbox.data as any)?.count||0)>0?"/my-notifications":"/dashboard");},[isAuthenticated,userData,inbox.isLoading,inbox.data,setLocation]);
  async function onSubmit(e:FormEvent){e.preventDefault();try{const r:any=await login({loginId:finalLoginId,password});if(r?.requiresDeviceAuthorization){setChallenge(r.challengeToken);setIssuedKey(r.authorizationKey||null);if(r.authorizationKey)setKey(r.authorizationKey);toast.info(r.message);}else toast.success("Login realizado");}catch(e){toast.error(msg(e));setPassword("");}}
  async function onAuthorize(e:FormEvent){e.preventDefault();if(!challenge)return;try{await authorizeDevice({challengeToken:challenge,authorizationKey:key,deviceName:deviceName||undefined});toast.success("Aparelho autorizado");}catch(e){toast.error(msg(e));}}
  return <div className="min-h-screen flex items-center justify-center p-6 bg-background"><div className="w-full max-w-md border border-border rounded-2xl p-6 sm:p-8 bg-card shadow-sm">
    {!challenge?<><h1 className="text-2xl font-semibold mb-1">Entrar</h1><p className="text-sm text-muted-foreground mb-6">Use seu usuário e senha.</p><form onSubmit={onSubmit} className="space-y-4"><div><Label htmlFor="loginId" className="flex gap-2"><UserIcon className="w-4 h-4"/>Usuário ou e-mail</Label><Input id="loginId" value={loginId} onChange={e=>setLoginId(e.target.value)} autoComplete="username"/></div><div><Label htmlFor="password" className="flex gap-2"><KeyRound className="w-4 h-4"/>Senha</Label><Input id="password" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></div><Button className="w-full" disabled={loading}>{loading?"Entrando...":"Entrar"}</Button></form></>:
    <><h1 className="text-2xl font-semibold flex gap-2"><ShieldCheck/>Autorizar aparelho</h1><p className="text-sm text-muted-foreground mt-2 mb-4">Este aparelho ainda não foi autorizado.</p>{issuedKey&&<div className="p-4 border-2 border-primary mb-4"><div className="text-xs uppercase font-bold">Sua chave de autorização</div><div className="text-xl font-mono font-bold mt-1">{issuedKey}</div><Button type="button" variant="outline" className="mt-2" onClick={()=>{navigator.clipboard.writeText(issuedKey);toast.success("Chave copiada");}}><Copy className="w-4 h-4 mr-2"/>Copiar</Button><p className="text-xs mt-2">Guarde esta chave. Ela será pedida em cada aparelho novo.</p></div>}<form onSubmit={onAuthorize} className="space-y-4"><div><Label>Chave de autorização</Label><Input value={key} onChange={e=>setKey(e.target.value.toUpperCase())} autoComplete="one-time-code"/></div><div><Label>Nome deste aparelho (opcional)</Label><Input value={deviceName} onChange={e=>setDeviceName(e.target.value)} placeholder="Celular pessoal"/></div><Button className="w-full" disabled={loading}>Autorizar e entrar</Button></form></>}
  </div></div>;
}
