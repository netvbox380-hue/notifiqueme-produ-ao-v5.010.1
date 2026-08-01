import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { adminSecurity, trustedDevices, securityEvents, users } from "../../drizzle/schema";
import { ENV } from "./env";
import { hashPassword, verifyPassword } from "./password";

export const DEVICE_COOKIE_NAME = "nm_trusted_device";
const ADMIN_ROLES = new Set(["admin", "reseller", "owner"]);
export const requiresDeviceProtection = (role: string) => ADMIN_ROLES.has(role);
export const hashToken = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
export const generateAuthorizationKey = () => {
  const raw = crypto.randomBytes(12).toString("base64url").toUpperCase();
  return `${raw.slice(0,4)}-${raw.slice(4,8)}-${raw.slice(8,12)}-${raw.slice(12,16)}`;
};
export const generateDeviceToken = () => crypto.randomBytes(32).toString("base64url");

function jwtKey() {
  const secret = ENV.sessionSecret || ENV.jwtSecret || ENV.cookieSecret;
  if (!secret) throw new Error("SESSION_SECRET ausente");
  return new TextEncoder().encode(secret);
}
export async function createDeviceChallenge(userId: number, purpose: "authorize"|"setup") {
  return new SignJWT({ userId, purpose }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(jwtKey());
}
export async function readDeviceChallenge(token: string) {
  const { payload } = await jwtVerify(token, jwtKey());
  return { userId: Number(payload.userId), purpose: String(payload.purpose) as "authorize"|"setup" };
}
export function parseCookies(header?: string) {
  const out: Record<string,string> = {};
  for (const item of String(header||"").split(";")) {
    const i=item.indexOf("="); if(i<0) continue;
    out[item.slice(0,i).trim()] = decodeURIComponent(item.slice(i+1).trim());
  }
  return out;
}
export async function isTrustedDevice(userId: number, rawToken?: string) {
  if (!rawToken) return false;
  const db=await getDb();
  const rows=await db.select({id:trustedDevices.id}).from(trustedDevices).where(and(eq(trustedDevices.userId,userId),eq(trustedDevices.tokenHash,hashToken(rawToken)),isNull(trustedDevices.revokedAt))).limit(1);
  if (!rows[0]) return false;
  await db.update(trustedDevices).set({lastSeenAt:new Date()}).where(eq(trustedDevices.id,rows[0].id));
  return true;
}
export async function ensureSecurityKey(userId:number) {
  const db=await getDb();
  const current=await db.select().from(adminSecurity).where(eq(adminSecurity.userId,userId)).limit(1);
  if(current[0]?.authorizationKeyHash) return {created:false,key:null};
  const key=generateAuthorizationKey();
  await db.insert(adminSecurity).values({userId,authorizationKeyHash:hashPassword(key)}).onConflictDoUpdate({target:adminSecurity.userId,set:{authorizationKeyHash:hashPassword(key),keyCreatedAt:new Date(),failedAttempts:0,lockedUntil:null}});
  return {created:true,key};
}
export async function verifyAuthorizationKey(userId:number,key:string) {
  const db=await getDb();
  const row=(await db.select().from(adminSecurity).where(eq(adminSecurity.userId,userId)).limit(1))[0];
  if(!row?.authorizationKeyHash) return false;
  if(row.lockedUntil && new Date(row.lockedUntil)>new Date()) throw new Error("Chave temporariamente bloqueada. Tente novamente mais tarde.");
  const ok=verifyPassword(key.trim().toUpperCase(),row.authorizationKeyHash);
  if(!ok){ const n=(row.failedAttempts||0)+1; await db.update(adminSecurity).set({failedAttempts:n,lockedUntil:n>=5?new Date(Date.now()+30*60_000):null}).where(eq(adminSecurity.userId,userId)); return false; }
  await db.update(adminSecurity).set({failedAttempts:0,lockedUntil:null}).where(eq(adminSecurity.userId,userId)); return true;
}
export async function trustDevice(userId:number,rawToken:string,meta:{name?:string;userAgent?:string;ip?:string}) {
  const db=await getDb();
  await db.insert(trustedDevices).values({userId,tokenHash:hashToken(rawToken),deviceName:meta.name||"Aparelho autorizado",userAgent:meta.userAgent||null,ipAddress:meta.ip||null,lastSeenAt:new Date()});
  await db.insert(securityEvents).values({userId,eventType:"device_authorized",ipAddress:meta.ip||null,userAgent:meta.userAgent||null});
}
export async function getUserById(id:number){ const db=await getDb(); return (await db.select().from(users).where(eq(users.id,id)).limit(1))[0]||null; }
