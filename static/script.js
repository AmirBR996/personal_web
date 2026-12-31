'use strict';
const $ = (s) => document.querySelector(s);
 
// Project filters
const filterGroup = $('.filters');
const filters = [...filterGroup.querySelectorAll('[data-filter]')];
const projects = [...document.querySelectorAll('.project')];
function showProjects(category) {
  let visible = 0;
  projects.forEach((p) => {
    p.hidden = category !== 'all' && p.dataset.category !== category;
    if (!p.hidden) visible++;
  });
  filters.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === category)));
  $('#project-count').textContent = `${visible} ${visible === 1 ? 'entry' : 'entries'}`;
}
filters.forEach((b) => b.addEventListener('click', () => showProjects(b.dataset.filter)));
filterGroup.hidden = false;
 
// Email draft form
const form = $('#email-form');
const emailStatus = $('#email-status');
const emailSubmit = form.querySelector('[type="submit"]');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!form.reportValidity()) return;

  emailSubmit.disabled = true;
  emailStatus.textContent = 'Sending your message…';
  try {
    const values = new FormData(form);
    const response = await fetch('/api/hire', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: values.get('name'),
        email: values.get('email'),
        message: values.get('message')
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.detail || 'Unable to send your message.');

    emailStatus.textContent = 'Message sent successfully. Thanks for getting in touch!';
    form.reset();
  } catch (error) {
    console.error(error);
    emailStatus.textContent = error.message || 'Unable to send your message. Please try again later.';
  } finally {
    emailSubmit.disabled = false;
  }
});
form.hidden = false;
 
// Cover image fallback and year
const cover = $('.cover-art img');
cover.addEventListener('error', () => { cover.hidden = true; });
if (cover.complete && cover.naturalWidth === 0) cover.hidden = true;
$('#year').textContent = new Date().getFullYear();
 
// Typing effect (off for reduced motion)
const words = ['Building AI agents', 'Deep Learning', 'Building AI applications', 'Finetuning LLMs', 'Machine Learning'];
const typed = $('.typing-text');
let word = 0, chars = 0, deleting = false;
function type() {
  chars += deleting ? -1 : 1;
  typed.textContent = words[word].slice(0, chars);
  let delay = deleting ? 60 : 100;
  if (!deleting && chars === words[word].length) { deleting = true; delay = 2000; }
  else if (deleting && chars === 0) { deleting = false; word = (word + 1) % words.length; delay = 400; }
  setTimeout(type, delay);
}
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) type();
 
// Chat
const widget = $('#chatWidget'), opener = $('#openChat'), input = $('#chatInput'), log = $('#chatMessages'), send = $('#sendBtn');
const threadId = 'session_' + Math.random().toString(36).slice(2);
const FALLBACK = 'The assistant is unavailable right now. Please email amirbhattrai861@gmail.com.';
function toggleChat(open) {
  widget.classList.toggle('active', open);
  opener.hidden = open;
  (open ? input : opener).focus();
}
opener.addEventListener('click', () => toggleChat(true));
$('#close-chat').addEventListener('click', () => toggleChat(false));
widget.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleChat(false); });
 
function addMessage(who, text) {
  const div = document.createElement('div');
  div.className = `message ${who}`;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}
 
async function sendMessage() {
  const question = input.value.trim();
  if (!question || send.disabled) return;
  addMessage('user', question);
  input.value = '';
  send.disabled = true;
  const bot = addMessage('bot', '');
  bot.innerHTML = '<span class="typing-loader"></span>';
  let answer = '';
  try {
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, thread_id: threadId })
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop();
      for (const part of parts) {
        if (!part.startsWith('data: ') || part.includes('[DONE]')) continue;
        let data;
        try { data = JSON.parse(part.slice(6)); } catch { continue; }
        if (data.token) answer += data.token;
        if (data.error) answer = data.error;
        if (answer) bot.textContent = answer;
        log.scrollTop = log.scrollHeight;
      }
    }
    if (!answer) bot.textContent = FALLBACK;
  } catch (err) {
    console.error(err);
    bot.textContent = answer || FALLBACK;
  } finally {
    send.disabled = false;
  }
}
send.addEventListener('click', sendMessage);
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMessage(); });
 