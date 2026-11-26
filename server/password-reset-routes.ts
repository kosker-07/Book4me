// S1.12 / S1-123: admin-issued one-time passwords, tenant-scoped, audited.
import {Router} from "express";
import {randomBytes} from "node:crypto";
import {withTransaction} from "./db";
import {authenticate,roles,uuidParam,httpError,audit} from "./http";
import {hashPassword} from "./security";
import {requireDepartment} from "./operator-departments";
import {h} from "./admin-routes";
export const passwordResetRouter=Router();
// S1-123: one scope fragment for the list and the reset, so the two cannot drift.
// $1 is the caller's (master) agency id.
const DMC_USER_SCOPE="u.active AND u.role IN ('master_agency','sub_agency') AND (u.agency_id=$1 OR (a.type='sub' AND a.parent_agency_id=$1))";
async function reset(req: Parameters<Parameters<typeof h>[0]>[0],res: Parameters<Parameters<typeof h>[0]>[1],operator:boolean){
 const id=uuidParam(req);
 const temporaryPassword=randomBytes(24).toString("base64url");
 const target=await withTransaction(async db=>{
  const query=operator
   ? "SELECT u.id,u.agency_id FROM users u JOIN agencies a ON a.id=u.agency_id WHERE u.id=$1 AND u.role='master_agency' AND a.type='master' AND u.active"
   : "SELECT u.id,u.agency_id FROM users u JOIN agencies a ON a.id=u.agency_id WHERE u.id=$2 AND "+DMC_USER_SCOPE;
  const row=(await db.query(query,operator?[id]:[req.auth!.agencyId,id])).rows[0];
  if(!row)throw httpError(404,"NOT_FOUND");
  await db.query("UPDATE users SET password_hash=$2,token_version=token_version+1,force_password_change=true WHERE id=$1",[id,hashPassword(temporaryPassword)]);
  await audit(db,req.auth!.sub,req.auth!.agencyId,"user.password_reset","user",id,{targetAgencyId:row.agency_id,after:{sessionsRevoked:true,forcePasswordChange:true}});
  return row;
 });
 res.json({id:target.id,temporaryPassword,oneTime:true,forcePasswordChange:true,sessionsRevoked:true});
}
passwordResetRouter.get("/api/dmc/users",authenticate,roles("master_agency"),h(async(req,res)=>{
 const raw=typeof req.query.search==="string"?req.query.search.trim():"";
 if(raw.length>100)throw httpError(400,"INVALID_FILTER");
 const pattern=raw?"%"+raw.replace(/[\\%_]/g,c=>"\\"+c)+"%":null;
 const items=await withTransaction(async db=>{
  const result=await db.query(
   `SELECT u.id,u.email,u.role,u.agency_id,a.name AS agency_name,u.force_password_change,
           split_part(u.email,'@',1) AS name
      FROM users u JOIN agencies a ON a.id=u.agency_id
     WHERE ${DMC_USER_SCOPE}${pattern?" AND (u.email ILIKE $2 OR split_part(u.email,'@',1) ILIKE $2)":""}
     ORDER BY a.name,u.email,u.id`,
   pattern?[req.auth!.agencyId,pattern]:[req.auth!.agencyId]);
  return result.rows.map(r=>({id:r.id,email:r.email,name:r.name,role:r.role,agencyId:r.agency_id,agencyName:r.agency_name,forcePasswordChange:r.force_password_change}));
 });
 res.json({items});
}));
// S1-018: the operator reset path only targets master-agency (DMC) users, so it belongs to Commercial.
passwordResetRouter.post("/api/admin/users/:id/reset-password",authenticate,roles("system_admin","back_office"),requireDepartment("commercial","commercial","edit"),h((req,res)=>reset(req,res,true)));
passwordResetRouter.post("/api/dmc/users/:id/reset-password",authenticate,roles("master_agency"),h((req,res)=>reset(req,res,false)));
