import { t } from './i18n.js';
import { agents, agentIcon } from './ai-agent-icons.js';
import { renderMarkdown } from './markdown-lite.js';
import { atlasUnavailableNotice } from './atlas-reply-status.js';

// Agent chat window (POST /api/ai/assistant/ask). Built on the behaviour of #684 / #647 (context, prompt chips, labelled AI answer, safe markdown).
// States: sending (static text, no looping motion), answer, error (the translated real error stays in the thread with a retry button, it is not a toast).
// Keys: Enter sends, Shift+Enter adds a line; Enter while an IME composes (Turkish, Arabic ...) or while sending does nothing (ui-ux-pro-max "IME Composition Enter").
// Every message carries the icon of the agent that speaks; the thread scrolls, the input stays visible under a long answer.
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const atlasConsentCopy = {
  tr: ['Atlas bu isteği yanıtlamak için misafir verilerini işleyecek. Onaylıyor musun?', 'Onayla', 'Vazgeç', 'İşlem iptal edildi.', 'Bu istek daha önce işlendi veya onay süresi doldu.'],
  en: ['Atlas will process guest data to answer this request. Do you approve?', 'Approve', 'Cancel', 'Request cancelled.', 'This request was already handled or the approval expired.'],
  ar: ['سيعالج أطلس بيانات الضيوف للرد على هذا الطلب. هل توافق؟', 'موافقة', 'إلغاء', 'تم إلغاء الطلب.', 'تمت معالجة هذا الطلب أو انتهت صلاحية الموافقة.'],
  ru: ['Atlas обработает данные гостей, чтобы ответить на этот запрос. Вы согласны?', 'Подтвердить', 'Отмена', 'Запрос отменён.', 'Запрос уже обработан или срок подтверждения истёк.'],
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));

export function ownerAssistantWidget({ parent, api, errText, context, prompts, title: heading, agent = agents[0] }) {
  const form = el('form', 'card ai-chat');
  if (!heading) form.append(el('h2', undefined, t('ai.assistant.title')));
  const thread = el('div', 'ai-thread');
  thread.setAttribute('role', 'log');
  thread.setAttribute('aria-live', 'polite');
  thread.setAttribute('aria-label', fill(t('ai.chat.log'), { name: agent.name }));
  thread.tabIndex = 0;
  const question = el('textarea');
  question.placeholder = t('ai.assistant.placeholder');
  question.required = true;
  question.maxLength = 4000;
  question.rows = 2;
  question.setAttribute('aria-label', heading || question.placeholder);
  question.setAttribute('aria-describedby', 'ai-chat-hint-' + agent.name);
  const send = el('button', undefined, t('ai.assistant.ask'));
  send.type = 'submit';
  const hint = el('p', 'ai-chat-hint', t('ai.chat.hint'));
  hint.id = 'ai-chat-hint-' + agent.name;

  const speaker = (node) => {
    const who = el('div', 'ai-msg-who');
    const mark = el('span', 'ai-msg-mark');
    mark.innerHTML = agentIcon(agent, undefined, 'msg-' + agent.name + '-' + thread.children.length, { showName: false });
    who.append(mark, el('span', 'ai-msg-name', agent.name));
    node.prepend(who);
  };
  const place = (node) => {
    thread.append(node);
    // a long answer is read from its top; the composer below never leaves the screen
    thread.scrollTop = Math.max(0, node.offsetTop - thread.offsetTop - 4);
  };
  let busy = false;
  async function ask(text, consent) {
    busy = true;
    send.disabled = true;
    form.classList.add('has-thread'); // the starter chips make room for the conversation
    const mine = el('div', 'ai-msg ai-msg-user');
    mine.append(el('p', undefined, text.trim()));
    place(mine);
    const reply = el('div', 'ai-msg ai-msg-agent');
    reply.setAttribute('aria-busy', 'true');
    reply.append(el('p', 'ai-chat-sending', t('ai.chat.sending')));
    speaker(reply);
    place(reply);
    try {
      const body = { question: text, ...(consent ? { consent } : {}) };
      const currentContext = typeof context === 'function' ? context() : context;
      if (currentContext) body.context = currentContext;
      const data = await api('/api/ai/assistant/ask', { method: 'POST', body });
      // base: each status has its own translated text; the model's answer is rendered as safe markdown (#830) and labelled beside it
      const copy = atlasConsentCopy[document.documentElement.lang.toLowerCase().split('-')[0]] || atlasConsentCopy.en;
      const pending = reply.querySelector('.ai-chat-sending');
      if (data.status === 'consent_required' && typeof data.consentId === 'string') {
        const choices = el('div', 'ai-chat-answer');
        const question = el('p', undefined, copy[0]);
        choices.append(question);
        for (const [approve,label] of [[true, copy[1]], [false, copy[2]]]) {
          const button = el('button', 'ghost sm', label);
          button.type = 'button';
          button.addEventListener('click', () => {
            if (busy || !choices.isConnected) return;
            mine.remove(); reply.remove();
            void ask(text, { id: data.consentId, approve });
          });
          choices.append(button);
        }
        pending.replaceWith(choices);
        return;
      }
      if (data.status === 'consent_cancelled' || data.status === 'consent_already_handled') {
        pending.replaceWith(el('p', 'ai-chat-answer', copy[data.status === 'consent_cancelled' ? 3 : 4]));
        return;
      }
      const unavailable = atlasUnavailableNotice(data, t);
      let shown = data.answer;
      if (!shown) {
        if (unavailable) shown = unavailable;
        else if (data.status === 'disabled') shown = t('ai.assistant.disabled');
        else if (data.error === 'AI_NOT_CONFIGURED') shown = t('ai.assistant.notConfigured');
        else if (typeof data.error === 'string' && data.error.startsWith('AI_PROVIDER_')) shown = t('ai.assistant.providerError');
        else shown = t(data.status === 'failed' ? 'ai.assistant.failed' : 'ai.assistant.noResponse');
      }
      const answer = el('div', 'ai-chat-answer');
      answer.append(renderMarkdown(shown));
      if (data.answer) {
        const holder = el('div', 'ai-answer');
        holder.append(el('p', 'ai-answer-label', t('ai.answer.label')), answer);
        if (unavailable) {
          const notice = el('p', 'ai-chat-error', unavailable);
          notice.setAttribute('role', 'status');
          holder.append(notice);
        }
        reply.querySelector('.ai-chat-sending').replaceWith(holder);
      } else reply.querySelector('.ai-chat-sending').replaceWith(answer);
    } catch (error) {
      const failed = el('div', 'ai-chat-error');
      failed.setAttribute('role', 'alert');
      failed.append(el('p', undefined, errText(error)));
      const again = el('button', 'ghost sm', t('ai.chat.retry'));
      again.type = 'button';
      again.addEventListener('click', () => { if (busy) return; mine.remove(); reply.remove(); ask(text); });
      if (!consent) failed.append(again);
      reply.querySelector('.ai-chat-sending').replaceWith(failed);
    } finally {
      reply.removeAttribute('aria-busy');
      busy = false;
      send.disabled = false;
      place(reply);
    }
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = question.value; // sent as typed (#647 behaviour); a blank question is never sent
    if (busy || !text.trim()) return;
    question.value = '';
    question.focus(); // the box is empty and ready for the next question (owner 26 Nov)
    ask(text);
  });
  question.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) form.requestSubmit();
  });
  const composer = el('div', 'ai-composer');
  if (prompts?.length) {
    const chips = el('div', 'row ai-prompt-chips');
    for (const key of prompts) {
      const chip = el('button', 'ghost', t(key));
      chip.type = 'button';
      chip.addEventListener('click', () => { question.value = chip.textContent; question.focus(); });
      chips.append(chip);
    }
    composer.append(chips);
  }
  const row = el('div', 'ai-composer-row');
  row.append(question, send);
  composer.append(row, hint);
  form.append(thread, composer);
  parent.append(form);
}
