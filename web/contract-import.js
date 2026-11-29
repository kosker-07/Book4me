import { t } from "./i18n.js";
import { listFilter } from "./list-filter.js";
import { contractReadPreview, isReadPreview } from "./contract-preview.js";
// Excel contract import screen: choose file -> preview (nothing saved) -> terms + hotel selection -> confirm.
// No inline styles (CSP style-src 'self'); uses the existing card/list/chip/danger classes.
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const errorText={INVALID_XLSX:'Dosya okunamadı. Geçerli bir .xlsx sözleşme dosyası seçin.',FILE_TOO_LARGE:'Dosya 10 MB sınırını aşıyor.',NO_HOTELS_FOUND:'Dosyada otel/oda bloğu bulunamadı.',
  DUPLICATE_IMPORT:'Bu dosya daha önce yüklenmiş.',ALREADY_CONFIRMED:'Bu önizleme zaten kaydedildi.',INVALID_RATE_PLAN_TERMS:'İptal ve ödeme koşulları eksik veya geçersiz.',
  OWNER_AGENCY_REQUIRED:'Sözleşmenin ait olduğu DMC\'yi seçin.',TOO_MANY_NIGHTS:'Dosyada çok fazla gece var; dosyayı bölün.',FILE_REQUIRED:'Dosya seçin.'};
const issueText={NO_ROOM_PRICE:'Çift kişilik oda fiyatı yok',INVALID_DATE_RANGE:'Geçersiz tarih aralığı',OVERLAPPING_PERIOD_LAST_WINS:'Dönemler çakışıyor, sonraki dönem geçerli',INVALID_CURRENCY:'Para birimi okunamadı',NO_HOTEL_NAME:'Otel adı okunamadı'};
const dateTR=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d/.test(s)?s.slice(8,10)+'.'+s.slice(5,7)+'.'+s.slice(0,4):'—';

async function upload(file){ // S1-250/251: the owner comes from who uploads; the server derives it (OWN-2, PR #1265), so no owner id is sent. Until #1265 is merged a platform user's preview answers 400 OWNER_AGENCY_REQUIRED on the current base.
  const res=await fetch('/api/contracts/import/preview',{method:'POST',body:file,cache:'no-store',credentials:'same-origin',
    headers:{'Content-Type':'application/octet-stream','X-Requested-With':'bed4book','X-File-Name':encodeURIComponent(file.name).slice(0,200)}});
  let data={};try{data=await res.json()}catch{}
  if(!res.ok){const e=new Error(data.error||'HTTP_'+res.status);e.code=data.error||'HTTP_'+res.status;e.status=res.status;e.fields=data.fields;throw e}
  return data;
}
const say=(ctx,e)=>ctx.message(errorText[e.code]||ctx.errText(e));

function input(label,name,type,value,attrs={}){const l=node('label');l.append(node('span',label));const i=document.createElement(type==='select'?'select':'input');i.name=name;if(type!=='select'){i.type=type;i.value=String(value)}for(const[k,v]of Object.entries(attrs))i.setAttribute(k,v);l.append(i);return {l,i}}
function select(label,name,options,value){const s=input(label,name,'select');for(const[v,t]of options){const o=node('option',t);o.value=v;if(v===value)o.selected=true;s.i.append(o)}return s}

function termsForm(){
  const box=node('div',undefined,'fields');
  const parts=[input('Ücretsiz iptal (girişten kaç gün önceye kadar)','freeUntilDays','number',7,{min:'0',max:'365'}),
    select('İptal cezası türü','penaltyType',[['nights','Gece'],['percent','Yüzde']],'nights'),
    input('İptal cezası değeri','penaltyValue','number',1,{min:'1',max:'100'}),
    select('No-show cezası türü','noShowPenaltyType',[['nights','Gece'],['percent','Yüzde']],'percent'),
    input('No-show cezası değeri','noShowPenaltyValue','number',100,{min:'1',max:'100'}),
    input('Ödeme vadesi (girişten kaç gün önce)','dueDaysBeforeCheckIn','number',14,{min:'0',max:'365'})];
  for(const p of parts)box.append(p.l);
  const value=()=>{const v=Object.fromEntries(parts.map(p=>[p.i.name,p.i.value]));
    return {cancellationPolicy:{freeUntilDays:Number(v.freeUntilDays),penaltyType:v.penaltyType,penaltyValue:Number(v.penaltyValue),noShowPenaltyType:v.noShowPenaltyType,noShowPenaltyValue:Number(v.noShowPenaltyValue)},
      paymentTerms:{dueDaysBeforeCheckIn:Number(v.dueDaysBeforeCheckIn)}}};
  return {box,value};
}

function previewTable(hotels,checks){
  const wrap=node('div',undefined,'scroll'),table=node('table',undefined,'list');table.dataset.testid='import-preview';
  const head=node('tr');for(const hx of['','Otel','Bölge','Konsept','Para','Oda','Gece',t("l10n.priceRange"),'Uyarılar'])head.append(node('th',hx));
  const thead=node('thead');thead.append(head);table.append(thead);const body=node('tbody');
  for(const h of hotels){
    const tr=node('tr'),cb=document.createElement('input');cb.type='checkbox';cb.checked=h.rooms.length>0;cb.disabled=!h.rooms.length;cb.dataset.index=String(h.index);cb.setAttribute('aria-label',h.name+' seç');checks.push(cb);
    const td0=node('td');td0.append(cb);tr.append(td0,node('td',h.name),node('td',h.region||'—'),node('td',h.concept||'—'),node('td',h.currency));
    const nights=h.rooms.reduce((n,r)=>n+r.nights,0),min=Math.min(...h.rooms.map(r=>Number(r.minPrice))),max=Math.max(...h.rooms.map(r=>Number(r.maxPrice)));
    tr.append(node('td',h.rooms.length),node('td',nights),node('td',h.rooms.length?min.toFixed(2)+' – '+max.toFixed(2):'—'));
    const issues=node('td');
    for(const e of h.errors.slice(0,5))issues.append(node('div',(e.room?e.room.slice(0,40)+': ':'')+(issueText[e.code]||e.code),'danger small'));
    if(h.errors.length>5)issues.append(node('div','+'+(h.errors.length-5)+' hata','danger small'));
    if(h.warnings.length)issues.append(node('div',h.warnings.length+' uyarı','muted small'));
    if(!h.errors.length&&!h.warnings.length)issues.append(node('span','Sorun yok','chip'));
    tr.append(issues);body.append(tr);
    for(const r of h.rooms){const rr=node('tr','', 'small');rr.append(node('td'),node('td','↳ '+r.name,'muted'),node('td'),node('td'),node('td'),node('td'),node('td',r.nights),node('td',r.minPrice+' – '+r.maxPrice),node('td',dateTR(r.firstNight)+' → '+dateTR(r.lastNight),'muted'));body.append(rr)}
  }
  table.append(body);wrap.append(table);return wrap;
}

export async function contractImport(ctx){
  const {view,card,btn,api,message,session}=ctx;
  const platform=['system_admin','back_office'].includes(session.user?.role);
  const form=node('form');form.dataset.testid='import-form';
  const file=input(t("l10n.contractFileXlsxAtMost"),'file','file','',{accept:'.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','data-testid':'import-file'});file.i.value='';
  // S1.26 (S1-250): the owner is derived from who loads the contract; it is shown, never chosen
  const ownerText=node('p',t("own.owner")+': '+t(platform?"own.ownerBed4book":"own.ownerOwn"),'muted');ownerText.dataset.testid='owner-readonly';form.append(ownerText);
  form.append(file.l,node('p',t("l10n.aPreviewIsShownFirst"),'muted small'));
  const go=node('button',t("l10n.preview"),'primary');go.type='submit';go.dataset.testid='import-preview-btn';form.append(go);
  const result=node('div');
  form.onsubmit=async ev=>{ev.preventDefault();message('');result.replaceChildren();const f=file.i.files?.[0];if(!f)return message(errorText.FILE_REQUIRED);
    go.disabled=true;try{showPreview(ctx,result,await upload(f))}catch(e){say(ctx,e)}finally{go.disabled=false}};
  view().append(card(t("l10n.uploadContractExcel"),form),result);
  await history(ctx);
}

function showPreview(ctx,root,data){
  if(isReadPreview(data))return showReadPreview(ctx,root,data); // S1.36 reader (#1580): prices with source cells, unread + questions to resolve
  const {card,btn,api,message}=ctx,checks=[];
  const skipped=data.skipped?.length?node('p','Okunmayan sayfalar: '+data.skipped.map(s=>s.sheet).join(', '),'muted small'):node('span');
  const terms=termsForm();
  const save=btn('Onayla ve kaydet',async()=>{const hotels=checks.filter(c=>c.checked).map(c=>Number(c.dataset.index));if(!hotels.length)return message('En az bir otel seçin.');
    save.disabled=true;try{const r=await api('/api/contracts/import/'+data.importId+'/confirm',{method:'POST',body:{...terms.value(),hotels}});
      root.replaceChildren(card(t('ci.saved'),done(r)));message('')}catch(e){say(ctx,e)}finally{save.disabled=false}},true,'import-confirm');
  root.append(card(t('ci.preview')+' · '+t('ci.hotelsN').replace('{n}',data.hotels.length),(()=>{const d=node('div');d.append(previewTable(data.hotels,checks),skipped);return d})()),
    card('İptal ve ödeme koşulları (zorunlu, tüm fiyat planlarına uygulanır)',(()=>{const d=node('div');d.append(terms.box,save);return d})()));
}

// #1582 (S1.36 items 2-4): Confirm stays disabled until the unread list and the questions are resolved (saved on the server); the server refuses
// a confirm with anything open (400 IMPORT_UNRESOLVED) and that reason is shown too
function showReadPreview(ctx,root,data){
  const {card,btn,api,message}=ctx;
  root.replaceChildren();
  const checks=[];
  const pick=node('div',undefined,'cp-pick');pick.dataset.testid='cp-pick';
  (data.hotels||[]).forEach((h,i)=>{const l=node('label','', 'perm-check');const cb=document.createElement('input');cb.type='checkbox';cb.checked=true;cb.dataset.index=String(h.index??i);
    cb.setAttribute('aria-label',(h.name||'')+' '+t('cp.select'));checks.push(cb);l.append(cb,node('span',h.name||'—'));pick.append(l)});
  const terms=termsForm();
  const save=btn(t('cp.confirm'),async()=>{const hotels=checks.filter(c=>c.checked).map(c=>Number(c.dataset.index));if(!hotels.length)return message(t('cp.pickOne'));
    save.disabled=true;try{const r=await api('/api/contracts/import/'+data.importId+'/confirm',{method:'POST',body:{...terms.value(),hotels}});
      root.replaceChildren(card(t('ci.saved'),done(r)));message('')}catch(e){message(e.code==='IMPORT_UNRESOLVED'?t('cp.unresolved'):(errorText[e.code]||ctx.errText(e)));save.disabled=false}},true,'import-confirm');
  const why=node('p','', 'muted small');why.dataset.testid='cp-confirm-why';
  const gate=open=>{save.disabled=open>0;why.textContent=open>0?t('cp.confirmBlocked'):'';};
  const preview=contractReadPreview({data,api,message,gate,errText:e=>errorText[e.code]||ctx.errText(e),onSaved:next=>showReadPreview(ctx,root,{...next,importId:next.importId??data.importId})});
  root.append(card(t('ci.preview')+' · '+t('ci.hotelsN').replace('{n}',(data.hotels||[]).length),preview),
    card(t('cp.termsTitle'),(()=>{const d=node('div');d.append(pick,terms.box,save,why);return d})()));
  gate((data.unread||[]).filter(u=>u.resolution!=='info'&&u.resolution!=='not_loaded').length+(data.questions||[]).filter(q=>q.answer===null||q.answer===undefined||q.answer==='').length);
}

function done(r){
  const d=node('div');d.dataset.testid='import-result';
  for(const h of r.hotels)d.append(node('p',h.name+': '+h.rooms+' oda, '+h.nights+' gece'+(h.createdHotel?' (yeni otel, taslak)':'')));
  for(const s of r.skipped)d.append(node('p',s.name+': atlandı ('+s.reason+')','danger'));
  d.append(node('p','Yeni oteller "taslak" olarak açılır; Oteller ekranından kontrol edip yayına alın.','muted small'));
  return d;
}

async function history(ctx){
  const {view,card,api}=ctx;
  let items=[];try{items=(await api('/api/contracts/imports')).items||[]}catch{return}
  if(!items.length)return;
  const tbl=node('table',undefined,'list');tbl.dataset.testid='import-history';const head=node('tr');for(const x of[t('ci.file'),t("l10n.status"),t("l10n.date"),t('ci.result')])head.append(node('th',x));
  const hotelsOf=i=>(i.result?.hotels??[]).map(h=>h.name??h.hotel_name??'').join(' ');
  const draw=rows=>{tbl.replaceChildren(head);
    for(const i of rows.slice(0,20)){const tr=node('tr');tr.dataset.testid='import-row';const name=i.file_name;
      tr.append(node('td',name||'—'),node('td',i.status==='confirmed'?t('ci.saved'):t('ci.preview')),node('td',dateTR(String(i.created_at))),node('td',i.result?t('ci.hotelsN').replace('{n}',i.result.hotels.length):'—'));tbl.append(tr)}};
  // #1207 part E: shared filter panel (hotel, period, status). Exception count is not on the list rows: marked "server filter missing".
  const panel=listFilter({id:'imp',userId:ctx.session?.user?.id??'me',
    dateTypes:[{key:'created_at',label:t('l10n.date')}],
    fields:[{key:'status',label:t('l10n.status'),type:'select',options:[['confirmed',t('ci.saved')],['preview',t('ci.preview')]],match:(i,v)=>(i.status==='confirmed')===(v==='confirmed')},
      {key:'hotel',label:t('lf.hotel'),type:'text',get:hotelsOf},{key:'exceptions',label:t('lf.exceptions'),type:'text',serverMissing:'#1286'}],
    search:i=>`${i.file_name??''} ${hotelsOf(i)}`,
    csv:{name:'contract-imports.csv',columns:[{key:'file_name',label:t('ci.file')},{label:t('l10n.status'),get:i=>i.status==='confirmed'?t('ci.saved'):t('ci.preview')},{label:t('l10n.date'),get:i=>String(i.created_at??'').slice(0,10)},{label:t('ci.result'),get:i=>i.result?t('ci.hotelsN').replace('{n}',i.result.hotels.length):''}]},
    onChange:()=>draw(panel.apply(items))});
  draw(panel.apply(items));
  const w=node('div',undefined,'scroll');w.append(tbl);const lay=node('div',undefined,'lf-layout');lay.append(panel.el,w);view().append(card('Son yüklemeler',lay));
}
