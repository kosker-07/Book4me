import { t } from "./i18n.js";
// Excel contract import screen: choose file -> preview (no inventory saved) -> terms + hotel selection -> confirm.
// No inline styles (CSP style-src 'self'); uses the existing card/list/chip/danger classes.
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const errorText={INVALID_XLSX:'Dosya okunamadı. Geçerli bir .xlsx sözleşme dosyası seçin.',FILE_TOO_LARGE:'Dosya 10 MB sınırını aşıyor.',NO_HOTELS_FOUND:'Dosyada otel/oda bloğu bulunamadı.',
  DUPLICATE_IMPORT:'Bu dosya daha önce yüklenmiş.',ALREADY_CONFIRMED:'Bu önizleme zaten kaydedildi.',INVALID_RATE_PLAN_TERMS:'İptal ve ödeme koşulları eksik veya geçersiz.',
  OWNER_AGENCY_REQUIRED:'Sözleşmenin ait olduğu DMC\'yi seçin.',TOO_MANY_NIGHTS:'Dosyada çok fazla gece var; dosyayı bölün.',FILE_REQUIRED:'Dosya seçin.'};
const issueText={NO_ROOM_PRICE:'Çift kişilik oda fiyatı yok',INVALID_DATE_RANGE:'Geçersiz tarih aralığı',OVERLAPPING_PERIOD_LAST_WINS:'Dönemler çakışıyor, sonraki dönem geçerli',INVALID_CURRENCY:'Para birimi okunamadı',NO_HOTEL_NAME:'Otel adı okunamadı'};
const dateTR=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d/.test(s)?s.slice(8,10)+'.'+s.slice(5,7)+'.'+s.slice(0,4):'—';

async function upload(file,ownerAgencyId){
  const q=ownerAgencyId?'?ownerAgencyId='+encodeURIComponent(ownerAgencyId):'';
  const res=await fetch('/api/contracts/import/preview'+q,{method:'POST',body:file,cache:'no-store',credentials:'same-origin',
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

function combinationRows(room){
  const prices=room.prices||[];
  if(!prices.length)return [];
  const row=node('tr'),heading=node('td');
  heading.colSpan=8;row.dataset.testid='cp-room';
  const name=node('strong',room.roomType||room.name);
  const toggle=node('button',t('ci.showCombinationPrices'),'muted small');toggle.type='button';
  toggle.setAttribute('aria-expanded','false');heading.append(name,' ',toggle);row.append(heading);
  const detail=node('tr'),container=node('td');detail.hidden=true;detail.dataset.testid='cp-room-prices';container.colSpan=8;
  toggle.onclick=()=>{detail.hidden=!detail.hidden;toggle.setAttribute('aria-expanded',String(!detail.hidden))};
  const table=node('table',undefined,'list'),head=node('thead'),labels=node('tr');
  for(const key of ['ci.pricePeriod','ci.priceCombination','ci.priceAmount','ci.priceSource'])labels.append(node('th',t(key)));
  head.append(labels);const body=node('tbody');table.append(head,body);
  for(const p of prices){
    const tr=node('tr');tr.dataset.testid='cp-price';
    const amount=node('td',p.amount+(p.currency?' '+p.currency:' · '+t('ci.priceCurrencyMissing')));
    amount.dataset.testid='cp-amount';amount.dataset.amount=String(p.amount);amount.dataset.currency=p.currency||'';
    if(!p.currency)amount.dataset.currencyMissing='true';
    const source=node('td',p.source.sheet+'!'+p.source.cell);source.dataset.testid='cp-src';
    tr.append(node('td',dateTR(p.from)+' – '+dateTR(p.to)),node('td',p.combination.label),amount,source);body.append(tr);
  }
  container.append(table);detail.append(container);return [row,detail];
}

function previewTable(hotels,checks){
  const wrap=node('div',undefined,'scroll'),table=node('table',undefined,'list');table.dataset.testid='import-preview';
  const head=node('tr');for(const hx of['',t('ci.col.hotel'),t('ci.col.region'),t('ci.col.concept'),t('ci.col.currency'),t('ci.col.rooms'),t('ci.col.nights'),t("l10n.priceRange"),t('ci.col.issues')])head.append(node('th',hx));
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
    for(const r of h.rooms){const rr=node('tr','', 'small');rr.append(node('td'),node('td','↳ '+r.name,'muted'),node('td'),node('td'),node('td'),node('td'),node('td',r.nights),node('td',r.minPrice+' – '+r.maxPrice),node('td',dateTR(r.firstNight)+' → '+dateTR(r.lastNight),'muted'));body.append(rr,...combinationRows(r))}
  }
  table.append(body);wrap.append(table);return wrap;
}

export async function contractImport(ctx){
  const {view,card,btn,api,message,session}=ctx;
  const platform=['system_admin','back_office'].includes(session.user?.role);
  const form=node('form');form.dataset.testid='import-form';
  const file=input(t("l10n.contractFileXlsxAtMost"),'file','file','',{accept:'.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','data-testid':'import-file'});file.i.value='';
  let owner=null;
  if(platform){const agencies=((await api('/api/admin/agencies')).items||[]).filter(a=>a.type==='master');owner=select('DMC','ownerAgencyId',[['',t("l10n.select")],...agencies.map(a=>[a.id,a.name])],'');form.append(owner.l)}
  form.append(file.l,node('p',t("l10n.aPreviewIsShownFirst"),'muted small'));
  const go=node('button',t("l10n.preview"),'primary');go.type='submit';go.dataset.testid='import-preview-btn';form.append(go);
  const result=node('div');result.dataset.testid='import-preview-result';
  form.onsubmit=async ev=>{ev.preventDefault();message('');result.replaceChildren();const f=file.i.files?.[0];if(!f)return message(errorText.FILE_REQUIRED);
    if(platform&&!owner.i.value)return message(errorText.OWNER_AGENCY_REQUIRED);
    go.disabled=true;try{showPreview(ctx,result,await upload(f,owner?.i.value))}catch(e){say(ctx,e)}finally{go.disabled=false}};
  view().append(card(t("l10n.uploadContractExcel"),form),result);
  await history(ctx);
}

function importResolutions(ctx,data,onChange){
  const {api,message}=ctx;
  const panel=node('section');panel.dataset.testid='import-resolutions';
  const items=node('div');let pending=false;
  let unread=data.unread||[],questions=data.questions||[];
  const open=()=>unread.some(row=>row.resolution==null)||questions.some(row=>row.answer==null);
  const draw=()=>{
    panel.hidden=!unread.length&&!questions.length;
    items.replaceChildren();
    const unresolved=[],answers=[];
    for (const row of unread){
      const id=row.id||row.sheet+'!'+row.cell;
      const field=select(row.sheet+'!'+row.cell+' · '+(row.value??''),'unread',[
        ['',t('l10n.select')],['info',t('ci.unreadInfo')],['not_loaded',t('ci.unreadNotLoaded')]
      ],row.resolution||'');
      field.i.dataset.testid='import-unread-resolution';field.i.disabled=row.resolution!=null;
      if(!field.i.disabled)unresolved.push({id,field:field.i});
      items.append(field.l);
    }
    for(const row of questions){
      const id=row.id||row.sheet+'!'+row.cell, label=row.sheet+'!'+row.cell+' · '+(row.message||row.code);
      const field=row.choices?.length?select(label,'answer',[['',t('l10n.select')],...row.choices.map(v=>[v,v])],row.answer||''):
        input(label,'answer','text',row.answer||'',{maxlength:'500',...(row.answerType==='date_range'?{placeholder:'2027-04-01..2027-04-03'}:{})});
      field.i.dataset.testid='import-question-answer';field.i.disabled=row.answer!=null;
      if(!field.i.disabled)answers.push({id,field:field.i});
      items.append(field.l);
    }
    const apply=node('button',t('ci.saveResolutions'),'primary');
    apply.type='button';apply.dataset.testid='import-save-resolutions';
    const update=()=>{apply.disabled=pending||![...unresolved,...answers].some(row=>row.field.value.trim());};
    items.oninput=update;items.onchange=update;
    if(open())items.append(apply);
    update();
    apply.onclick=async()=>{
      if(apply.disabled)return;
      pending=true;update();onChange();
      try{
        const next=await api('/api/contracts/import/'+encodeURIComponent(data.importId)+'/resolve',{method:'PATCH',body:{
          unread:unresolved.filter(x=>x.field.value).map(x=>({id:x.id,resolution:x.field.value})),
          questions:answers.filter(x=>x.field.value.trim()).map(x=>({id:x.id,answer:x.field.value.trim()}))
        }});
        // Missing response fields never unlock final confirmation.
        if(!Array.isArray(next.unread)||!Array.isArray(next.questions))throw new Error(t('ci.unresolved'));
        unread=next.unread;questions=next.questions;
        pending=false;draw();message('');
      }catch(e){say(ctx,e)}finally{pending=false;update();onChange()}
    };
  };
  panel.append(node('h3',t('ci.resolutionTitle')),node('p',t('ci.unresolved'),'muted small'),items);
  draw();
  return {panel,blocked:()=>pending||open()};
}

function showPreview(ctx,root,data){
  root.dataset.importId=data.importId;
  const {card,btn,api,message}=ctx,checks=[];
  const skipped=data.skipped?.length?node('p','Okunmayan sayfalar: '+data.skipped.map(s=>s.sheet).join(', '),'muted small'):node('span');
  const terms=termsForm();
  let saving=false;
  const capacities=node('section'), capacityRows=[];
  capacities.dataset.testid='import-capacities';
  for(const hotel of data.hotels){
    for(const room of hotel.rooms){
      if(room.capacity||!room.nights)continue;
      const fields=[input(t('ci.adults'),'adults','number','',{min:'1',max:'14',step:'1'}),
        input(t('ci.children'),'children','number','',{min:'0',max:'10',step:'1'}),
        input(t('ci.infants'),'infants','number','',{min:'0',max:'10',step:'1'})];
      const row=node('div');row.append(node('p',hotel.name+' / '+room.name),...fields.map(f=>f.l));
      capacities.append(row);capacityRows.push({hotel:hotel.index,name:room.name,hotelName:hotel.name,fields,row});
    }
  }
  const selected=()=>checks.filter(c=>c.checked).map(c=>Number(c.dataset.index));
  const selectedCaps=()=>capacityRows.filter(c=>selected().includes(c.hotel));
  const invalidCapacity=c=>c.fields.some(f=>!f.i.value||!f.i.checkValidity());
  const blocked=()=>saving||resolutions.blocked()||!selected().length||selectedCaps().some(invalidCapacity);
  const sync=()=>{
    capacities.hidden=!selectedCaps().length;
    for(const cap of capacityRows)cap.row.hidden=!selected().includes(cap.hotel);
    save.disabled=blocked();approve.disabled=blocked();
  };
  const resolutions=importResolutions(ctx,data,sync);
  capacities.oninput=sync;
  let anomalies=Array.isArray(data.priceAnomalies)?data.priceAnomalies:[];
  let reviewRequired=data.priceReview?.state==='required';
  let reviewed=data.priceReview?.state==='approved';
  const review=node('div');
  const approve=btn(t('ci.approvePriceReview'),async()=>{
    if(blocked())return;
    saving=true;sync();
    try{
      await api('/api/contracts/import/'+encodeURIComponent(data.importId)+'/price-review',{method:'POST',body:{approve:true}});
      reviewRequired=false;
      reviewed=true;
      approve.hidden=true;
      message('');
    }catch(e){say(ctx,e)}finally{saving=false;sync()}
    if(reviewed)save.click();
  },false,'import-price-review-approve');
  approve.hidden=!reviewRequired;
  const renderReview=()=>{
    review.replaceChildren();
    if(!anomalies.length)return;
    review.dataset.testid='import-price-review';
    review.append(node('p',t('ci.priceReviewWarning'),'danger'));
    const list=node('ul');
    for(const a of anomalies){
      const p=a.price;
      const reference=t(a.method==='approved'?'ci.priceReviewPrior':'ci.priceReviewPeers');
      const examples=a.examples.map(x=>x.room+' '+x.cell.amount+' '+x.cell.currency+' ('+x.cell.source.sheet+'!'+x.cell.source.cell+')').join(', ');
      list.append(node('li',a.hotel+' / '+a.room+' · '+p.from+' → '+p.to+' · '+p.combination.label+' · '+p.source.sheet+'!'+p.source.cell+(p.reviewAnswerId?' · '+t('ci.enteredAmount'):'')+
        ' · '+p.amount+' '+p.currency+' / '+reference+' '+a.reference+' '+p.currency+' ('+a.deviationPercent+'%) · '+examples));
    }
    review.append(list,approve);
  };
  renderReview();
  const save=btn('Onayla ve kaydet',async()=>{const hotels=selected();if(blocked())return;
    const capacities=selectedCaps().map(c=>({hotel:c.hotelName,name:c.name,...Object.fromEntries(c.fields.map(f=>[f.i.name,Number(f.i.value)]))}));
    saving=true;sync();try{
      if(!reviewed && anomalies.some(a=>hotels.includes(a.hotelIndex))){
        const request=await api('/api/contracts/import/'+encodeURIComponent(data.importId)+'/price-review',{method:'POST',body:{request:true}});
        reviewed=request.priceReview?.state==='approved';
        if(!reviewed){reviewRequired=true;approve.hidden=false;message(t('ci.priceReviewWarning'));return}
      }
      const r=await api('/api/contracts/import/'+data.importId+'/confirm',{method:'POST',body:{...terms.value(),hotels,capacities}});
      const result=done(r);result.append(originalLink(data.importId));root.replaceChildren(card(t('ci.saved'),result));message('')}catch(e){
      if(e.code==='CONTRACT_PRICE_REVIEW_REQUIRED'||e.message==='CONTRACT_PRICE_REVIEW_REQUIRED'){
        reviewRequired=true;reviewed=false;
        try{
          const refreshed=await api('/api/contracts/import/'+encodeURIComponent(data.importId));
          anomalies=Array.isArray(refreshed.priceAnomalies)?refreshed.priceAnomalies:[];
          renderReview();approve.hidden=anomalies.length===0;
          message(t('ci.priceReviewWarning'));
        }catch(readError){say(ctx,readError)}
      }else say(ctx,e);
    }finally{saving=false;sync()}},true,'import-confirm');
  root.append(card('Önizleme · '+data.hotels.length+' otel',(()=>{const d=node('div');d.append(previewTable(data.hotels,checks),skipped,originalLink(data.importId),resolutions.panel,review);return d})()),
    card('İptal ve ödeme koşulları (zorunlu, tüm fiyat planlarına uygulanır)',(()=>{const d=node('div');d.append(terms.box,capacities,save);return d})()));
  for(const control of checks)control.onchange=sync;
  sync();
}

function done(r){
  const d=node('div');d.dataset.testid='import-result';
  for(const h of r.hotels)d.append(node('p',h.name+': '+h.rooms+' oda, '+h.nights+' gece'+(h.createdHotel?' (yeni otel, taslak)':'')));
  for(const s of r.skipped)d.append(node('p',s.name+': atlandı ('+s.reason+')','danger'));
  d.append(node('p','Yeni oteller "taslak" olarak açılır; Oteller ekranından kontrol edip yayına alın.','muted small'));
  return d;
}

function originalLink(id){
  const link=node('a',t('ci.downloadOriginal'));
  link.href='/api/contracts/import/'+encodeURIComponent(id)+'/original';
  link.download='';
  return link;
}

async function history(ctx){
  const {view,card,api}=ctx;
  let items=[];try{items=(await api('/api/contracts/imports')).items||[]}catch{return}
  if(!items.length)return;
  const tbl=node('table',undefined,'list');tbl.dataset.testid='import-history';const head=node('tr');for(const x of[t('ci.file'),t("l10n.status"),t("l10n.date"),t('ci.result'),t('ci.original')])head.append(node('th',x));tbl.append(head);
  for(const i of items.slice(0,20)){const tr=node('tr');const name=i.file_name,original=node('td','—');
    if(i.has_original)original.replaceChildren(originalLink(i.id));
    tr.append(node('td',name||'—'),node('td',i.status==='confirmed'?t('ci.saved'):t('ci.preview')),node('td',dateTR(String(i.created_at))),node('td',i.result?t('ci.hotelsN').replace('{n}',i.result.hotels.length):'—'),original);tbl.append(tr)}
  const w=node('div',undefined,'scroll');w.append(tbl);view().append(card(t('ci.recent'),w));
}

export function contractRevisionPanel(contractId, contractName){
  const panel=node('section');panel.dataset.testid='excel-revision-panel';
  panel.append(node('p',contractName,'chip'),node('p',t('ci.revisionReadOnly'),'muted small'));
  const form=node('form'), result=node('div');result.dataset.testid='excel-revision-result';
  const file=input(t('l10n.contractFileXlsxAtMost'),'revisionFile','file','',{accept:'.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','data-testid':'excel-revision-file'});
  const submit=node('button',t('ci.revisionCompare'),'primary');submit.type='submit';submit.disabled=true;submit.dataset.testid='excel-revision-compare';
  let busy=false;
  file.i.onchange=()=>{result.replaceChildren();submit.disabled=busy||!file.i.files?.length;};
  form.append(file.l,submit);
  form.onsubmit=async ev=>{
    ev.preventDefault();
    if(busy||!file.i.files?.length)return;
    busy=true;submit.disabled=true;file.i.disabled=true;result.replaceChildren();
    try{
      const res=await fetch('/api/admin/contracts/'+encodeURIComponent(contractId)+'/excel-revision-preview',{
        method:'POST',body:file.i.files[0],cache:'no-store',credentials:'same-origin',
        headers:{'Content-Type':'application/octet-stream','X-Requested-With':'bed4book'}
      });
      const data=await res.json();
      if(!res.ok){
        const key={REVISION_HOTEL_MISMATCH:'ci.revisionWrongHotel',REVISION_BASELINE_UNVERIFIED:'ci.revisionBaseline',
          REVISION_LIVE_PRICE_DRIFT:'ci.revisionLiveDrift'}[data.error];
        return result.append(node('p',key?t(key):t('ci.revisionFailed'),'danger'));
      }
      if(data.contractId!==contractId||data.readOnly!==true||!Array.isArray(data.differences))throw Error('invalid preview response');
      const kinds={price:'ci.revisionPrice',currency:'ci.revisionCurrency',added:'ci.revisionAdded',removed:'ci.revisionRemoved',
        ambiguous:'ci.revisionAmbiguous',unread:'ci.revisionUnread'};
      const rows=node('ul'), options=[];
      for(const d of data.differences){
        const item=node('li');
        item.append(node('strong',t(kinds[d.kind]||'ci.revisionUnread')));
        if(data.unresolvedCount===0 && d.kind==='price' && d.system?.length===1 && d.workbook?.length===1 &&
           d.supportedPrice===true && /^[0-9a-f]{64}$/.test(d.rowId)){
          const label=node('label'), option=node('input');option.type='checkbox';option.value=d.rowId;
          option.dataset.testid='excel-revision-select-row'; label.append(option,node('span',t('ci.revisionSelect')));
          item.append(label);options.push(option);
        }
        for(const [label,values] of [['ci.revisionCurrent',d.system],['ci.revisionWorkbook',d.workbook]]){
          for(const v of values||[]){
            const source=v.source?.sheet&&v.source?.cell?' ('+v.source.sheet+'!'+v.source.cell+')':'';
            item.append(node('p',t(label)+': '+[v.room,v.board,dateTR(v.from)+' → '+dateTR(v.to),v.combination,
              v.amount+' '+v.currency].join(' · ')+source));
          }
        }
        rows.append(item);
      }
      if(data.differences.length)result.append(rows);
      for(const row of data.capacities||[]){
        const triple=c=>[c.adults,c.children,c.infants].join('/');
        result.append(node('p',t('ci.revisionCapacity')+': '+row.room+' · '+triple(row.current)+' → '+triple(row.proposed)));
      }
      const notes=[...(data.unread||[]),...(data.questions||[]),...(data.warnings||[])];
      for(const row of notes)result.append(node('p',[row.sheet,row.cell,row.message||row.value||row.code].filter(Boolean).join(' · '),'danger'));
      if(!data.differences.length&&!data.capacities?.length&&!notes.length)result.append(node('p',t('ci.revisionNoDifference')));
      if(options.length){
        const payloadFile=file.i.files[0], action=node('div'), status=node('p');
        const warning=node('p',t('ci.revisionPriceWarning'),'danger');
        warning.dataset.testid='excel-revision-price-warning';
        warning.setAttribute('role','alert');
        status.setAttribute('role','status');
        const prepared=node('button',t('ci.revisionPrepare'),'primary');
        const second=node('button',t('ci.revisionSecondApproval'),'primary');
        const apply=node('button',t('ci.revisionApply'),'primary');
        for(const [b,n] of [[prepared,'prepare'],[second,'second'],[apply,'apply']]){b.type='button';b.dataset.testid='excel-revision-'+n;}
        let session=null,running=false,applied=false,priceApproved=false;
        const chosen=()=>options.filter(o=>o.checked).map(o=>o.value);
        const sync=()=>{
          prepared.disabled=running||!chosen().length||Boolean(session);
          warning.hidden=second.hidden=!session?.needsSecond||priceApproved||applied;
          apply.hidden=!session||(session.needsSecond&&!priceApproved)||applied;
          second.disabled=apply.disabled=running;
          for(const option of options)option.disabled=running||Boolean(session);
        };
        const call=async(part,body,headers)=>{
          const r=await fetch('/api/admin/contracts/'+encodeURIComponent(contractId)+'/excel-revision-'+part,{
            method:'POST',body,credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'bed4book',...headers}
          });
          const value=await r.json();
          if(!r.ok){const message={REVISION_PREVIEW_STALE:'ci.revisionLiveDrift',REVISION_NIGHT_CHANGED:'ci.revisionLiveDrift',
            REVISION_FILE_ALREADY_APPLIED:'ci.revisionAlreadyApplied',REVISION_UNSUPPORTED_RATE:'ci.revisionUnsupported'}[value.error];throw Error(t(message||'ci.revisionFailed'));}
          return value;
        };
        const act=operation=>async()=>{
          if(running||applied||!result.isConnected)return;
          running=true;file.i.disabled=true;submit.disabled=true;sync();
          try{await operation();}catch(e){status.textContent=e.message||t('ci.revisionFailed');}
          finally{running=false;file.i.disabled=false;submit.disabled=!file.i.files?.length;sync();}
        };
        prepared.onclick=act(async()=>{
          const pending=await call('prepare',payloadFile,{'Content-Type':'application/octet-stream','X-Revision-Version':data.version,
            'X-Revision-Selection':JSON.stringify(chosen()),'X-File-Name':encodeURIComponent(payloadFile.name)});
          if(typeof pending?.revisionId!=='string'||!pending.revisionId||!(/^[0-9a-f]{64}$/).test(pending.version)||
             typeof pending.needsSecond!=='boolean'||pending.applied!==false)throw Error(t('ci.revisionFailed'));
          session=pending;
          status.textContent=t('ci.revisionPrepared');
        });
        const command=()=>JSON.stringify({revisionId:session.revisionId,version:session.version,approve:true});
        second.onclick=act(async()=>{
          const approval=await call('price-review',command(),{'Content-Type':'application/json'});
          if(approval?.revisionId!==session.revisionId||approval.version!==session.version||approval.approved!==true||
             approval.applied!==false)throw Error(t('ci.revisionFailed'));
          priceApproved=true;status.textContent=t('ci.revisionSecondRecorded');
        });
        apply.onclick=act(async()=>{
          const done=await call('apply',command(),{'Content-Type':'application/json'});
          if(done.contractId!==contractId||!done.versionId||!Number.isInteger(done.updatedNights))throw Error(t('ci.revisionFailed'));
          applied=true;status.textContent=t('ci.revisionApplied')+' '+done.updatedNights;
        });
        for(const option of options)option.onchange=sync;
        action.append(prepared,warning,second,apply,status);result.append(action);sync();
      }
    }catch{result.append(node('p',t('ci.revisionFailed'),'danger'));}
    finally{busy=false;file.i.disabled=false;submit.disabled=!file.i.files?.length;}
  };
  panel.append(form,result);return panel;
}
