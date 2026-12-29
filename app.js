
'use strict';

/* ============================================================
   MY 2D WORLD — CHATBOT CORE
   Chatbot only: chat, history, memory, reasoning, web search.
   ============================================================ */

const CONFIG = Object.freeze({
  model: 'gemini-2.5-flash',
  apiURL: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  timezone: 'Asia/Karachi',
  maxMessagesPerChat: 160,
  maxContextMessages: 24,
  maxMemoryItems: 100,
  requestTimeout: 90000,
  retryCount: 2,
  storage: {
    settings: 'my_ai_settings',
    conversations: 'my_ai_conversations',
    memory: 'my_ai_long_term_memory'
  }
});

const SYSTEM_INSTRUCTIONS = `
You are My 2D World, a capable general-purpose AI chatbot.
You are an AI system, not a human and not conscious.

CORE RULES
- Understand the user's actual intent, including short follow-ups.
- Reply in the language and script used by the latest user message.
- Understand Hindi, Urdu, Roman Hindi, English and mixed language.
- Answer the actual question first. Be direct, clear and useful.
- For simple questions, keep the answer short.
- For complex tasks, explain practical steps in order.
- Use available conversation history and supplied memory.
- Never claim to remember a conversation that is not present.
- Never invent facts, sources, search results, links or prices.
- If information is uncertain, say what is uncertain.
- If corrected, acknowledge the error and provide the correction.
- Do not expose private chain-of-thought.
- Provide concise explanations of conclusions.

REASONING QUALITY
- Identify what is being asked and important constraints.
- Check assumptions, calculations, dates and contradictions.
- Separate verified facts, estimates and opinions.
- Cover every part of multi-part requests.
- Ask one concise question only when essential information is missing.
- Never pretend more code lines automatically means more intelligence.

WEB SEARCH
- Use Google Search grounding for current or changing information.
- Use search when explicitly requested and available.
- Base searched claims on returned sources.
- Never say you searched if no search was performed.
- Search results may be incomplete.

MEMORY
- Use only memory supplied in the request context.
- Do not invent personal details.
- Do not pretend to remember unavailable conversations.
- Respect requests to remember or forget.

SAFETY AND ACTIONS
- Never claim to send, upload, purchase, edit or delete anything
  unless the app actually performs that action.
- Ask before destructive or irreversible actions.
- Explain important security and privacy risks plainly.
`;

let apiKey = '';
let setupStep = 1;
let currentPage = 'home';
let currentChatId = null;
let isSending = false;
let abortController = null;

let userSettings = {
  userName: '',
  assistantName: 'My Assistant',
  language: 'Auto Detect',
  responseStyle: 'Helpful and Clear',
  personality: 'Friendly',
  memoryEnabled: true,
  webSearchEnabled: true
};

let conversations = [];
let longTermMemory = [];

const $ = id => document.getElementById(id);
const nowISO = () => new Date().toISOString();

/* --------------------------- STORAGE --------------------------- */

function safeRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch (error) {
    console.warn('Could not read local data:', key, error);
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error('Could not save local data:', key, error);
    return false;
  }
}

function saveSettings() {
  return safeWrite(CONFIG.storage.settings, userSettings);
}

function loadSettings() {
  const saved = safeRead(CONFIG.storage.settings, {});
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    userSettings = { ...userSettings, ...saved };
  }
}

function saveConversations() {
  return safeWrite(CONFIG.storage.conversations, conversations);
}

function loadConversations() {
  const saved = safeRead(CONFIG.storage.conversations, []);
  conversations = Array.isArray(saved) ? saved : [];

  conversations = conversations.map(chat => ({
    id: String(chat.id || makeId('chat')),
    title: String(chat.title || 'New Chat'),
    messages: Array.isArray(chat.messages) ? chat.messages : [],
    interactionId: chat.interactionId || null,
    createdAt: chat.createdAt || nowISO(),
    updatedAt: chat.updatedAt || chat.createdAt || nowISO()
  }));
}

function loadMemory() {
  const saved = safeRead(CONFIG.storage.memory, []);
  longTermMemory = Array.isArray(saved)
    ? saved.filter(item => typeof item === 'string')
        .slice(-CONFIG.maxMemoryItems)
    : [];
}

function saveMemory() {
  return safeWrite(
    CONFIG.storage.memory,
    longTermMemory.slice(-CONFIG.maxMemoryItems)
  );
}

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/* --------------------------- UTILITIES --------------------------- */

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function setStatus(id, message, type = '') {
  const element = $(id);
  if (!element) return;
  element.textContent = message;
  element.className = 'status' + (type ? ` ${type}` : '');
}

function showScreen(screenId) {
  ['loginScreen', 'setupScreen', 'appScreen'].forEach(id => {
    const element = $(id);
    if (element) element.classList.add('hidden');
  });

  const target = $(screenId);
  if (target) target.classList.remove('hidden');
}

function pakistanDateTime() {
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: CONFIG.timezone,
    dateStyle: 'full',
    timeStyle: 'long'
  }).format(new Date());
}

function safeURL(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch (_) {
    return '';
  }
}

function safeMarkdown(source) {
  let html = escapeHTML(source);

  html = html.replace(
    /```([\w-]*)\n?([\s\S]*?)```/g,
    (_, language, code) =>
      `<pre class="ai-code"><code>${code.trim()}</code></pre>`
  );

  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  html = html.replace(/^### (.*)$/gm, '<h4>$1</h4>');
  html = html.replace(/^## (.*)$/gm, '<h3>$1</h3>');
  html = html.replace(/^# (.*)$/gm, '<h2>$1</h2>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

  html = html.replace(
    /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,
    (_, label, url) => {
      const safe = safeURL(url);
      return safe
        ? `<a href="${escapeHTML(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : label;
    }
  );

  html = html.replace(/^\s*[-*] (.+)$/gm, '<li>$1</li>');
  html = html.replace(
    /(?:<li>[\s\S]*?<\/li>\n?)+/g,
    block => `<ul>${block}</ul>`
  );
  html = html.replace(/^\s*\d+\. (.+)$/gm, '<li>$1</li>');
  html = html.replace(/\n/g, '<br>');

  return html;
}

function appendSourceLinks(text, annotations) {
  const unique = new Map();

  (annotations || []).forEach(annotation => {
    if (annotation?.type !== 'url_citation') return;

    const url = safeURL(annotation.url);
    if (url) unique.set(url, annotation.title || url);
  });

  if (!unique.size) return text;

  const sources = [...unique.entries()]
    .map(([url, title], index) =>
      `${index + 1}. [${title}](${url})`
    )
    .join('\n');

  return `${text}\n\n**Sources**\n${sources}`;
}

function getCurrentChat() {
  return conversations.find(chat => chat.id === currentChatId) || null;
}

function updateChatTitle(chat, firstMessage) {
  if (chat.title !== 'New Chat') return;

  const cleaned = String(firstMessage).replace(/\s+/g, ' ').trim();

  chat.title = cleaned.length > 42
    ? `${cleaned.slice(0, 42)}…`
    : (cleaned || 'New Chat');
}

/* --------------------------- MEMORY --------------------------- */

function rememberFact(value) {
  const fact = String(value || '').trim().slice(0, 1200);
  if (!fact) return false;

  const duplicate = longTermMemory.some(
    item => item.toLowerCase() === fact.toLowerCase()
  );

  if (duplicate) return true;

  longTermMemory.push(fact);
  longTermMemory = longTermMemory.slice(-CONFIG.maxMemoryItems);
  saveMemory();

  return true;
}

function forgetFact(value) {
  const query = String(value || '').trim().toLowerCase();
  if (!query) return false;

  const before = longTermMemory.length;

  longTermMemory = longTermMemory.filter(
    item => !item.toLowerCase().includes(query)
  );

  saveMemory();
  return longTermMemory.length !== before;
}

function handleMemoryCommand(message) {
  const text = String(message).trim();

  const rememberMatch = text.match(
    /^(?:remember(?:\s+that)?|याद रखना|یاد رکھنا)\s*[:：-]?\s*(.+)$/i
  );

  if (rememberMatch) {
    rememberFact(rememberMatch[1]);
    return 'यह बात आपकी ऐप की लोकल Memory में सेव कर दी गई है।';
  }

  const forgetMatch = text.match(
    /^(?:forget(?:\s+that)?|भूल जाओ|بھول جاؤ)\s*[:：-]?\s*(.+)$/i
  );

  if (forgetMatch) {
    const removed = forgetFact(forgetMatch[1]);

    return removed
      ? 'यह जानकारी लोकल Memory से हटा दी गई है।'
      : 'इस वाक्य से मेल खाती Memory नहीं मिली।';
  }

  return null;
}

function relevantMemoryFor(message) {
  if (!userSettings.memoryEnabled || !longTermMemory.length) {
    return [];
  }

  const words = String(message)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length > 3);

  if (!words.length) return longTermMemory.slice(-12);

  const ranked = longTermMemory.map(item => {
    const lower = item.toLowerCase();

    const score = words.reduce(
      (sum, word) => sum + (lower.includes(word) ? 1 : 0),
      0
    );

    return { item, score };
  });

  const matches = ranked
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return (
    matches.length
      ? matches.map(entry => entry.item)
      : longTermMemory.slice(-5)
  ).slice(0, 12);
}

/* --------------------------- CHAT PROMPT --------------------------- */

function getAssistantInstructions(latestMessage = '') {
  const memory = relevantMemoryFor(latestMessage);
  const chat = getCurrentChat();

  const history = (chat?.messages || [])
    .slice(-CONFIG.maxContextMessages)
    .map(item =>
      `${item.role === 'assistant' ? 'Assistant' : 'User'}: ${String(item.text || '').slice(0, 5000)}`
    )
    .join('\n\n');

  return `${SYSTEM_INSTRUCTIONS}

USER PROFILE
- User name: ${userSettings.userName || 'Not provided'}
- Assistant name: ${userSettings.assistantName || 'My Assistant'}
- Preferred language: ${userSettings.language || 'Auto Detect'}
- Response style: ${userSettings.responseStyle || 'Helpful and Clear'}
- Personality: ${userSettings.personality || 'Friendly'}
- Current date/time in Pakistan: ${pakistanDateTime()}

RELEVANT SAVED MEMORY
${memory.length
    ? memory.map(item => `- ${item}`).join('\n')
    : 'No relevant saved memory.'}

RECENT LOCAL CONVERSATION
${history || 'No earlier messages in this chat.'}

LATEST USER MESSAGE
${String(latestMessage).slice(0, 12000)}

Use the conversation above as context.
Do not repeat it unnecessarily.
Answer the latest user message directly.`;
}

/* --------------------------- GEMINI INTERACTIONS API --------------------------- */

function extractInteraction(data) {
  const texts = [];
  const annotations = [];

  for (const step of data?.steps || []) {
    if (step?.type !== 'model_output') continue;

    for (const part of step.content || []) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        texts.push(part.text);

        if (Array.isArray(part.annotations)) {
          annotations.push(...part.annotations);
        }
      }
    }
  }

  const text =
    typeof data?.output_text === 'string' && data.output_text.trim()
      ? data.output_text.trim()
      : texts.join('\n').trim();

  return { text, annotations };
}

async function requestGemini(message, previousId = null, keyOverride = '') {
  const key = keyOverride || apiKey;

  if (!key) {
    throw new Error('Gemini API key missing. Please connect your key again.');
  }

  const body = {
    model: CONFIG.model,
    store: true,
    system_instruction: getAssistantInstructions(message),
    input: message,
    tools: userSettings.webSearchEnabled
      ? [{ type: 'google_search' }]
      : []
  };

  if (previousId) {
    body.previous_interaction_id = previousId;
  }

  let lastError;

  for (let attempt = 0; attempt <= CONFIG.retryCount; attempt += 1) {
    const controller = new AbortController();

    const timer = setTimeout(
      () => controller.abort(),
      CONFIG.requestTimeout
    );

    try {
      const response = await fetch(CONFIG.apiURL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const detail =
          data?.error?.message ||
          `Gemini request failed (${response.status}).`;

        throw new Error(detail);
      }

      const result = extractInteraction(data);

      if (!result.text) {
        throw new Error('Gemini returned an empty response.');
      }

      return {
        answer: appendSourceLinks(result.text, result.annotations),
        interactionId: data.id || previousId,
        steps: Array.isArray(data.steps) ? data.steps : [],
        searched: (data.steps || []).some(
          step => step.type === 'google_search_call'
        )
      };

    } catch (error) {
      lastError = error;

      if (error.name === 'AbortError') {
        throw new Error('Request timed out. Please try again.');
      }

      if (attempt >= CONFIG.retryCount || !navigator.onLine) {
        throw error;
      }

      await new Promise(resolve =>
        setTimeout(resolve, 800 * (attempt + 1))
      );

    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('Unable to contact Gemini.');
}

async function testGeminiConnection(key) {
  const result = await requestGemini(
    'Reply with exactly: CONNECTION OK',
    null,
    key
  );

  return result.answer;
}

/* --------------------------- LOGIN --------------------------- */

function initializeLogin() {
  const toggle = $('toggleKey');
  const test = $('testKey');
  const next = $('continueLogin');
  const keyInput = $('apiKey');

  if (!toggle || !test || !next || !keyInput) return;

  toggle.onclick = () => {
    const visible = keyInput.type === 'text';

    keyInput.type = visible ? 'password' : 'text';
    toggle.textContent = visible ? 'Show' : 'Hide';
  };

  test.onclick = async () => {
    const key = keyInput.value.trim();

    if (!key) {
      return setStatus(
        'loginStatus',
        'Enter your Gemini API key.',
        'bad'
      );
    }

    test.disabled = true;
    test.textContent = 'Testing…';
    next.classList.add('hidden');

    try {
      await testGeminiConnection(key);

      apiKey = key;
      setStatus('loginStatus', 'Connection successful!', 'good');
      next.classList.remove('hidden');

    } catch (error) {
      setStatus('loginStatus', error.message, 'bad');

    } finally {
      test.disabled = false;
      test.textContent = 'Test API Connection';
    }
  };

  next.onclick = () => {
    setupStep = 1;
    showScreen('setupScreen');
    renderSetup();
  };
}

/* --------------------------- SETUP --------------------------- */

function renderSetup() {
  const steps = [
    {
      title: 'Your Identity',
      description: 'Tell your assistant about yourself.',
      html: `
        <div class="field">
          <label>Your Name</label>
          <input id="userNameInput" placeholder="Your name">
        </div>
        <div class="field">
          <label>Assistant Name</label>
          <input id="assistantNameInput" placeholder="Assistant name">
        </div>`
    },
    {
      title: 'Language & Communication',
      description: 'Choose your communication preferences.',
      html: `
        <div class="field">
          <label>Language</label>
          <select id="languageInput">
            <option>Auto Detect</option>
            <option>English</option>
            <option>Hindi</option>
            <option>Urdu</option>
            <option>Hinglish</option>
          </select>
        </div>
        <div class="field">
          <label>Response Style</label>
          <select id="styleInput">
            <option>Helpful and Clear</option>
            <option>Short and Direct</option>
            <option>Detailed and Educational</option>
            <option>Professional</option>
            <option>Creative and Friendly</option>
          </select>
        </div>`
    },
    {
      title: 'Assistant Personality',
      description: 'Configure your assistant and memory.',
      html: `
        <div class="field">
          <label>Personality</label>
          <select id="personalityInput">
            <option>Friendly</option>
            <option>Professional</option>
            <option>Creative</option>
            <option>Analytical</option>
          </select>
        </div>
        <div class="field">
          <label>Memory</label>
          <select id="memoryInput">
            <option value="true">Enable Memory</option>
            <option value="false">Disable Memory</option>
          </select>
        </div>
        <div class="field">
          <label>Web Search</label>
          <select id="webSearchInput">
            <option value="true">Enable Google Search</option>
            <option value="false">Disable Search</option>
          </select>
        </div>`
    },
    {
      title: 'Ready to Launch',
      description: 'Your chatbot is configured.',
      html: `
        <div class="feature-card">
          <h3>Configuration Complete</h3>
          <p>Your assistant can chat, use saved context and Google Search when available.</p>
        </div>`
    }
  ];

  const step = steps[setupStep - 1];

  if (!step || !$('setupTitle')) return;

  $('setupTitle').textContent = step.title;
  $('setupDescription').textContent = step.description;
  $('setupFields').innerHTML = step.html;

  if (setupStep === 1) {
    $('userNameInput').value = userSettings.userName;
    $('assistantNameInput').value = userSettings.assistantName;
  }

  if (setupStep === 2) {
    $('languageInput').value = userSettings.language;
    $('styleInput').value = userSettings.responseStyle;
  }

  if (setupStep === 3) {
    $('personalityInput').value = userSettings.personality;
    $('memoryInput').value = String(userSettings.memoryEnabled);
    $('webSearchInput').value = String(userSettings.webSearchEnabled);
  }

  for (let index = 1; index <= 4; index += 1) {
    const dot = $('dot' + index);
    if (dot) dot.classList.toggle('done', index <= setupStep);
  }

  if ($('setupBack')) {
    $('setupBack').disabled = setupStep === 1;
  }

  if ($('setupNext')) {
    $('setupNext').textContent =
      setupStep === 4 ? 'Launch My Assistant' : 'Continue';
  }

  setStatus('setupStatus', '');
}

function saveCurrentStep() {
  if (setupStep === 1) {
    const name = $('userNameInput').value.trim();
    const assistant = $('assistantNameInput').value.trim();

    if (!name || !assistant) {
      throw new Error('Enter both names.');
    }

    userSettings.userName = name;
    userSettings.assistantName = assistant;
  }

  if (setupStep === 2) {
    userSettings.language = $('languageInput').value;
    userSettings.responseStyle = $('styleInput').value;
  }

  if (setupStep === 3) {
    userSettings.personality = $('personal    userSettings.personality = $('personalityInput').value;
    userSettings.memoryEnabled = $('memoryInput').value === 'true';
    userSettings.webSearchEnabled = $('webSearchInput').value === 'true';
  }

  saveSettings();
}

function initializeSetup() {
  const next = $('setupNext');
  const back = $('setupBack');

  if (next) {
    next.onclick = () => {
      try {
        saveCurrentStep();

        if (setupStep < 4) {
          setupStep += 1;
          renderSetup();
          return;
        }

        saveSettings();
        saveConversations();
        saveMemory();

        showScreen('appScreen');
        currentPage = 'chat';
        renderChatPage();
      } catch (error) {
        setStatus('setupStatus', error.message, 'bad');
      }
    };
  }

  if (back) {
    back.onclick = () => {
      if (setupStep > 1) {
        setupStep -= 1;
        renderSetup();
      }
    };
  }
}

/* --------------------------- CHAT MANAGEMENT --------------------------- */

function createNewChat() {
  const chat = {
    id: makeId('chat'),
    title: 'New Chat',
    messages: [],
    interactionId: null,
    createdAt: nowISO(),
    updatedAt: nowISO()
  };

  conversations.unshift(chat);
  currentChatId = chat.id;

  saveConversations();
  renderChatPage();

  return chat;
}

function selectChat(chatId) {
  const chat = conversations.find(item => item.id === chatId);
  if (!chat) return;

  currentChatId = chat.id;
  renderChatPage();
}

function deleteChat(chatId) {
  const chat = conversations.find(item => item.id === chatId);
  if (!chat) return;

  if (!confirm(`Delete "${chat.title}"? This cannot be undone.`)) {
    return;
  }

  conversations = conversations.filter(item => item.id !== chatId);

  if (currentChatId === chatId) {
    currentChatId = conversations[0]?.id || null;
  }

  saveConversations();
  renderChatPage();
}

function addMessage(role, text, extra = {}) {
  const chat = getCurrentChat();
  if (!chat) return null;

  const message = {
    id: makeId('message'),
    role,
    text: String(text || ''),
    createdAt: nowISO(),
    ...extra
  };

  chat.messages.push(message);
  chat.messages = chat.messages.slice(-CONFIG.maxMessagesPerChat);
  chat.updatedAt = nowISO();

  saveConversations();
  return message;
}

/* --------------------------- CHAT UI --------------------------- */

function renderChatPage() {
  const container = $('pageContent');
  if (!container) return;

  let chat = getCurrentChat();

  if (!chat) {
    chat = createNewChat();
    return;
  }

  container.innerHTML = `
    <section class="chat-layout">
      <aside class="chat-history">
        <div class="chat-history-header">
          <strong>Chat History</strong>
          <button id="newChatButton" type="button">+ New Chat</button>
        </div>
        <div class="chat-history-list">
          ${conversations.map(item => `
            <div class="history-item ${item.id === currentChatId ? 'active' : ''}">
              <button class="history-select" data-chat-id="${escapeHTML(item.id)}">
                ${escapeHTML(item.title)}
              </button>
              <button class="history-delete" data-delete-chat="${escapeHTML(item.id)}" aria-label="Delete chat">×</button>
            </div>
          `).join('')}
        </div>
      </aside>

      <section class="chat-main">
        <div class="chat-topbar">
          <strong>${escapeHTML(chat.title)}</strong>
          <span class="chat-indicator">My 2D World</span>
        </div>

        <div id="messageList" class="message-list">
          ${chat.messages.length
            ? chat.messages.map(renderMessage).join('')
            : `<div class="chat-welcome">
                <h2>Hello${userSettings.userName ? ', ' + escapeHTML(userSettings.userName) : ''}!</h2>
                <p>What would you like to work on today?</p>
              </div>`
          }
        </div>

        <form id="chatForm" class="chat-composer">
          <textarea id="chatInput" rows="1" placeholder="Message My 2D World..." required></textarea>
          <button id="sendButton" type="submit">Send</button>
          <button id="stopButton" type="button" hidden>Stop</button>
        </form>

        <div class="chat-footnote">AI can make mistakes. Verify important information.</div>
      </section>
    </section>
  `;

  $('newChatButton')?.addEventListener('click', createNewChat);

  container.querySelectorAll('[data-chat-id]').forEach(button => {
    button.addEventListener('click', () => {
      selectChat(button.dataset.chatId);
    });
  });

  container.querySelectorAll('[data-delete-chat]').forEach(button => {
    button.addEventListener('click', () => {
      deleteChat(button.dataset.deleteChat);
    });
  });

  $('chatForm')?.addEventListener('submit', handleChatSubmit);
  $('stopButton')?.addEventListener('click', stopGeneration);

  scrollMessagesToBottom();
}

function renderMessage(message) {
  const role = message.role === 'assistant' ? 'assistant' : 'user';

  return `
    <article class="message ${role}">
      <div class="message-avatar">${role === 'assistant' ? 'AI' : 'You'}</div>
      <div class="message-body">
        <div class="message-content">${safeMarkdown(message.text)}</div>
        <div class="message-time">${escapeHTML(
          new Date(message.createdAt || nowISO()).toLocaleTimeString('en-PK', {
            hour: '2-digit',
            minute: '2-digit'
          })
        )}</div>
      </div>
    </article>
  `;
}

function scrollMessagesToBottom() {
  const list = $('messageList');
  if (list) list.scrollTop = list.scrollHeight;
}

function setGeneratingState(active) {
  isSending = active;

  const send = $('sendButton');
  const stop = $('stopButton');
  const input = $('chatInput');

  if (send) send.disabled = active;
  if (stop) stop.hidden = !active;
  if (input) input.disabled = active;
}

function showTypingIndicator() {
  const list = $('messageList');
  if (!list) return;

  const old = $('typingIndicator');
  if (old) old.remove();

  const indicator = document.createElement('div');
  indicator.id = 'typingIndicator';
  indicator.className = 'typing-indicator';
  indicator.textContent = 'My 2D World is thinking…';

  list.appendChild(indicator);
  scrollMessagesToBottom();
}

function removeTypingIndicator() {
  $('typingIndicator')?.remove();
}

/* --------------------------- SEND AND RECEIVE --------------------------- */

async function handleChatSubmit(event) {
  event.preventDefault();

  if (isSending) return;

  const input = $('chatInput');
  const message = input?.value.trim();

  if (!message) return;

  const memoryResponse = handleMemoryCommand(message);

  if (memoryResponse) {
    if (!getCurrentChat()) createNewChat();

    addMessage('user', message);
    addMessage('assistant', memoryResponse);
    renderChatPage();
    return;
  }

  if (!getCurrentChat()) createNewChat();

  const chat = getCurrentChat();

  updateChatTitle(chat, message);
  addMessage('user', message);

  const previousId = chat.interactionId;

  input.value = '';
  setGeneratingState(true);
  showTypingIndicator();

  try {
    abortController = new AbortController();

    const result = await requestGeminiWithAbort(
      message,
      previousId,
      abortController.signal
    );

    chat.interactionId = result.interactionId || chat.interactionId;

    addMessage('assistant', result.answer, {
      searched: result.searched
    });

    saveConversations();

  } catch (error) {
    if (error.name === 'AbortError') {
      addMessage('assistant', 'Response generation was stopped.');
    } else {
      addMessage(
        'assistant',
        `Sorry, an error occurred: ${error.message}`
      );
    }

  } finally {
    abortController = null;
    removeTypingIndicator();
    setGeneratingState(false);
    renderChatPage();
  }
}

async function requestGeminiWithAbort(message, previousId, signal) {
  const key = apiKey;

  if (!key) {
    throw new Error('API key is missing. Please reconnect your Gemini key.');
  }

  const body = {
    model: CONFIG.model,
    store: true,
    system_instruction: getAssistantInstructions(message),
    input: message,
    tools: userSettings.webSearchEnabled
      ? [{ type: 'google_search' }]
      : []
  };

  if (previousId) {
    body.previous_interaction_id = previousId;
  }

  const response = await fetch(CONFIG.apiURL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key
    },
    body: JSON.stringify(body),
    signal
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data?.error?.message || `Gemini error: ${response.status}`
    );
  }

  const result = extractInteraction(data);

  if (!result.text) {
    throw new Error('The AI returned an empty response.');
  }

  return {
    answer: appendSourceLinks(result.text, result.annotations),
    interactionId: data.id || previousId,
    searched: (data.steps || []).some(
      step => step.type === 'google_search_call'
    )
  };
}

function stopGeneration() {
  if (abortController) {
    abortController.abort();
  }
}

/* --------------------------- CHAT NAVIGATION --------------------------- */

function initializeChatNavigation() {
  const newChat = $('newChatTop');

  if (newChat) {
    newChat.onclick = createNewChat;
  }

  const menu = $('menuButton');
  const sidebar = $('sidebar');

  if (menu && sidebar) {
    menu.onclick = () => sidebar.classList.toggle('open');
  }

  document.querySelectorAll('.nav-btn').forEach(button => {
    button.addEventListener('click', () => {
      const page = button.dataset.page;

      if (page !== 'chat' && page !== 'home') return;

      currentPage = page;
      document.querySelectorAll('.nav-btn').forEach(item => {
        item.classList.toggle('active', item === button);
      });

      renderChatPage();

      if (sidebar) sidebar.classList.remove('open');
    });
  });
}

/* --------------------------- APPLICATION START --------------------------- */

function initializeApplication() {
  loadSettings();
  loadConversations();
  loadMemory();

  initializeLogin();
  initializeSetup();
  initializeChatNavigation();

  if (conversations.length) {
    currentChatId = conversations[0].id;
  }

  const savedKey = safeRead('my_ai_api_key', '');

  if (typeof savedKey === 'string' && savedKey) {
    apiKey = savedKey;
    showScreen('appScreen');
    renderChatPage();
  } else {
    showScreen('loginScreen');
  }
}

document.addEventListener('DOMContentLoaded', initializeApplication);