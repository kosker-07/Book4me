import { ownerAssistantWidget } from './owner-assistant.js';
import { agents as agentList, agentIcon } from './ai-agent-icons.js';
import { getLanguage, t } from './i18n.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e};
const add=(parent,tag,text)=>{const e=node(tag,text);parent.append(e);return e};
const button=(parent,text,fn)=>{const e=add(parent,'button',text);e.type='button';e.addEventListener('click',fn);return e};

export function createAgentDrawer({ parent, api, message, errText, id = 'ai-chat-drawer', floating = false, contentOnly = false }) {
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

  function open(agent, trigger, { note, content, context, prompts, storageKey: key, restore = false } = {}) {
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
    const mark = document.createElement('img');
    mark.src = new URL('./assets/ai/agents/' + agent.name.toLowerCase() + '-64.png', import.meta.url).href;
    mark.alt = '';
    mark.width = mark.height = 32;
    mark.className = 'ai-window-mark';
    mark.addEventListener('error', () => mark.remove(), { once: true });
    heading.setAttribute('aria-label', '4' + agent.name);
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
    expand.hidden = contentOnly;
    setExpanded(saved === 'expanded');
    const closeButton = button(controls, t('ai.close'), () => close());
    closeButton.className = 'ghost';
    closeButton.autofocus = true;
    if (note) add(drawer, 'p', t(note));
    else if (!contentOnly) ownerAssistantWidget({ parent: drawer, api, message, errText, context, prompts, title: prompts && "4" + agent.name });
    content?.(drawer);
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

export async function aiCenter({view,api,message,session,errText,onAgentChange}) {
  const root=view();
  const isDmc=session.user?.role==='master_agency';
  const canWrite=session.user?.role==='system_admin';
  // S1 / D1: back_office may approve AI actions even though it may not write agent configuration.
  const canApprove=['system_admin','back_office'].includes(session.user?.role);
  const tabs=add(root,'div');tabs.className='tabs ai-center-tabs';
  tabs.setAttribute('role', 'tablist');
  const body=add(root,'div');
  const error=e=>message(errText(e));
  function pendingApprovals() {
    return api('/api/ai/approvals?state=pending');
  }
  async function agents(body) {
    const [data, approvals] = isDmc
      ? [{ configured: true, items: [] }, { items: [] }]
      : await Promise.all([api('/api/ai/agents'), pendingApprovals()]);
    body.replaceChildren();
    if (!data.configured) add(body, 'p', t('ai.unconfigured')).setAttribute('role', 'alert');
    const drawer = createAgentDrawer({ parent: body, api, message, errText });
    const activityDrawer = createAgentDrawer({
      parent: body, api, message, errText, id: 'ai-activity-drawer', contentOnly: true,
    });
    function openDrawer(agent, state, trigger) {
      if (state === 'locked' || agent.name === 'ATLAS') {
        let note;
        if (state === 'locked') note = 'ai.upgradeNote';
        else if (!data.configured) note = 'ai.missingKey';
        else if (state === 'off') note = 'ai.agentDisabled';
        else if (!canWrite) note = 'ai.comingSoon';
        drawer.open(agent, trigger, { note, content: state === 'locked' ? undefined : renderActivity });
      } else {
        activityDrawer.open(agent, trigger, { content: renderActivity });
      }

      function renderActivity(panel) {
        const approvalsList = add(panel, 'section');
        add(approvalsList, 'h3', t('ai.pending'));
        const pending = approvals.items.filter(item => item.agent_id === agent.id);
        if (!pending.length) add(approvalsList, 'p', t('ai.noApprovals'));
        for (const item of pending) add(approvalsList, 'p', item.summary);

        const activity = add(panel, 'section');
        add(activity, 'h3', t('ai.lastActivity'));
        const status = add(activity, 'p', t('ai.loadingActivity'));
        status.setAttribute('role', 'status');
        api('/api/ai/runs?limit=100').then(({ items }) => {
          const recent = items.filter(run => run.agent_id === agent.id);
          if (!recent.length) {
            status.textContent = t('ai.noActivity');
            return;
          }
          status.remove();
          const list = add(activity, 'ul');
          for (const run of recent) {
            const key = 'ai.run.' + run.status;
            const label = t(key);
            add(list, 'li', (label === key ? run.status : label) + ' · ' + date.format(new Date(run.started_at)));
          }
        }).catch(e => { status.textContent = errText(e); });
      }
    }

    const grid = add(body, 'div');
    grid.className = 'ai-agent-grid';
    grid.dataset.testid = 'ai-agent-grid';
    const language = getLanguage();
    const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
    const tokens = new Intl.NumberFormat(language);
    for (const agent of agentList.filter(({ name }) => ['ATLAS', 'YIELD', 'DESK', 'SCOUT'].includes(name))) {
      const details = data.items.find(item => item.id === agent.id);
      let enabled = details?.enabled === true;
      const currentState = () => isDmc ? 'locked' : enabled && data.configured ? 'on' : 'off';
      const card = add(grid, 'section');
      card.className = 'card ai-agent-card';
      card.dataset.testid = 'ai-agent-card';
      const art = add(card, 'div');
      art.className = 'ai-agent-art';
      art.innerHTML = agentIcon(agent, undefined, undefined, { showName: false });
      const title = add(art, 'h3', '4' + agent.name);
      title.className = 'ai-agent-title';
      title.dataset.testid = 'ai-agent-name';
      title.dir = 'ltr';
      const role = add(card, 'p', t('ai.role.' + agent.name));
      role.className = 'ai-agent-role';
      const badge = add(card, 'span');
      badge.className = 'ai-agent-state';
      const reason = add(card, 'p');
      reason.className = 'ai-agent-reason';
      const pending = details
        ? approvals.items.filter(item => item.agent_id === details.id).length
        : 0;
      const metadata = add(card, 'div');
      metadata.className = 'ai-agent-meta';
      add(metadata, 'p', t('ai.pending') + ' · ' + pending);
      if (canApprove) {
        const usage = details?.tokens_today;
        add(metadata, 'p', t('ai.tokens') + ' · ' + (usage == null ? '—' : tokens.format(usage))).dataset.testid = 'ai-agent-tokens';
        add(metadata, 'p', t('ai.cost') + ' · —').dataset.testid = 'ai-agent-cost';
      }
      const open = button(card, '', () => openDrawer(agent, currentState(), open));
      open.className = 'ai-agent-open';
      open.setAttribute('aria-label', '4' + agent.name);
      open.setAttribute('aria-haspopup', 'dialog');
      open.setAttribute('aria-controls', isDmc || agent.name === 'ATLAS' ? drawer.id : activityDrawer.id);
      let toggle;
      if (canWrite && details) {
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
        toggle.className = 'ghost';
        toggle.setAttribute('role', 'switch');
        toggle.setAttribute('aria-label', '4' + agent.name);
      }
      function renderState() {
        const state = currentState();
        badge.textContent = t('ai.state.' + state);
        badge.dataset.state = state;
        reason.hidden = state !== 'off';
        if (state === 'off') {
          reason.textContent = t(!details ? 'ai.agentUnavailable' :
            !data.configured ? 'ai.missingKey' : 'ai.agentDisabled');
        }
        if (toggle) {
          toggle.textContent = t(enabled ? 'ai.disableAgent' : 'ai.enableAgent');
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

  async function settings(body) {
    body.replaceChildren();
    const data=await api('/api/ai/agents');
    for(const a of data.items){
      const section=add(body,'section');section.className='card';
      add(section,'h3',a.name||a.id);
      add(section,'p','Today: '+a.tokens_today+' tokens · Last run: '+(a.last_run_status||'—'));
      const enabled=add(section,'input');enabled.type='checkbox';enabled.checked=a.enabled;enabled.disabled=!canWrite;
      const model=add(section,'input');model.value=a.model;model.disabled=!canWrite;model.setAttribute('aria-label','Model');
      const budget=add(section,'input');budget.type='number';budget.min='0';budget.max='5000000';budget.value=a.daily_token_budget;budget.disabled=!canWrite;budget.setAttribute('aria-label','Daily token budget');
      if(canWrite)button(section,'Save',async()=>{try{await api('/api/ai/agents/'+encodeURIComponent(a.id),{method:'PATCH',body:{enabled:enabled.checked,model:model.value,daily_token_budget:Number(budget.value)}});message('Saved');onAgentChange?.();await settings(body);}catch(e){error(e)}}).dataset.testid='ai-agent-save';
    }
  }
  async function approvals(body){
    body.replaceChildren();
    const data=await pendingApprovals();
    if(!data.items.length)add(body,'p','No pending approvals');
    for(const a of data.items){
      const section=add(body,'section');section.className='card';
      const heading=add(section,'h3',a.agent_id+' · '+a.risk.toUpperCase());heading.className=a.risk==='high'?'ai-risk-high':'ai-risk-medium';
      add(section,'p',a.summary);
      add(section,'p','Amount: '+(a.amount_eur??'—')+' EUR · '+a.created_at);
      if(canApprove)for(const decision of ['approve','reject']){const b=button(section,decision==='approve'?'Approve':'Reject',async()=>{
        try{await api('/api/ai/approvals/'+a.id+'/'+decision,{method:'POST',body:{}});await approvals(body)}catch(e){error(e)}
      });b.dataset.testid='ai-'+decision}
    }
  }
  async function runs(body){
    body.replaceChildren();
    const data=await api('/api/ai/runs?limit=100');
    for(const run of data.items){
      const section=add(body,'section');section.className='card';
      button(section,run.agent_id+' · '+run.status+' · '+run.started_at,async()=>{
        try{const detail=await api('/api/ai/runs/'+run.id);const steps=add(section,'ol');steps.replaceChildren();for(const step of detail.steps)add(steps,'li',step.action+' · '+step.created_at)}catch(e){error(e)}
      });
    }
  }
  async function rules(body){
    body.replaceChildren();
    const data=await api('/api/ai/notify-rules');
    for(const r of data.items){
      const section=add(body,'section');section.className='card';
      add(section,'p',r.match_kind+' · '+r.match_value+' → '+r.channel);
      if(canWrite){
        button(section,r.active?'Disable':'Enable',async()=>{try{await api('/api/ai/notify-rules/'+r.id,{method:'PATCH',body:{active:!r.active}});await rules(body)}catch(e){error(e)}});
        button(section,'Edit',async()=>{
          const value=prompt('Match value',r.match_value);
          if(value===null)return;
          try{await api('/api/ai/notify-rules/'+r.id,{method:'PATCH',body:{match_value:value}});await rules(body)}catch(e){error(e)}
        });
        button(section,'Delete',async()=>{
          if(!confirm('Delete this notification rule?'))return;
          try{await api('/api/ai/notify-rules/'+r.id,{method:'DELETE'});await rules(body)}catch(e){error(e)}
        });
      }
    }
    if(canWrite){
      const form=add(body,'form');form.className='card';
      const kind=add(form,'select');for(const v of ['function','from_domain','risk','amount_over']){const o=add(kind,'option',v);o.value=v}
      const value=add(form,'input');value.placeholder='Match value';value.required=true;
      const channel=add(form,'select');for(const v of ['instant','digest','count_only','never']){const o=add(channel,'option',v);o.value=v}
      const position=add(form,'input');position.type='number';position.value='0';position.min='0';
      const submit=add(form,'button','Add rule');submit.type='submit';
      form.addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/ai/notify-rules',{method:'POST',body:{match_kind:kind.value,match_value:value.value,channel:channel.value,position:Number(position.value),active:true}});await rules(body)}catch(err){error(err)}});
    }
  }
  if (!isDmc) {
    const views = [['agents', agents], ['approvals', approvals], ['runs', runs], ['rules', rules]];
    if (canWrite) views.push(['settings', settings]);
    body.id = 'ai-center-panel';
    body.setAttribute('role', 'tabpanel');
    const controls = views.map(([key], index) => {
      const tab = button(tabs, t('ai.' + key), () => select(index));
      tab.className = 'ghost';
      tab.id = 'ai-center-tab-' + key;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', body.id);
      return tab;
    });
    function select(index) {
      controls.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
      });
      body.setAttribute('aria-labelledby', controls[index].id);
      const panel = node('div');
      body.replaceChildren(panel);
      return views[index][1](panel).catch(error);
    }
    tabs.addEventListener('keydown', event => {
      const index = controls.indexOf(event.target);
      const rtl = getComputedStyle(tabs).direction === 'rtl';
      const next = {
        ArrowLeft: index + (rtl ? 1 : -1),
        ArrowRight: index + (rtl ? -1 : 1),
        Home: 0,
        End: controls.length - 1,
      }[event.key];
      if (index < 0 || next === undefined) return;
      event.preventDefault();
      const target = (next + controls.length) % controls.length;
      controls[target].focus();
      select(target);
    });
    return select(0);
  } else {
    tabs.hidden = true;
  }
  await agents(body);
}
