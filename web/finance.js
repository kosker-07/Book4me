import { t as tt } from './i18n.js';
// Read-only ledger and balances UI. Financial posting is exclusively server-side.
export async function finance({view,api,session,message,errText,bed4bookDateRange}) {
  const root=view();root.replaceChildren();
  const make=(tag,text,parent=root)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);parent.append(e);return e};
  const operator=['system_admin','back_office'].includes(session.user?.role);
  const filters=make('form');filters.className='card finance-filters';
  const book=make('select',undefined,filters);book.setAttribute('aria-label',tt('fin.ledger'));
  const option=(value,label)=>{const e=make('option',label,book);e.value=value};
  option(operator?'operator':'own',operator?tt('fin.operatorLedger'):tt('fin.myLedger'));
  if(operator){
    try {
      const data=await api('/api/admin/agencies');
      const items=Array.isArray(data)?data:(data.items||data.agencies||[]);
      for(const a of items)if(a.type==='master')option(a.id,a.name);
    }catch(e){message(errText(e))}
  }
  const dateLabel=make('label',undefined,filters);
  const rangeInput=make('input',undefined,dateLabel);rangeInput.type='text';rangeInput.setAttribute('aria-label',tt('fin.dateRange'));
  bed4bookDateRange(rangeInput,{historical:true});
  const clear=make('button',tt('fin.clearDates'),filters);clear.type='button';clear.className='ghost';
  clear.onclick=()=>{rangeInput.value='';delete rangeInput.dataset.checkin;delete rangeInput.dataset.checkout;};
  const submit=make('button',tt('fin.filter'),filters);submit.type='submit';submit.className='primary';
  const ledgerLabel=value=>['ai_provider_payable','ai_provider_expense','expense'].includes(value)?tt('fin.code.'+value):value;
  const balanceSection=make('section');balanceSection.className='card';
  const ledgerSection=make('section');ledgerSection.className='card';
  const amount=(value,currency)=>Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+currency;
  const cell=(tr,text,tag='td')=>make(tag,text,tr);
  const table=(parent,headings)=>{
    const wrap=make('div',undefined,parent);wrap.className='scroll';
    const t=make('table',undefined,wrap);t.className='list'; /* same list look as the other screens (#721); labelled rows on a phone */
    const h=make('thead',undefined,t);const row=make('tr',undefined,h);
    for(const name of headings)cell(row,name,'th');
    return make('tbody',undefined,t);
  };
  const financialCell=(row,value,currency)=>{
    const c=cell(row,amount(value,currency));
    if(Number(value)<0)c.className='danger-text';
    return c;
  };
  let latestLoad=0;
  async function load(){
    const loadId=++latestLoad;
    balanceSection.replaceChildren();ledgerSection.replaceChildren();
    make('h2',tt('fin.balances'),balanceSection);make('h2',tt('fin.ledgerEntries'),ledgerSection);
    const q='book='+encodeURIComponent(book.value);
    const range=(rangeInput.dataset.checkin?'&from='+encodeURIComponent(rangeInput.dataset.checkin):'')+(rangeInput.dataset.checkout?'&to='+encodeURIComponent(rangeInput.dataset.checkout):'');
    try {
      const [balances,ledger]=await Promise.all([
        api('/api/finance/balances?'+q),api('/api/finance/ledger?'+q+range)
      ]);
      if(loadId!==latestLoad)return;
      const b=table(balanceSection,[tt('fin.party'),tt('fin.currency'),tt('fin.debit'),tt('fin.credit'),tt('fin.balance')]);
      for(const x of balances.items){
        const tr=make('tr',undefined,b);
        cell(tr,ledgerLabel(x.party_name||x.party_kind));cell(tr,x.currency);
        financialCell(tr,x.debit,x.currency);financialCell(tr,x.credit,x.currency);
        financialCell(tr,x.balance,x.currency);
      }
      if(!balances.items.length)make('p',tt('fin.noBalances'),balanceSection);
      const l=table(ledgerSection,[tt('fin.date'),tt('fin.booking'),tt('fin.description'),tt('fin.party'),tt('fin.debit'),tt('fin.credit')]);
      for(const e of ledger.entries)for(const x of e.lines){
        const tr=make('tr',undefined,l);
        cell(tr,new Date(e.postedAt).toLocaleDateString('en-GB'));
        cell(tr,e.bookingNo||'—');cell(tr,ledgerLabel(e.description||e.kind));
        cell(tr,ledgerLabel(x.party||x.partyKind));
        financialCell(tr,x.debit,e.currency);financialCell(tr,x.credit,e.currency);
      }
      if(!ledger.entries.length)make('p',tt('fin.noEntries'),ledgerSection);
    }catch(e){
      if(loadId!==latestLoad)return;
      message(errText(e));make('p',tt('fin.loadError'),ledgerSection);
    }
  }
  filters.addEventListener('submit',e=>{e.preventDefault();void load()});
  book.addEventListener('change',()=>void load());
  await load();
}
