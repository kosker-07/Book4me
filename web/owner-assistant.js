import { t } from './i18n.js';

// Standalone owner assistant widget; embed in AI Center when PR-D is merged.
export function ownerAssistantWidget({parent,api,message,errText,context,prompts,title:heading}) {
  const form=document.createElement('form');form.className='card';
  const title=document.createElement('h2');title.textContent='Owner Assistant';
  if (!heading) form.append(title);
  const question=document.createElement('textarea');question.placeholder='Ask about BED4BOOK operations';
  question.required=true;question.maxLength=4000;question.setAttribute('aria-label',heading || 'Ask Owner Assistant');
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
  const send=document.createElement('button');send.type='submit';send.textContent='Ask';form.append(send);
  const answer=document.createElement('p');answer.className='ai-chat-answer';answer.setAttribute('aria-live','polite');form.append(answer);
  form.addEventListener('submit',async event=>{
    event.preventDefault();send.disabled=true;
    try{
      const body = { question: question.value };
      const currentContext = typeof context === 'function' ? context() : context;
      if (currentContext) body.context = currentContext;
      const data=await api('/api/ai/assistant/ask',{method:'POST',body});
      answer.textContent=data.answer||(data.status==='disabled'?'Assistant disabled':data.status==='failed'?'AI not configured':'No response');
    }catch(e){message(errText(e))}
    finally{send.disabled=false}
  });
  parent.append(form);
}
