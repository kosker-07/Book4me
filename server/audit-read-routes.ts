// F6 S1.12/S1-124 and S1.7/S1-063 — scoped audit read API.
// Scope is imposed in SQL before pagination; user-supplied filters cannot widen it.
import {Router} from "express";
import {pool} from "./db";
import {authenticate,roles,httpError,AuthedRequest} from "./http";
import {h} from "./admin-routes";
import { authenticateSupport } from "./support-mode";
import { assertExportSize, EXPORT_MAX_ROWS, exportFilters, exportFormat, exportRows } from "./export";
export const auditReadRouter=Router();
const AUDIT_EXPORT_COLUMNS = ["id", "created_at", "actor_id", "agency_id", "action", "entity_type", "entity_id", "target_agency_id", "before", "after"];
/** The audit read query, shared by the screen routes and the report registry (ATLAS-EXPORT-1) so a file
 *  can never see a different scope than the list it came from. */
export function auditQuery(scope: "operator"|"dmc"|"agency", q: Record<string, unknown>, agencyId: string | null) {
 const dates=[q.from,q.to].map(v=>v===undefined?null:typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))?v:"INVALID");
 if(dates.includes("INVALID")||(dates[0]&&dates[1]&&dates[0]>dates[1]))throw httpError(400,"INVALID_DATE_RANGE");
 const filters=[q.actor,q.action,q.entity];
 if(filters.some(v=>v!==undefined&&(typeof v!=="string"||v.length>120)))throw httpError(400,"INVALID_AUDIT_FILTER");
 const args:unknown[]=[agencyId,dates[0],dates[1],q.actor??null,q.action??null,q.entity??null];
 // DMC audit: only genuine actions by DMC/sub users in its hierarchy; never platform/support actors.
 // Sub-agency audit: only actions by users belonging to its own sub-agency.
 const scopeSql=scope==="operator"?"($1::uuid IS NULL OR TRUE)":scope==="dmc"
 ? "actor.role IN ('master_agency','sub_agency') AND (actor.agency_id=$1::uuid OR (own.type='sub' AND own.parent_agency_id=$1::uuid)) AND l.agency_id=actor.agency_id"
 : "actor.role='sub_agency' AND actor.agency_id=$1::uuid AND l.agency_id=$1::uuid";
 const where=`WHERE (${scopeSql}) AND ($2::date IS NULL OR l.created_at >= $2::date) AND ($3::date IS NULL OR l.created_at < ($3::date + INTERVAL '1 day')) AND ($4::text IS NULL OR l.actor_id::text=$4::text) AND ($5::text IS NULL OR l.action=$5::text) AND ($6::text IS NULL OR l.entity_type=$6::text)`;
 const from=`FROM audit_logs l JOIN users actor ON actor.id=l.actor_id LEFT JOIN agencies own ON own.id=actor.agency_id ${where}`;
 const select=`SELECT l.id,l.created_at,l.actor_id,l.agency_id,l.action,l.entity_type,l.entity_id,l.target_agency_id,l.before,l.after ${from} ORDER BY l.created_at DESC,l.id DESC`;
 return { args, from, select };
}
const get=(scope:"operator"|"dmc"|"agency")=>h(async(req,res)=>{
 const q=req.query;
 const format=exportFormat(q as Record<string,unknown>);
 const limit=q.limit===undefined?50:Number(q.limit),offset=q.offset===undefined?0:Number(q.offset);
 if(!format&&(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>1000000))throw httpError(400,"INVALID_PAGINATION");
 const {args,from,select}=auditQuery(scope,q as Record<string,unknown>,req.auth!.agencyId);
 // A file ignores the screen pagination: every filtered row, or a 413 when the set is over the cap.
 if(format){
  const all=await pool.query(`${select} LIMIT ${EXPORT_MAX_ROWS+1}`,args);
  assertExportSize(all.rows);
  return exportRows(req,res,{name:"audit",columns:AUDIT_EXPORT_COLUMNS,rows:all.rows,format,filters:exportFilters(q as Record<string,unknown>)});
 }
 const items=await pool.query(`${select} LIMIT $7::int OFFSET $8::int`,[...args,limit,offset]);
 const total=await pool.query(`SELECT count(*)::int AS count ${from}`,args.slice(0,6));
 res.json({items:items.rows,total:total.rows[0]?.count??0,limit,offset});
});
auditReadRouter.get("/api/admin/audit",authenticate,roles("system_admin","back_office"),get("operator"));
auditReadRouter.get("/api/dmc/audit",authenticateSupport,roles("master_agency"),get("dmc"));
auditReadRouter.get("/api/agency/audit",authenticate,roles("sub_agency"),get("agency"));
