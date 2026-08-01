import { z } from "zod";
import { and, desc, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { adminSecurity, securityEvents, trustedDevices } from "../../drizzle/schema";
import { generateAuthorizationKey, requiresDeviceProtection } from "../_core/deviceSecurity";
import { hashPassword } from "../_core/password";

function requireProtectedAdmin(ctx:any){
  if(!ctx.user||!requiresDeviceProtection(ctx.user.role)) throw new TRPCError({code:"FORBIDDEN",message:"Disponível apenas para administradores"});
  return ctx.user;
}
export const securityRouter=router({
  devices: protectedProcedure.query(async({ctx})=>{
    const user=requireProtectedAdmin(ctx); const db=await getDb();
    return db.select({id:trustedDevices.id,deviceName:trustedDevices.deviceName,userAgent:trustedDevices.userAgent,ipAddress:trustedDevices.ipAddress,createdAt:trustedDevices.createdAt,lastSeenAt:trustedDevices.lastSeenAt}).from(trustedDevices).where(and(eq(trustedDevices.userId,user.id),isNull(trustedDevices.revokedAt))).orderBy(desc(trustedDevices.lastSeenAt));
  }),
  revokeDevice: protectedProcedure.input(z.object({id:z.number().positive()})).mutation(async({ctx,input})=>{
    const user=requireProtectedAdmin(ctx); const db=await getDb();
    await db.update(trustedDevices).set({revokedAt:new Date()}).where(and(eq(trustedDevices.id,input.id),eq(trustedDevices.userId,user.id)));
    await db.insert(securityEvents).values({userId:user.id,eventType:"device_revoked",metadata:{deviceId:input.id}}); return {success:true};
  }),
  revokeAllDevices: protectedProcedure.mutation(async({ctx})=>{
    const user=requireProtectedAdmin(ctx); const db=await getDb();
    await db.update(trustedDevices).set({revokedAt:new Date()}).where(and(eq(trustedDevices.userId,user.id),isNull(trustedDevices.revokedAt)));
    await db.insert(securityEvents).values({userId:user.id,eventType:"all_devices_revoked"}); return {success:true};
  }),
  regenerateKey: protectedProcedure.input(z.object({revokeDevices:z.boolean().default(false)})).mutation(async({ctx,input})=>{
    const user=requireProtectedAdmin(ctx); const db=await getDb(); const key=generateAuthorizationKey();
    await db.insert(adminSecurity).values({userId:user.id,authorizationKeyHash:hashPassword(key)}).onConflictDoUpdate({target:adminSecurity.userId,set:{authorizationKeyHash:hashPassword(key),keyCreatedAt:new Date(),failedAttempts:0,lockedUntil:null,updatedAt:new Date()}});
    if(input.revokeDevices) await db.update(trustedDevices).set({revokedAt:new Date()}).where(and(eq(trustedDevices.userId,user.id),isNull(trustedDevices.revokedAt)));
    await db.insert(securityEvents).values({userId:user.id,eventType:"authorization_key_regenerated",metadata:{revokedDevices:input.revokeDevices}});
    return {success:true,authorizationKey:key};
  }),
  events: protectedProcedure.query(async({ctx})=>{
    const user=requireProtectedAdmin(ctx); const db=await getDb();
    return db.select().from(securityEvents).where(eq(securityEvents.userId,user.id)).orderBy(desc(securityEvents.createdAt)).limit(100);
  }),
});
