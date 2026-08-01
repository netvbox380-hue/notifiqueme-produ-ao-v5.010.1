import { z } from "zod";
import { router, publicProcedure, protectedProcedure } from "../_core/trpc";
import { sdk } from "../_core/sdk";
import { getUserByOpenId, upsertUser } from "../db";
import { ENV } from "../_core/env";
import { TRPCError } from "@trpc/server";
import { ensureTenantAccessOrThrow } from "../_core/tenantAccess";
import { isValidLoginIdOrEmail, isValidPassword, verifyPassword } from "../_core/password";
import { assertRateLimit } from "../_core/rateLimit";
import {
  DEVICE_COOKIE_NAME,
  createDeviceChallenge,
  ensureSecurityKey,
  generateDeviceToken,
  getUserById,
  isTrustedDevice,
  parseCookies,
  readDeviceChallenge,
  requiresDeviceProtection,
  trustDevice,
  verifyAuthorizationKey,
} from "../_core/deviceSecurity";

type SameSite = "Lax" | "None";
function buildCookie(name:string,value:string,maxAgeSeconds:number,opts?:{secure?:boolean;sameSite?:SameSite;httpOnly?:boolean}) {
  const secure=opts?.secure??ENV.isProduction;
  const sameSite=opts?.sameSite??(secure?"None":"Lax");
  const parts=[`${name}=${encodeURIComponent(value)}`,"Path=/",`Max-Age=${maxAgeSeconds}`,`Expires=${new Date(Date.now()+maxAgeSeconds*1000).toUTCString()}`,`SameSite=${sameSite}`];
  if(opts?.httpOnly!==false) parts.push("HttpOnly");
  if(secure) parts.push("Secure");
  return parts.join("; ");
}
function clearCookie(name:string,opts?:{secure?:boolean;sameSite?:SameSite}) {
  const secure=opts?.secure??ENV.isProduction;
  const sameSite=opts?.sameSite??(secure?"None":"Lax");
  const parts=[`${name}=`,"Path=/","Max-Age=0","Expires=Thu, 01 Jan 1970 00:00:00 GMT",`SameSite=${sameSite}`,"HttpOnly"];
  if(secure) parts.push("Secure");
  return parts.join("; ");
}
function requireRes(ctx:any){ const res=ctx?.res; if(!res||typeof res.setHeader!=="function") throw new TRPCError({code:"INTERNAL_SERVER_ERROR",message:"Contexto sem resposta HTTP"}); return res; }
function sessionCookieName(){ return (sdk as any).COOKIE_NAME?String((sdk as any).COOKIE_NAME):(ENV.sessionCookieName||"app_session_id").trim(); }
function requestIp(req:any){ return String(req?.headers?.["x-forwarded-for"]||req?.socket?.remoteAddress||"").split(",")[0].trim(); }
async function finishLogin(ctx:any,user:any,deviceCookie?:string){
  const res=requireRes(ctx); const maxAge=60*60*24*30;
  const token=await sdk.createSessionToken(user.openId,{expiresInMs:maxAge*1000});
  const cookies=[buildCookie(sessionCookieName(),token,maxAge)];
  if(deviceCookie) cookies.push(buildCookie(DEVICE_COOKIE_NAME,deviceCookie,60*60*24*365));
  res.setHeader("Set-Cookie",cookies);
  await upsertUser({openId:user.openId,name:user.name,email:user.email,loginMethod:user.loginMethod||"local",lastSignedIn:new Date()} as any);
  return {success:true as const,requiresDeviceAuthorization:false as const};
}

export const authRouter=router({
  login: publicProcedure.input(z.object({loginId:z.string().min(3),password:z.string().min(4),name:z.string().optional(),email:z.string().optional()})).mutation(async({ctx,input})=>{
    const openId=input.loginId.trim().toLowerCase();
    await assertRateLimit({req:ctx.req,key:"auth.login",scope:openId,limit:8,windowMs:15*60_000});
    if(!isValidLoginIdOrEmail(openId)||!isValidPassword(input.password)) throw new TRPCError({code:"BAD_REQUEST",message:"Usuário ou senha inválidos"});
    const existing=await getUserByOpenId(openId);
    if(!existing||!existing.passwordHash||!verifyPassword(input.password,existing.passwordHash)) throw new TRPCError({code:"UNAUTHORIZED",message:"Usuário ou senha incorretos"});
    await ensureTenantAccessOrThrow(existing as any);
    if(!requiresDeviceProtection(existing.role)) return finishLogin(ctx,existing);

    const rawDevice=parseCookies(ctx.req?.headers?.cookie)[DEVICE_COOKIE_NAME];
    if(await isTrustedDevice(existing.id,rawDevice)) return finishLogin(ctx,existing);

    const keyState=await ensureSecurityKey(existing.id);
    const challengeToken=await createDeviceChallenge(existing.id,keyState.created?"setup":"authorize");
    return {
      success:false as const,
      requiresDeviceAuthorization:true as const,
      setupRequired:keyState.created,
      authorizationKey:keyState.key,
      challengeToken,
      message:keyState.created?"Guarde sua chave e confirme para autorizar este primeiro aparelho.":"Aparelho novo. Informe sua chave de autorização.",
    };
  }),

  authorizeDevice: publicProcedure.input(z.object({challengeToken:z.string().min(20),authorizationKey:z.string().min(8).max(64),deviceName:z.string().max(160).optional()})).mutation(async({ctx,input})=>{
    await assertRateLimit({req:ctx.req,key:"auth.device",scope:requestIp(ctx.req)||"unknown",limit:10,windowMs:30*60_000});
    let challenge; try{ challenge=await readDeviceChallenge(input.challengeToken); }catch{ throw new TRPCError({code:"UNAUTHORIZED",message:"Solicitação expirada. Faça login novamente."}); }
    const user=await getUserById(challenge.userId); if(!user||!requiresDeviceProtection(user.role)) throw new TRPCError({code:"UNAUTHORIZED",message:"Solicitação inválida"});
    let ok=false; try{ ok=await verifyAuthorizationKey(user.id,input.authorizationKey); }catch(e:any){ throw new TRPCError({code:"TOO_MANY_REQUESTS",message:e.message}); }
    if(!ok) throw new TRPCError({code:"UNAUTHORIZED",message:"Chave de autorização incorreta"});
    const raw=generateDeviceToken();
    await trustDevice(user.id,raw,{name:input.deviceName,userAgent:String(ctx.req?.headers?.["user-agent"]||""),ip:requestIp(ctx.req)});
    return finishLogin(ctx,user,raw);
  }),

  logout: protectedProcedure.mutation(async({ctx})=>{
    const res=requireRes(ctx);
    res.setHeader("Set-Cookie",[
      clearCookie(sessionCookieName(),{secure:true,sameSite:"None"}),clearCookie(sessionCookieName(),{secure:false,sameSite:"Lax"}),
    ]);
    return {success:true};
  }),
  me: protectedProcedure.query(({ctx})=>({user:ctx.user})),
});
