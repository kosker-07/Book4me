import { t } from './i18n.js';

// Standalone owner assistant widget; embed in AI Center when PR-D is merged.
export function ownerAssistantWidget({parent,api,message,errText,context,prompts,title:heading}) {
  const form=document.createElement('form');form.className='card';
  const title=document.createElement('h2');title.textContent=t('ai.assistant.title');
  if (!heading) form.append(title);
  const question=document.createElement('textarea');question.placeholder=t('ai.assistant.placeholder');
  question.required=true;question.maxLength=4000;question.setAttribute('aria-label',heading || question.placeholder);
  if (prompts?.length) {
    const chips = document.createElement('div');
    chips.className = 'row ai-prompt-chips';
    for (const key of prompts) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ghost';
      chip.textContent = t(key);
      chip.addEventListener('click', () => {
        question.value = chip.textContent;
        question.focus();
      });
      chips.append(chip);
    }
    form.append(chips);
  }
  form.append(question);
  const send=document.createElement('button');send.type='submit';send.textContent=t('ai.assistant.ask');form.append(send);
  const answer=document.createElement('p');answer.className='ai-chat-answer';answer.setAttribute('aria-live','polite');form.append(answer);
  question.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!send.disabled && question.value.trim()) form.requestSubmit();
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();send.disabled=true;
    try{
      const body = { question: question.value };
      const currentContext = typeof context === 'function' ? context() : context;
      if (currentContext) body.context = currentContext;
      const data=await api('/api/ai/assistant/ask',{method:'POST',body});
      if (data.answer) {
        answer.textContent = data.answer;
      } else if (data.status === 'disabled') {
        answer.textContent = t('ai.assistant.disabled');
      } else if (data.error === 'AI_NOT_CONFIGURED') {
        answer.textContent = t('ai.assistant.notConfigured');
      } else if (typeof data.error === 'string' && data.error.startsWith('AI_PROVIDER_')) {
        answer.textContent = t('ai.assistant.providerError');
      } else {
        answer.textContent = t(data.status === 'failed' ? 'ai.assistant.failed' : 'ai.assistant.noResponse');
      }
    }catch(e){message(errText(e))}
    finally{send.disabled=false}
  });
  parent.append(form);
}
