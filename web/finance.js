import { t as tt } from './i18n.js';
import { listFilter } from './list-filter.js';
import { exportControl } from './export-control.js';
// Read-only ledger and balances UI. Financial posting is exclusively server-side.
export async function finance({view,api,session,message,errText,download}) {
  const root=view();root.replaceChildren();
  const make=(tag,text,parent=root)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);parent.append(e);return e};
  const operator=['system_admin','back_office'].includes(session.user?.role);
  const filters=make('form');filters.className='card';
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
  const from=make('input',undefined,filters);from.type='date';from.setAttribute('aria-label',tt('fin.from'));
  const to=make('input',undefined,filters);to.type='date';to.setAttribute('aria-label',tt('fin.to'));
  const submit=make('button',tt('fin.filter'),filters);submit.type='submit';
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
    const loadId=++latestLoad;let ledgerExport=null,ledgerPanel=null;
    balanceSection.replaceChildren();ledgerSection.replaceChildren();
    make('h2',tt('fin.balances'),balanceSection);make('h2',tt('fin.ledgerEntries'),ledgerSection);
    // UI-EXPORT-1 (#889): Download of exactly what the server computed for these filters (book + dates); the browser-side panel below only refines what is on screen
    if(download){balanceSection.append(exportControl({path:'/api/finance/balances',params:()=>({book:book.value}),name:'bed4book-balances',formats:['xlsx','csv','pdf'],download,message,errText,testid:'fin-balances-export'}));
      ledgerExport=exportControl({path:'/api/finance/ledger',params:()=>({book:book.value,from:from.value,to:to.value}),name:'bed4book-ledger',formats:['xlsx','csv','pdf'],download,message,errText,testid:'fin-ledger-export',local:{active:()=>!!ledgerPanel?.isActive(),csv:()=>ledgerPanel?.download()}});ledgerSection.append(ledgerExport)} // #889 REJ-FIX: CSV = rows on screen while a panel filter is on
    const q='book='+encodeURIComponent(book.value);
    const range=(from.value?'&from='+encodeURIComponent(from.value):'')+(to.value?'&to='+encodeURIComponent(to.value):'');
    try {
      const [balances,ledger]=await Promise.all([
        api('/api/finance/balances?'+q),api('/api/finance/ledger?'+q+range)
      ]);
      if(loadId!==latestLoad)return;
      const b=table(balanceSection,[tt('fin.party'),tt('fin.currency'),tt('fin.debit'),tt('fin.credit'),tt('fin.balance')]);
      for(const x of balances.items){
        const tr=make('tr',undefined,b);
        cell(tr,x.party_name||x.party_kind);cell(tr,x.currency);
        financialCell(tr,x.debit,x.currency);financialCell(tr,x.credit,x.currency);
        financialCell(tr,x.balance,x.currency);
      }
      if(!balances.items.length)make('p',tt('fin.noBalances'),balanceSection);
      // #1207 part E: shared filter panel over the ledger lines (counterparty, movement type, currency). The date range and the book stay the server filters above.
      const lines=[];
      for(const e of ledger.entries)for(const x of e.lines)lines.push({date:new Date(e.postedAt).toLocaleDateString('en-GB'),posted:String(e.postedAt??'').slice(0,10),bookingNo:e.bookingNo||'—',description:e.description||e.kind,kind:e.kind||'',party:x.party||x.partyKind||'',debit:x.debit,credit:x.credit,currency:e.currency});
      const kindLabel=v=>{const k='fin.kind.'+v;const x=tt(k);return x===k?v:x};const kinds=[...new Set(lines.map(r=>r.kind).filter(Boolean))].map(v=>[v,kindLabel(v)]);
      const wrapper=make('div',undefined,ledgerSection);wrapper.className='lf-layout';
      const l=table(make('div',undefined,wrapper),[tt('fin.date'),tt('fin.booking'),tt('fin.description'),tt('fin.party'),tt('fin.debit'),tt('fin.credit')]);
      const draw=rows=>{l.replaceChildren();for(const r of rows){
        const tr=make('tr',undefined,l);
        cell(tr,r.date);cell(tr,r.bookingNo);cell(tr,r.description);cell(tr,r.party);
        financialCell(tr,r.debit,r.currency);financialCell(tr,r.credit,r.currency);
      }};
      const panel=listFilter({id:'fin',userId:session.user?.id??'me',
        fields:[{key:'party',label:tt('fin.party'),type:'text'},{key:'kind',label:tt('lf.movementType'),type:'select',options:kinds},{key:'currency',label:tt('fin.currency'),type:'text'}],
        search:r=>`${r.bookingNo} ${r.description} ${r.party}`,
        csv:{name:'ledger-filtered.csv',columns:[{key:'posted',label:tt('fin.date')},{key:'bookingNo',label:tt('fin.booking')},{key:'description',label:tt('fin.description')},{key:'party',label:tt('fin.party')},{key:'debit',label:tt('fin.debit')},{key:'credit',label:tt('fin.credit')},{key:'currency',label:tt('fin.currency')}]},
        onChange:()=>{draw(panel.apply(lines));ledgerExport?.refresh()},ownDownload:!ledgerExport});
      ledgerPanel=panel;wrapper.prepend(panel.el);draw(panel.apply(lines));ledgerExport?.refresh();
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
