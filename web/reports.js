import {exportControl} from './export-control.js';
import { getLanguage, t } from "./i18n.js";
import { listFilter } from "./list-filter.js";
// Sales report (filters, EUR totals, CSV) and, for system_admin, the integration registry. No inline styles.
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const dateTR=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d/.test(s)?s.slice(8,10)+'.'+s.slice(5,7)+'.'+s.slice(0,4):'—';
// #946 review F2: built at call time, never at module load — a language switch re-opens the page without reloading this module
const statusTR=()=>({pending:t("rp.st.pending"),approved:t("l10n.approved"),rejected:t("rp.st.rejected"),cancelled:t("l10n.cancelled"),draft:t("rp.st.draft"),awaiting_credit_approval:t("l10n.awaitingCreditApproval")});
export function labelled(text,el){const l=node('label');l.append(node('span',text),el);return l}
export function input(name,type,value=''){const i=document.createElement('input');i.name=name;i.type=type;i.value=value;return i}

export async function reports(ctx){
  const {view,card,btn,api,message,errText,download}=ctx;
  const from=input('from','date'),to=input('to','date'),status=document.createElement('select');status.name='status';
  for(const[v,tx]of[['',t("l10n.all")],...Object.entries(statusTR())]){const o=node('option',tx);o.value=v;status.append(o)}
  const filters=node('div',undefined,'fields');filters.append(labelled(t("l10n.checkInDateFrom"),from),labelled(t("l10n.checkInDateTo"),to),labelled(t("l10n.status"),status));
  const qs=()=>{const p=new URLSearchParams();if(from.value)p.set('from',from.value);if(to.value)p.set('to',to.value);if(status.value)p.set('status',status.value);const s=p.toString();return s?'?'+s:''};
  const out=node('div');
  // #1207 part E: the shared filter panel refines the rows the server returned (date range and status stay server filters above).
  // Fields the report rows do not carry stay visible and marked "server filter missing". Never filters silently above 500 rows.
  let last=null;
  const panel=listFilter({id:'rp',userId:ctx.session?.user?.id??'me',
    fields:[{key:'hotel_name',label:t('lf.hotel'),type:'text'},{key:'party',label:t('lf.agency'),type:'text',get:b=>`${b.seller??''} ${b.buyer??''}`},
      {key:'currency',label:t('lf.currency'),type:'text',get:b=>String(b.currency??'').trim()},
      {key:'region',label:t('lf.region'),type:'text',serverMissing:'#1287'},{key:'product_type',label:t('lf.productType'),type:'text',serverMissing:'#1287'}],
    search:b=>`${b.booking_no} ${b.hotel_name} ${b.seller??''} ${b.buyer??''}`,
    csv:{name:'bed4book-report-filtered.csv',columns:[{key:'booking_no',label:t('rp.col.no')},{key:'hotel_name',label:t('lf.hotel')},{key:'check_in',label:t('lf.checkIn'),get:b=>String(b.check_in??'').slice(0,10)},{key:'check_out',label:t('lf.checkOut'),get:b=>String(b.check_out??'').slice(0,10)},{key:'seller',label:t('rp.col.seller')},{key:'buyer',label:t('rp.col.buyer')},{key:'total',label:t('rp.col.amount'),get:b=>`${b.total} ${String(b.currency??'').trim()}`.trim()}]},
    onChange:()=>{if(last)drawOut()}});
  const drawOut=()=>{out.replaceChildren();const rows=panel.apply(last.items);render(out,{...last,items:rows},panel.isActive());};
  const run=async()=>{message('');out.replaceChildren();try{last=await api('/api/reports/sales'+qs());drawOut()}catch(e){message(e.code==='INVALID_REPORT_FILTER'?'Filtre geçersiz.':errText(e))}};
  const actions=node('div',undefined,'actions');
  actions.append(btn(t("l10n.showReport"),run,true,'report-run'),exportControl({path:'/api/reports/sales',params:()=>({from:from.value,to:to.value,status:status.value}),name:'bed4book-sales',formats:['xlsx','csv','pdf'],download,message,errText,testid:'report-export'})); // UI-EXPORT-1 (#889): the shared control replaces the one-off CSV button (same filters, server export layer)
  const box=node('div');box.append(filters,actions);
  const layout=node('div',undefined,'lf-layout');layout.append(panel.el,out);
  view().append(card(t("l10n.salesReport"),box),layout);
  await run();
}

function render(root,r,filtered){
  const tot=r.totals,sum=node('div',undefined,'grid');
  for(const[label,value]of[[t("l10n.booking"),tot.bookings],[t("l10n.countedExcludingCancelledRejected"),tot.countedBookings],[t("l10n.totalEur"),tot.totalEur]]){const c=node('div',undefined,'card');c.append(node('div',label,'muted small'),node('div',value,'metric'));sum.append(c)}
  if(filtered){const n=node('p',t('lf.totalsAllRows'),'crm-note');n.dataset.testid='report-totals-note';root.append(n)} // the cards are the server's totals for ALL rows: said, never summed on the client
  root.append(sum);
  if(tot.missingRate){const n=node('p',t('rp.missingRate').replace('{n}',tot.missingRate),'danger small');n.dataset.testid='report-missing-rate';root.append(n)} // #946 review 1: tot, not t (the i18n function)
  if(!r.items.length){root.append(node('p',t("l10n.noBookingsMatchTheseFilters"),'empty'));return}
  const w=node('div',undefined,'scroll'),tb=node('table',undefined,'list');tb.dataset.testid='report-table';const head=node('tr');
  for(const x of[t('rp.col.no'),t("l10n.status"),t('rp.col.checkIn'),t('rp.col.checkOut'),t('rp.col.hotel'),t('rp.col.seller'),t('rp.col.buyer'),t('rp.col.amount'),t('rp.col.eur')])head.append(node('th',x));tb.append(head);
  for(const b of r.items){const tr=node('tr');tr.append(node('td',b.booking_no),node('td',statusTR()[b.status]||b.status),node('td',dateTR(b.check_in)),node('td',dateTR(b.check_out)),
    node('td',b.hotel_name),node('td',b.seller),node('td',b.buyer),node('td',b.total+' '+String(b.currency).trim()),node('td',b.total_eur??'—'));tb.append(tr)}
  w.append(tb);root.append(w);
}

export async function integrations(ctx){
  const {view,card,btn,api,message,errText}=ctx;
  const label=key=>t('integrations.'+key);
  const kinds=[['hotel_api','hotelApi'],['channel_manager','channelManager'],['flight','flight'],
    ['transfer','transfer'],['payment','payment'],['other','other']];
  const form=node('form'),name=input('name','text'),kind=document.createElement('select');kind.name='kind';
  for(const[v,t]of kinds){const o=node('option',label(t));o.value=v;kind.append(o)}
  name.required=true;name.maxLength=200;
  const add=node('button',label('add'),'primary');add.type='submit';
  const f=node('div',undefined,'fields');f.append(labelled(label('name'),name),labelled(label('kind'),kind));form.append(f,add);
  form.onsubmit=async ev=>{ev.preventDefault();try{await api('/api/integrations',{method:'POST',body:{kind:kind.value,name:name.value.trim()}});name.value='';await refresh()}catch(e){message(errText(e))}};
  const list=node('div');
  const result=node('div');
  result.setAttribute('aria-live','polite');
  const hb=key=>t('hotelbeds.'+key);
  const isHotelbeds=c=>c.kind==='hotel_api'&&c.name.toLowerCase()==='hotelbeds';
  let running=false;
  let smokeControls=[];
  const formWrap=node('div');
  formWrap.append(form);
  view().append(card(label('details'),formWrap),card(label('connections'),list),result);


  const testBookingsPath='/api/operator/suppliers/hotelbeds/test-bookings';
  const testBookings=node('div');
  const bookingList=node('div');
  bookingList.setAttribute('aria-live','polite');
  let bookingBusy=false;
  const bookTest=btn(hb('openBooking'),()=>runBookingAction(()=>api(testBookingsPath,{method:'POST',body:{}})),true,'hotelbeds-test-book');
  bookTest.disabled=true;
  testBookings.append(node('p',hb('testEnvironment'),'muted'),bookTest,bookingList);
  const bookingCard=card(hb('openBookings'),testBookings);
  bookingCard.hidden=true;
  result.after(bookingCard);

  async function runBookingAction(action){
    if(bookingBusy)return;
    bookingBusy=true;
    message('');
    bookTest.disabled=true;
    for(const button of bookingList.querySelectorAll('button'))button.disabled=true;
    try{
      await action();
      await refreshBookings();
    }catch(error){
      message(errText(error));
    }finally{
      bookingBusy=false;
      bookTest.disabled=false;
      for(const button of bookingList.querySelectorAll('button'))button.disabled=false;
    }
  }

  async function refreshBookings(){
    const {testBookings:items=[]}=await api(testBookingsPath);
    bookingList.replaceChildren();
    if(!items.length){
      bookingList.append(node('p',hb('noBookings'),'empty'));
      return;
    }
    const table=node('table',undefined,'list');
    const header=table.createTHead().insertRow();
    for(const title of ['bookingNumber','supplierReference','bookingState','deadline','age']){
      header.append(node('th',hb(title)));
    }
    header.append(node('th',label('actions')));
    const body=table.createTBody();
    const locale=getLanguage();
    const hours=new Intl.NumberFormat(locale,{style:'unit',unit:'hour',maximumFractionDigits:1});
    const now=Date.now();
    for(const booking of items){
      const created=Date.parse(booking.createdAt);
      const feeStarts=booking.cancellationPolicy
        .filter(policy=>Number(policy.amount)>0)
        .map(policy=>Date.parse(policy.from))
        .filter(Number.isFinite);
      const deadline=Math.min(...feeStarts);
      const row=body.insertRow();
      for(const value of [booking.clientReference,booking.reference,booking.state,
        Number.isFinite(deadline)?new Date(deadline).toLocaleString(locale):null,
        Number.isFinite(created)?hours.format(Math.max(0,now-created)/3600000):null]){
        row.insertCell().textContent=value??'—';
      }
      const cancel=btn(hb('cancelBooking'),()=>runBookingAction(async()=>{
        const path=testBookingsPath+'/'+encodeURIComponent(booking.id);
        const {fee:quoteFee}=await api(path+'/cancel-quote');
        const {amount:fee,currency}=quoteFee??{};
        if((typeof fee!=='number'&&typeof fee!=='string')||String(fee).trim()===''||
          !Number.isFinite(Number(fee))||Number(fee)<0||typeof currency!=='string'||!/^[A-Z]{3}$/.test(currency)){
          message(hb('feeUnavailable'));
          return;
        }
        const amount=new Intl.NumberFormat(locale,{style:'currency',currency}).format(Number(fee));
        if(window.confirm(hb('confirmCancellation').replace('{fee}',amount))){
          await api(path+'/cancel',{method:'POST',body:{}});
        }
      }),false,'hotelbeds-test-cancel');
      row.insertCell().append(cancel);
    }
    const scroll=node('div',undefined,'scroll');
    scroll.append(table);
    bookingList.append(scroll);
  }

  function showResult(data={}, error) {
    const lines=node('ul');
    const line=(key,value)=>lines.append(node('li',hb(key)+' · '+value));
    const ms=value=>value==null?'—':value+' ms';
    const outcome=value=>value?[value.state,value.reference].filter(Boolean).join(' · '):'—';
    if(error){
      const messages={SUPPLIER_OFF:'off',SUPPLIER_DISABLED:'disabled',NO_REFUNDABLE_RATE:'noRate',SUPPLIER_ERROR:'error'};
      const label=messages[error.code];
      const detail=error.code==='SUPPLIER_ERROR'?[data.code,data.operation].filter(Boolean).join(' · '):'';
      lines.append(node('li',label?[hb(label),detail].filter(Boolean).join(' · '):errText(error)));
    }
    if(data.status) line('status',(data.status.ok?'✓':'—')+' · '+ms(data.status.durationMs));
    if(data.availability){
      const {hotels,rooms,rates,durationMs}=data.availability;
      line('available',[hb('hotels')+' '+hotels,hb('rooms')+' '+rooms,hb('rates')+' '+rates,ms(durationMs)].join(' · '));
    }
    if(data.booking){
      const {clientReference,rate,booked,lookup,cancelled}=data.booking;
      line('client',clientReference);
      line('rate',(rate.rateClass??'—')+' / '+(rate.net??'—'));
      line('booked',outcome(booked));
      if(lookup) line('lookup',outcome(lookup));
      line('cancelled',outcome(cancelled));
    }
    const total=data.totalMs??data.timings?.totalMs;
    if(total!=null) line('total',ms(total));
    result.replaceChildren(card(hb('result'),lines));
  }

  async function runSmoke(book) {
    if(running||(book&&!window.confirm(hb('confirm')))) return;
    running=true;
    for(const button of smokeControls) button.disabled=true;
    result.replaceChildren(node('p',hb('running')));
    try{
      showResult(await api('/api/operator/suppliers/hotelbeds/smoke',{method:'POST',body:book?{book:true}:{}}));
    }catch(error){
      showResult(error.supplierResult,error);
    }finally{
      running=false;
      // Release even if refreshing the registry fails.
      for(const button of smokeControls) button.disabled=false;
      try{await refresh()}catch(error){message(errText(error))}
    }
  }

  async function refresh(){
    const items=(await api('/api/integrations')).items||[];
    const hotelbeds=items.filter(isHotelbeds).sort((a,b)=>
      (a.created_at??'').localeCompare(b.created_at??'')||a.id.localeCompare(b.id))[0];
    list.replaceChildren();
    smokeControls=[];
    if(!hotelbeds){
      const register=btn(hb('add'),async()=>{
        register.disabled=true;
        try{
          await api('/api/integrations',{method:'POST',body:{kind:'hotel_api',name:'Hotelbeds'}});
          await refresh();
        }catch(error){message(errText(error));register.disabled=false}
      });
      list.append(register);
    }
    if(!items.length){list.append(node('p',label('empty'),'empty'));return}
    const table=node('table',undefined,'list integration-list');
    table.setAttribute('role','table');
    const head=node('tr');
    head.setAttribute('role','row');
    const columns=['name','kind','status','lastRun','lastError','actions'].map(label);
    for(const title of columns){
      const cell=node('th',title);
      cell.setAttribute('role','columnheader');
      head.append(cell);
    }
    table.createTHead().append(head);
    const body=table.createTBody();
    for(const c of items){
      const row=node('tr');
      row.setAttribute('role','row');
      const actions=node('td');
      const active=c.status==='active';
      const toggle=btn(label(active?'disable':'enable'),async()=>{
        toggle.disabled=true;
        for(const button of tests) button.disabled=true;
        try{
          await api('/api/integrations/'+c.id,{method:'PATCH',body:{status:active?'disabled':'active'}});
          await refresh();
        }catch(error){
          message(errText(error));
          toggle.disabled=false;
          for(const button of tests) button.disabled=!active||running;
        }
      });
      const tests=c===hotelbeds?[btn(hb('test'),()=>runSmoke(false)),btn(hb('book'),()=>runSmoke(true))]:[];
      for(const button of tests) button.disabled=!active||running;
      if(c===hotelbeds){
        smokeControls=active?[toggle,...tests]:[];
        toggle.disabled=running;
      }
      const controls=node('div',undefined,'actions');
      controls.append(toggle,...tests);
      actions.append(controls);
      const runDate=c.last_run_at?new Date(c.last_run_at):null;
      const runTime=runDate&&!Number.isNaN(runDate.getTime())?runDate.toLocaleString(getLanguage()):'—';
      row.append(node('td',c.name),node('td',label(kinds.find(k=>k[0]===c.kind)?.[1]??'other')),
        node('td',label(active?'active':c.status==='error'?'failed':'disabled')),node('td',runTime),
        node('td',c.last_error||'—'),actions);
      for(const [index,cell] of Array.from(row.cells).entries()){
        cell.setAttribute('role','cell');
        if(index<columns.length-1) cell.dataset.label=columns[index];
      }
      body.append(row);
    }
    const scroll=node('div',undefined,'scroll');
    scroll.append(table);
    list.append(scroll);
  }
  await refresh();
  bookingCard.hidden=false;
  try{
    await refreshBookings();
    bookTest.disabled=false;
  }catch(error){
    bookingList.replaceChildren(node('p',errText(error),'empty'));
  }
}
