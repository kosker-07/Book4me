import { t } from "./i18n.js";
import { exportControl } from "./export-control.js";

// DMC panel (master_agency only): own sub-agencies (create, activate, credit limit, bulk margin) and credit approvals.
// No inline styles (CSP style-src 'self').
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const dateTR=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d/.test(s)?s.slice(8,10)+'.'+s.slice(5,7)+'.'+s.slice(0,4):'—';
const errorText={INVALID_MARKUP:'dmc.error.invalidMarkup',INVALID_CREDIT_LIMIT:'dmc.error.invalidCreditLimit',SUBAGENCY_INACTIVE:'dmc.error.subagencyInactive',
  INVALID_SUBAGENCY:'dmc.error.invalidSubagency',ALLOTMENT_UNAVAILABLE:'dmc.error.allotmentUnavailable',PRICE_CHANGED:'dmc.error.priceChanged'};
function input(name,type,value,attrs={}){const i=document.createElement('input');i.name=name;i.type=type;i.value=value===null||value===undefined?'':String(value);for(const[k,v]of Object.entries(attrs))i.setAttribute(k,v);return i}
const say=(ctx,e)=>ctx.message(Object.hasOwn(errorText,e.code)?t(errorText[e.code]):ctx.errText(e));

export async function dmcSubagencies(ctx){
  const {view,card,btn,api,message,download,errText}=ctx;
  const form=node('form'),name=input('name','text','',{required:'',maxlength:'200','aria-label':t('dmc.subagencies.name'),'data-testid':'dmc-sub-name'});
  const add=node('button',t('dmc.subagencies.add'),'primary');add.type='submit';
  const row=node('div',undefined,'row');row.append(name,add);form.append(row);
  form.onsubmit=async ev=>{ev.preventDefault();try{await api('/api/dmc/subagencies',{method:'POST',body:{name:name.value.trim()}});message('');await refresh()}catch(e){say(ctx,e)}};
  const list=node('div',undefined,'scroll');
  // UI-EXPORT-1 (#889): Download of the DMC's own sub-agencies (the list has no filter, the file is the whole list)
  const exporter=download?exportControl({path:'/api/dmc/subagencies',name:'bed4book-subagencies',formats:['xlsx','csv','pdf'],download,message,errText,testid:'subagencies-export'}):null;
  view().append(card(t('dmc.subagencies.new'),form),card(t('dmc.subagencies.title'),exporter?(()=>{const w=node('div');w.append(exporter,list);return w})():list));
  async function refresh(){
    const items=(await api('/api/dmc/subagencies')).items||[];list.replaceChildren();
    if(!items.length){list.append(node('p',t('dmc.subagencies.empty'),'empty'));return}
    const table=node('table',undefined,'list');table.dataset.testid='dmc-sub-table';const head=node('tr');
    for(const x of[t('dmc.subagencies.name'),t('dmc.subagencies.status'),t('dmc.subagencies.creditLimit'),t('dmc.subagencies.profitRate'),''])head.append(node('th',x));table.append(head);
    for(const s of items){
      const tr=node('tr'),limit=input('limit','number',s.credit_limit_eur,{min:'0',step:'0.01','aria-label':t('dmc.subagencies.creditLimit')+' — '+s.name,placeholder:t('dmc.subagencies.noLimit')});
      const markup=input('markup','number','',{min:'0',max:'100',step:'0.001','aria-label':t('dmc.subagencies.profitRate')+' — '+s.name,placeholder:t('dmc.subagencies.keep')});
      const all=input('publishAll','checkbox','',{'aria-label':t('dmc.subagencies.openAll')+' — '+s.name});const allL=node('label',undefined,'small');allL.append(all,node('span',t('dmc.subagencies.openAll')));
      const status=btn(s.active?t('dmc.subagencies.active'):t('dmc.subagencies.passive'),async()=>{try{await api('/api/dmc/subagencies/'+s.id,{method:'PATCH',body:{active:!s.active}});await refresh()}catch(e){say(ctx,e)}});
      const save=btn(t('dmc.subagencies.save'),async()=>{try{
        const lim=limit.value.trim()===''?null:limit.value.trim();
        if(lim!==(s.credit_limit_eur??null))await api('/api/dmc/subagencies/'+s.id,{method:'PATCH',body:{creditLimitEur:lim}});
        if(markup.value.trim()!==''){const r=await api('/api/dmc/subagencies/'+s.id+'/markup',{method:'PUT',body:{markupPercent:Number(markup.value),publishAll:all.checked}});
          message(s.name+': '+r.updated+' '+t('dmc.subagencies.updated')+(r.published?', '+r.published+' '+t('dmc.subagencies.created'):'')+(r.skippedNoTerms?', '+r.skippedNoTerms+' '+t('dmc.subagencies.skipped'):'')+'.')}
        else message(s.name+' '+t('dmc.subagencies.saved'));
        await refresh()}catch(e){say(ctx,e)}},true);
      const tdName=node('td',s.name),tdS=node('td'),tdL=node('td'),tdM=node('td'),tdA=node('td');
      tdS.append(status);tdL.append(limit);tdM.append(markup,allL);tdA.append(save);tr.append(tdName,tdS,tdL,tdM,tdA);table.append(tr);
    }
    list.append(table,node('p',t('dmc.subagencies.hint'),'muted small'));
  }
  await refresh();
}

export async function dmcApprovals(ctx){
  const {view,card,btn,api,message}=ctx;
  const box=node('div',undefined,'scroll');view().append(card(t('dmc.approvals.title'),box));
  async function refresh(){
    const items=(await api('/api/dmc/credit-approvals')).items||[];box.replaceChildren();
    if(!items.length){box.append(node('p',t('dmc.approvals.empty'),'empty'));return}
    const table=node('table',undefined,'list');table.dataset.testid='dmc-approvals';const head=node('tr');
    for(const x of[t('dmc.approvals.booking'),t('dmc.approvals.agency'),t('dmc.approvals.hotel'),t('dmc.approvals.dates'),t('dmc.approvals.amount'),''])head.append(node('th',x));table.append(head);
    for(const b of items){
      const tr=node('tr'),act=node('td');
      const decide=async(kind)=>{try{await api('/api/dmc/credit-approvals/'+b.id+'/'+kind,{method:'POST'});message(b.booking_no+(kind==='approve'?' '+t('dmc.approvals.approved'):' '+t('dmc.approvals.rejected')));await refresh()}catch(e){say(ctx,e)}};
      act.append(btn(t('dmc.approvals.approve'),()=>decide('approve'),true),btn(t('dmc.approvals.reject'),()=>decide('reject')));
      tr.append(node('td',b.booking_no),node('td',b.agency_name),node('td',b.hotel_name),node('td',dateTR(b.check_in)+' → '+dateTR(b.check_out)),node('td',b.total+' '+b.currency),act);table.append(tr);
    }
    box.append(table,node('p',t('dmc.approvals.hint'),'muted small'));
  }
  await refresh();
}
