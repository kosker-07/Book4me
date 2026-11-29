import { t } from './i18n.js';
import { agents, agentIcon } from './ai-agent-icons.js';
import { renderMarkdown } from './markdown-lite.js';
import { download as appDownload } from './service.js';

// Agent chat window (POST /api/ai/assistant/ask). Built on the behaviour of #684 / #647 (context, prompt chips, labelled AI answer, safe markdown).
// States: sending (static text, no looping motion), answer, error (the translated real error stays in the thread with a retry button, it is not a toast).
// Keys: Enter sends, Shift+Enter adds a line; Enter while an IME composes (Turkish, Arabic ...) or while sending does nothing (ui-ux-pro-max "IME Composition Enter").
// Every message carries the icon of the agent that speaks; the thread scrolls, the input stays visible under a long answer.
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
// UI-ATLAS-EXPORT (#1122, spec S1-118/119): an answer may carry files. Contract = server #1229 ExportCard, read exactly (no aliases, #1142 review):
// { report, name, format, rowCount, empty, filters: { key: value }, createdAt, expiresAt, downloadUrl }; ATLAS-EXPORT-2 puts them in data.files[].
// Nothing is shown when the answer has no file (no fake file).
export const REFUSALS = ["REPORT_FORBIDDEN", "REPORT_TOO_LARGE", "UNKNOWN_REPORT"];
export const fileRef = (data) => {
  const f = Array.isArray(data?.files) ? data.files[0] : null;
  if (!f || typeof f !== 'object' || typeof f.downloadUrl !== 'string' || !f.downloadUrl) return null;
  const format = String(f.format ?? '').toLowerCase() === 'xlsx' ? 'xlsx' : 'pdf';
  const filters = f.filters && typeof f.filters === 'object' ? Object.entries(f.filters).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => k + ': ' + v).join(' · ') : '';
  return { url: f.downloadUrl, format, name: f.name || f.report || '', report: f.report ?? '', filters, rows: typeof f.rowCount === 'number' ? f.rowCount : null, empty: f.empty === true,
    createdAt: f.createdAt ?? null, expiresAt: f.expiresAt ?? null, expired: !!(f.expiresAt && new Date(f.expiresAt).getTime() < Date.now()) };
};
let hintSeq = 0;
const fileCard = (file, download) => {
  const card = el('div', 'ai-file-card');
  card.dataset.testid = 'ai-file-card';
  const icon = el('span', 'ai-file-icon ai-file-' + file.format, file.format === 'xlsx' ? 'XLS' : 'PDF');
  icon.setAttribute('aria-hidden', 'true');
  const info = el('div', 'ai-file-info');
  info.append(el('strong', undefined, file.name || t('ai.file.report')));
  const meta = [file.filters, t('ai.file.format.' + file.format), file.empty ? t('ai.file.empty') : file.rows != null ? fill(t('ai.file.rows'), { n: file.rows }) : '',
    file.createdAt ? new Date(file.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''].filter(Boolean).join(' · ');
  const metaEl = el('span', 'ai-file-meta', meta); metaEl.dataset.testid = 'ai-file-meta';
  info.append(metaEl);
  card.append(icon, info);
  const expiredNote = () => { const gone = el('p', 'ai-file-expired', t('ai.file.expired')); gone.dataset.testid = 'ai-file-expired'; return gone; };
  if (file.expired) { card.append(expiredNote()); return card; }
  // GET /api/exports/:token is behind authenticate: the app's download() (session + X-Requested-With), never a bare <a download>; 410 = expired
  const button = el('button', 'ghost ai-file-download', t('ai.file.download'));
  button.type = 'button'; button.dataset.testid = 'ai-file-download';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await download(file.url, (file.name || file.report || 'report') + '.' + file.format); }
    catch (e) { if (e.status === 410 || e.code === 'EXPORT_LINK_EXPIRED') { button.replaceWith(expiredNote()); return; } const err = el('p', 'ai-file-expired', t('ai.file.failed')); err.dataset.testid = 'ai-file-error'; card.append(err); }
    finally { button.disabled = false; }
  });
  card.append(button);
  return card;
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
  // #807 note: each chat window gets its own hint id (two ATLAS windows on one page no longer share an id)
  const hintId = 'ai-chat-hint-' + agent.name + '-' + (++hintSeq);
  question.setAttribute('aria-describedby', hintId);
  const send = el('button', undefined, t('ai.assistant.ask'));
  send.type = 'submit';
  const hint = el('p', 'ai-chat-hint', t('ai.chat.hint'));
  hint.id = hintId;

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
  async function ask(text) {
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
      const body = { question: text };
      const currentContext = typeof context === 'function' ? context() : context;
      if (currentContext) body.context = currentContext;
      const data = await api('/api/ai/assistant/ask', { method: 'POST', body });
      // base: each status has its own translated text; the model's answer is rendered as safe markdown (#830) and labelled beside it
      let shown = data.answer;
      if (!shown) {
        if (data.status === 'refused' || REFUSALS.includes(data.error)) { const k = 'ai.file.refused.' + data.error; shown = t(k) === k ? t('ai.file.refused') : t(k); } // server codes (#1229), in the user's language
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
        reply.querySelector('.ai-chat-sending').replaceWith(holder);
      } else reply.querySelector('.ai-chat-sending').replaceWith(answer);
      const file = fileRef(data);
      if (file) reply.append(fileCard(file, appDownload));
    } catch (error) {
      const failed = el('div', 'ai-chat-error');
      failed.setAttribute('role', 'alert');
      failed.append(el('p', undefined, errText(error)));
      const again = el('button', 'ghost sm', t('ai.chat.retry'));
      again.type = 'button';
      again.addEventListener('click', () => { if (busy) return; mine.remove(); reply.remove(); ask(text); });
      failed.append(again);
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
