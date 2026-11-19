// S1.12 / S1-123: admin-issued one-time passwords, tenant-scoped, audited.
import {Router} from "express";
import {randomBytes} from "node:crypto";
import {withTransaction} from "./db";
import {authenticate,roles,uuidParam,httpError,audit} from "./http";
import {hashPassword} from "./security";
import {h} from "./admin-routes";
export const passwordResetRouter=Router();
async function reset(req: Parameters<Parameters<typeof h>[0]>[0],res: Parameters<Parameters<typeof h>[0]>[1],operator:boolean){
 const id=uuidParam(req);
 const temporaryPassword=randomBytes(24).toString("base64url");
 const target=await withTransaction(async db=>{
  const query=operator
   ? "SELECT u.id,u.agency_id FROM users u JOIN agencies a ON a.id=u.agency_id WHERE u.id=$1 AND u.role='master_agency' AND a.type='master' AND u.active"
   : "SELECT u.id,u.agency_id FROM users u JOIN agencies a ON a.id=u.agency_id WHERE u.id=$1 AND u.active AND u.role IN ('master_agency','sub_agency') AND (u.agency_id=$2 OR (a.type='sub' AND a.parent_agency_id=$2))";
  const row=(await db.query(query,operator?[id]:[id,req.auth!.agencyId])).rows[0];
  if(!row)throw httpError(404,"NOT_FOUND");
  await db.query("UPDATE users SET password_hash=$2,token_version=token_version+1,force_password_change=true WHERE id=$1",[id,hashPassword(temporaryPassword)]);
  await audit(db,req.auth!.sub,req.auth!.agencyId,"user.password_reset","user",id,{targetAgencyId:row.agency_id,after:{sessionsRevoked:true,forcePasswordChange:true}});
  return row;
 });
 res.json({id:target.id,temporaryPassword,oneTime:true,forcePasswordChange:true,sessionsRevoked:true});
}
passwordResetRouter.post("/api/admin/users/:id/reset-password",authenticate,roles("system_admin","back_office"),h((req,res)=>reset(req,res,true)));
passwordResetRouter.post("/api/dmc/users/:id/reset-password",authenticate,roles("master_agency"),h((req,res)=>reset(req,res,false)));
