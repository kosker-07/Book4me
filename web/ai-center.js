import { ownerAssistantWidget } from './owner-assistant.js';
import { agents as agentList, agentIcon } from './ai-agent-icons.js';
import { getLanguage, t } from './i18n.js';
import { aiPackageViews } from './ai-package.js';
import { atlasAutoViews } from './atlas-auto.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e};
const add=(parent,tag,text)=>{const e=node(tag,text);parent.append(e);return e};
const button=(parent,text,fn)=>{const e=add(parent,'button',text);e.type='button';e.addEventListener('click',fn);return e};

export function createAgentDrawer({ parent, api, message, errText, id = 'ai-chat-drawer', floating = false }) {
  const drawer = add(parent, 'dialog');
  drawer.className = 'ai-chat-drawer';
  drawer.id = id;
  drawer.dataset.testid = id;
  drawer.setAttribute('aria-labelledby', id + '-heading');
  let opener;
  let storageKey;
  if (floating) drawer.classList.add('ai-chat-floating');
  function remember(state) {
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, state); } catch {}
  }
  function close({ preserve = false } = {}) {
    if (!drawer.open) return;
    if (!preserve) remember('closed');
    drawer.close();
    if (floating) {
      opener?.setAttribute('aria-expanded', 'false');
      opener?.classList.remove('ai-chat-open');
    }
  }
  drawer.addEventListener('close', () => {
    if (!drawer.open && (!floating || drawer.contains(document.activeElement) ||
        document.activeElement === document.body)) opener?.focus();
  });
  drawer.addEventListener('keydown', event => {
    if (floating && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });

  function open(agent, trigger, { note, context, prompts, storageKey: key, restore = false } = {}) {
    if (drawer.open) return;
    opener = trigger;
    storageKey = floating ? key : undefined;
    let saved;
    try { if (storageKey) saved = localStorage.getItem(storageKey); } catch {}
    if (restore && saved !== 'compact' && saved !== 'expanded') return;
    drawer.replaceChildren();
    const header = add(drawer, 'header');
    header.className = 'row between';
    // Visible title is the agent icon + its name; the accessible name stays "4NAME" (set with aria-label).
    const heading = add(header, 'h2');
    heading.id = id + '-heading';
    heading.className = 'ai-window-title';
    // the speaking agent's own icon (plain SVG, same design language for all eight), then its name
    const mark = document.createElement('span');
    mark.className = 'ai-window-mark';
    mark.innerHTML = agentIcon(agent, undefined, id + '-mark', { showName: false });
    heading.setAttribute('aria-label', agent.name);
    heading.prepend(mark);
    heading.append(agent.name);
    const controls = add(header, 'div');
    controls.className = 'row';
    function setExpanded(expanded) {
      drawer.classList.toggle('expanded', expanded);
      expand.setAttribute('aria-expanded', String(expanded));
      expand.textContent = t(expanded ? 'ai.collapse' : 'ai.expand');
      remember(expanded ? 'expanded' : 'compact');
    }
    const expand = button(controls, '', () => setExpanded(!drawer.classList.contains('expanded')));
    expand.className = 'ghost ai-chat-expand';
    setExpanded(saved === 'expanded');
    const closeButton = button(controls, t('ai.close'), () => close());
    closeButton.className = 'ghost';
    closeButton.autofocus = true;
    if (note) add(drawer, 'p', t(note));
    else ownerAssistantWidget({ parent: drawer, api, message, errText, context, prompts, title: prompts && agent.name, agent });
    if (floating) {
      const previousFocus = document.activeElement;
      drawer.show();
      opener?.setAttribute('aria-expanded', 'true');
      opener?.classList.add('ai-chat-open');
      if (restore) previousFocus?.focus({ preventScroll: true });
    } else drawer.showModal();
  }
  return { id, open, close };
}

export async function aiCenter({view,api,message,session,errText,onAgentChange,go}) {
  const root=view();
  const isDmc=session.user?.role==='master_agency';
  const canWrite=session.user?.role==='system_admin';
  // S1 / D1: back_office may approve AI actions even though it may not write agent configuration.
  const canApprove=['system_admin','back_office'].includes(session.user?.role);
  const stateHost=add(root,'div'); // header state of ATLAS automatic actions (owner)
  const tabs=add(root,'div');tabs.className='tabs';
  const body=add(root,'div');
  const error=e=>message(errText(e));
  const atl=atlasAutoViews({api,message,canWrite}); // #1127: ATLAS did feed + undo, policy, emergency stop
  if (canWrite || session.user?.role==='back_office') atl.mountState(stateHost).catch(()=>{}); // same role set as the routes' readers: the owner and back office
  const pk=aiPackageViews({api,message,go}); // #1200: package, usage and provider panels (operator), own quota (DMC)
  function pendingApprovals() {
    return api('/api/ai/approvals?state=pending');
  }
  async function agents() {
    const [data, approvals] = isDmc
      ? [{ configured: true, items: [] }, { items: [] }]
      : await Promise.all([api('/api/ai/agents'), pendingApprovals()]);
    body.replaceChildren();
    if (!data.configured) add(body, 'p', t('ai.unconfigured')).setAttribute('role', 'alert');
    const drawer = createAgentDrawer({ parent: body, api, message, errText });
    function openDrawer(agent, state, trigger) {
      let note;
      if (state === 'locked') note = 'ai.upgradeNote';
      else if (agent.id !== 'owner-assistant' || !canWrite) note = 'ai.comingSoon';
      else if (!data.configured) note = 'ai.missingKey';
      else if (state === 'off') note = 'ai.agentDisabled';
      drawer.open(agent, trigger, { note });
    }

    const grid = add(body, 'div');
    grid.className = 'ai-agent-grid';
    grid.dataset.testid = 'ai-agent-grid';
    const language = getLanguage();
    const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
    const tokens = new Intl.NumberFormat(language);
    for (const agent of agentList) {
      const details = data.items.find(item => item.id === agent.id);
      let enabled = details?.enabled === true;
      const currentState = () => isDmc ? 'locked' : enabled && data.configured ? 'on' : 'off';
      const card = add(grid, 'section');
      card.className = 'card ai-agent-card';
      card.dataset.testid = 'ai-agent-card';
      const head = add(card, 'div');
      head.className = 'ai-agent-head';
      const art = add(head, 'div');
      art.className = 'ai-agent-art';
      art.innerHTML = agentIcon(agent, undefined, undefined, { showName: true }); // the name is written on the icon (owner spec)
      const identity = add(head, 'div');
      identity.className = 'ai-agent-identity';
      const title = add(identity, 'h3', agent.name);
      title.className = 'ai-agent-title sr-only'; // the icon shows the name; the heading stays for screen readers
      title.dataset.testid = 'ai-agent-name';
      title.dir = 'ltr';
      const role = add(identity, 'p', t('ai.role.' + agent.name));
      role.className = 'ai-agent-role';
      role.title = role.textContent;
      const badge = add(card, 'span');
      badge.className = 'ai-agent-state';
      const reason = add(card, 'p');
      reason.className = 'ai-agent-reason';
      const activity = details?.last_run_at ? new Date(details.last_run_at) : null;
      const pending = details
        ? approvals.items.filter(item => item.agent_id === details.id).length
        : 0;
      const metadata = add(card, 'dl');
      metadata.className = 'ai-agent-meta';
      const metaRow = (label, value, testid) => {
        const row = add(metadata, 'div');
        add(row, 'dt', label);
        const dd = add(row, 'dd', value);
        if (testid) dd.dataset.testid = testid;
        return row;
      };
      metaRow(t('ai.lastActivity'), activity ? date.format(activity) : '—');
      metaRow(t('ai.pending'), pending);
      if (canApprove) {
        const usage = details?.tokens_today;
        metaRow(t('ai.tokens'), usage == null ? '—' : tokens.format(usage), 'ai-agent-tokens');
        // Cost is operator-only (AIC1) and the line is shown only when the API returns a value.
        if (details?.cost_today != null) metaRow(t('ai.cost'), details.cost_today, 'ai-agent-cost');
      }
      const open = button(card, '', () => openDrawer(agent, currentState(), open));
      open.className = 'ai-agent-open';
      open.setAttribute('aria-label', agent.name);
      open.setAttribute('aria-haspopup', 'dialog');
      open.setAttribute('aria-controls', drawer.id);
      let toggle;
      let toggleText;
      if (canWrite && details) {
        // One switch-like control: the track + its label ("On"/"Off") are the state, no second chip and button.
        toggle = button(card, '', async () => {
          toggle.disabled = true;
          try {
            const saved = await api('/api/ai/agents/' + encodeURIComponent(details.id), {
              method: 'PATCH', body: { enabled: !enabled },
            });
            enabled = saved.enabled;
            renderState();
            onAgentChange?.();
          } catch (e) {
            error(e);
          } finally {
            toggle.disabled = false;
          }
        });
        toggle.className = 'ai-switch';
        toggle.setAttribute('role', 'switch');
        toggle.setAttribute('aria-label', agent.name);
        add(toggle, 'span').className = 'ai-switch-track';
        toggleText = add(toggle, 'span');
        toggleText.className = 'ai-switch-label';
      }
      function renderState() {
        const state = currentState();
        badge.textContent = t('ai.state.' + state);
        badge.dataset.state = state;
        badge.hidden = Boolean(toggle);
        reason.hidden = state !== 'off';
        if (state === 'off') {
          reason.textContent = t(!details ? 'ai.agentUnavailable' :
            !data.configured ? 'ai.missingKey' : 'ai.agentDisabled');
        }
        if (toggle) {
          toggleText.textContent = t(enabled ? 'ai.state.on' : 'ai.state.off');
          toggle.dataset.state = enabled ? 'on' : 'off';
          toggle.setAttribute('aria-checked', String(enabled));
        }
      }
      renderState();
      if (isDmc) {
        const upgrade = button(card, t('ai.upgrade'), () => openDrawer(agent, 'locked', upgrade));
        upgrade.className = 'ghost';
        upgrade.setAttribute('aria-haspopup', 'dialog');
        upgrade.setAttribute('aria-controls', drawer.id);
      }
    }
  }

  const dateTime = () => new Intl.DateTimeFormat(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' });
  const when = value => { const d = value ? new Date(value) : null; return d && !Number.isNaN(+d) ? dateTime().format(d) : '—'; };
  const agentLabel = id => { const found = agentList.find(a => a.id === id); return found ? found.name : id; };
  const tr = (prefix, value) => { const key = prefix + value; const text = t(key); return text === key ? value : text; };
  const field = (parent, label, control) => {
    const wrap = add(parent, 'label');
    wrap.className = 'ai-field';
    add(wrap, 'span', label);
    wrap.append(control);
    return control;
  };
  const primary = (parent, text, fn) => { const b = button(parent, text, fn); b.className = 'primary'; return b; };
  const panel = () => { const p = add(body, 'div'); p.className = 'ai-panel'; return p; };
  function confirmDialog(text, confirmLabel, onConfirm) {
    const dialog = add(document.body, 'dialog');
    dialog.className = 'confirm-dialog';
    add(dialog, 'p', text);
    const actions = add(dialog, 'div');
    actions.className = 'row-actions';
    const cancel = button(actions, t('ai.rule.cancel'), () => dialog.close());
    cancel.className = 'ghost sm';
    const ok = button(actions, confirmLabel, async () => { dialog.close(); await onConfirm(); });
    ok.className = 'ghost sm danger';
    dialog.addEventListener('close', () => dialog.remove());
    dialog.showModal();
  }

  async function settings() {
    body.replaceChildren();
    const data=await api('/api/ai/agents');
    const wrap = panel();
    const rows = [];
    const grid = add(wrap, 'div');
    grid.className = 'ai-settings-grid';
    for(const a of data.items){
      const group=add(grid,'fieldset');group.className='ai-settings-group';
      add(group,'legend',agentLabel(a.id));
      add(group,'p',t('ai.set.today')+' · '+(a.tokens_today??'—')+' · '+t('ai.set.lastRun')+' · '+(a.last_run_status?tr('ai.run.',a.last_run_status):t('ai.set.none'))).className='ai-settings-sub';
      const enabled=add(group,'input');enabled.type='checkbox';enabled.checked=a.enabled;enabled.disabled=!canWrite;
      const enabledWrap=add(group,'label');enabledWrap.className='ai-field ai-field-check';enabledWrap.append(enabled);add(enabledWrap,'span',t('ai.set.enabled'));
      const model=field(group,t('ai.set.model'),node('input'));model.value=a.model;model.disabled=!canWrite;
      const budget=field(group,t('ai.set.budget'),node('input'));budget.type='number';budget.min='0';budget.max='5000000';budget.value=a.daily_token_budget;budget.disabled=!canWrite;
      rows.push({a,enabled,model,budget});
    }
    if(canWrite){
      const bar=add(wrap,'div');bar.className='ai-settings-bar';
      const status=add(bar,'span');status.setAttribute('aria-live','polite');
      const save=primary(bar,t('ai.set.save'),async()=>{
        save.disabled=true;
        try{
          for(const {a,enabled,model,budget} of rows){
            const body={enabled:enabled.checked,model:model.value,daily_token_budget:Number(budget.value)};
            if(body.enabled===a.enabled&&body.model===a.model&&body.daily_token_budget===Number(a.daily_token_budget))continue;
            await api('/api/ai/agents/'+encodeURIComponent(a.id),{method:'PATCH',body});
          }
          status.textContent=t('ai.set.saved');
          // #807 REJ-FIX: the header's chat buttons follow the saved settings at once (no reload): the app re-reads /api/ai/agents and redraws them
          for(const r of rows){r.a.enabled=r.enabled.checked;r.a.model=r.model.value;r.a.daily_token_budget=Number(r.budget.value)}
          await onAgentChange?.();
        }catch(e){error(e)}finally{save.disabled=false}
      });
      save.dataset.testid='ai-agent-save';
    }
  }
  async function approvals(){
    body.replaceChildren();
    const data=await pendingApprovals();
    const wrap = panel();
    if(!data.items.length)add(wrap,'p',t('ai.noApprovals')).className='ai-empty';
    for(const a of data.items){
      const section=add(wrap,'section');section.className='ai-item';
      const top=add(section,'div');top.className='ai-item-head';
      add(top,'strong',agentLabel(a.agent_id));
      const risk=add(top,'span',tr('ai.risk.',a.risk));risk.className='chip ai-risk-chip '+(a.risk==='high'?'ai-risk-high':a.risk==='medium'?'ai-risk-medium':'ai-risk-low');
      add(section,'p',a.summary).className='ai-item-text';
      add(section,'p',t('ai.amount')+' · '+(a.amount_eur==null?'—':a.amount_eur+' EUR')+' · '+when(a.created_at)).className='ai-item-meta';
      if(canApprove){
        const actions=add(section,'div');actions.className='row-actions';
        for(const decision of ['approve','reject']){const b=button(actions,t(decision==='approve'?'ai.approve':'ai.reject'),async()=>{
          try{await api('/api/ai/approvals/'+a.id+'/'+decision,{method:'POST',body:{}});await approvals()}catch(e){error(e)}
        });b.className=decision==='approve'?'primary sm':'ghost sm danger';b.dataset.testid='ai-'+decision}
      }
    }
  }
  async function runs(){
    body.replaceChildren();
    const data=await api('/api/ai/runs?limit=100');
    const wrap = panel();
    if(!data.items.length)add(wrap,'p',t('ai.noRuns')).className='ai-empty';
    for(const run of data.items){
      const section=add(wrap,'section');section.className='ai-item';
      const label=agentLabel(run.agent_id)+' · '+tr('ai.run.',run.status)+' · '+when(run.started_at);
      const toggle=button(section,label,async()=>{
        try{
          const existing=section.querySelector('ol');
          if(existing){existing.remove();toggle.setAttribute('aria-expanded','false');return}
          const detail=await api('/api/ai/runs/'+run.id);
          const steps=add(section,'ol');steps.className='ai-run-steps';
          for(const step of detail.steps)add(steps,'li',step.action+' · '+step.created_at);
          toggle.setAttribute('aria-expanded','true');
        }catch(e){error(e)}
      });
      toggle.className='ai-run-toggle';toggle.setAttribute('aria-expanded','false');
      toggle.dataset.status=run.status;
    }
  }
  async function rules(){
    body.replaceChildren();
    const data=await api('/api/ai/notify-rules');
    const wrap = panel();
    if(!data.items.length)add(wrap,'p',t('ai.noRules')).className='ai-empty';
    for(const r of data.items){
      const section=add(wrap,'section');section.className='ai-item ai-rule';
      const top=add(section,'div');top.className='ai-item-head';
      const shown=r.match_kind==='risk'?tr('ai.risk.',r.match_value):r.match_kind==='function'?agentLabel(r.match_value):r.match_value;
      add(top,'strong',tr('ai.rule.',r.match_kind)+' · '+shown);
      add(top,'span',tr('ai.channel.',r.channel)).className='chip chip-off';
      if(canWrite){
        const actions=add(section,'div');actions.className='row-actions';
        const toggle=button(actions,t(r.active?'ai.rule.disable':'ai.rule.enable'),async()=>{try{await api('/api/ai/notify-rules/'+r.id,{method:'PATCH',body:{active:!r.active}});await rules()}catch(e){error(e)}});toggle.className='ghost sm';
        const edit=button(actions,t('ai.rule.edit'),()=>{
          const form=add(section,'form');form.className='ai-inline-form';
          const value=field(form,t('ai.rule.matchValue'),node('input'));value.value=r.match_value;value.required=true;
          const actionsRow=add(form,'div');actionsRow.className='row-actions';
          const save=add(actionsRow,'button',t('ai.rule.save'));save.type='submit';save.className='primary sm';
          const cancel=button(actionsRow,t('ai.rule.cancel'),()=>form.remove());cancel.className='ghost sm';
          form.addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/ai/notify-rules/'+r.id,{method:'PATCH',body:{match_value:value.value}});await rules()}catch(err){error(err)}});
          value.focus();
        });edit.className='ghost sm';
        const del=button(actions,t('ai.rule.delete'),()=>confirmDialog(t('ai.rule.deleteConfirm'),t('ai.rule.delete'),async()=>{
          try{await api('/api/ai/notify-rules/'+r.id,{method:'DELETE'});await rules()}catch(e){error(e)}
        }));del.className='ghost sm danger';
      }
    }
    if(canWrite){
      const form=add(wrap,'form');form.className='ai-rule-form';
      add(form,'h3',t('ai.rule.add'));
      const fields=add(form,'div');fields.className='ai-form-grid';
      const kind=field(fields,t('ai.rule.matchKind'),node('select'));for(const v of ['function','from_domain','risk','amount_over']){const o=add(kind,'option',tr('ai.rule.',v));o.value=v}
      const value=field(fields,t('ai.rule.matchValue'),node('input'));value.required=true;
      const channel=field(fields,t('ai.rule.channel'),node('select'));for(const v of ['instant','digest','count_only','never']){const o=add(channel,'option',tr('ai.channel.',v));o.value=v}
      const position=field(fields,t('ai.rule.position'),node('input'));position.type='number';position.value='0';position.min='0';
      const submit=add(form,'button',t('ai.rule.add'));submit.type='submit';submit.className='primary';
      form.addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/ai/notify-rules',{method:'POST',body:{match_kind:kind.value,match_value:value.value,channel:channel.value,position:Number(position.value),active:true}});await rules()}catch(err){error(err)}});
    }
  }
  if (!isDmc) {
    const views = [['ai.tab.agents', agents], ['ai.tab.approvals', approvals], ['ai.tab.runs', runs], ['ai.tab.rules', rules]];
    if (canWrite) views.push(['ai.settings', settings]);
    if (canWrite) views.push(['atl.tab.did', async () => { body.replaceChildren(); await atl.feed(body); }], ['atl.tab.policy', async () => { body.replaceChildren(); await atl.policy(body); }]);
    else if (session.user?.role==='back_office') views.push(['atl.tab.did', async () => { body.replaceChildren(); await atl.feed(body); }]);
    if (canWrite) views.push(['aip.tab.dmcs', async () => { body.replaceChildren(); await pk.dmcs(body); }], ['aip.tab.usage', async () => { body.replaceChildren(); await pk.usage(body); }], ['aip.tab.providers', async () => { body.replaceChildren(); await pk.providers(body); }]);
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', t('ai.settings'));
    const tabButtons = [];
    views.forEach(([key, fn], index) => {
      const tab = button(tabs, t(key), () => {
        tabButtons.forEach(other => { other.setAttribute('aria-selected', String(other === tab)); other.tabIndex = other === tab ? 0 : -1; });
        fn().catch(error);
      });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(index === 0));
      tab.tabIndex = index === 0 ? 0 : -1;
      tabButtons.push(tab);
    });
    tabs.addEventListener('keydown', event => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key] * (document.documentElement.dir === 'rtl' ? -1 : 1);
      if (!move && event.key !== 'Home' && event.key !== 'End') return;
      const current = tabButtons.indexOf(document.activeElement);
      if (current < 0) return;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabButtons.length - 1 : (current + move + tabButtons.length) % tabButtons.length;
      event.preventDefault();
      tabButtons[next].focus();
      tabButtons[next].click();
    });
  } else {
    tabs.hidden = true;
    const ownBox = document.createElement('div'); root.insertBefore(ownBox, body); pk.own(ownBox).catch(() => {}); // the DMC sees only its own quota and billable usage
  }
  await agents();
}
