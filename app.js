"use strict";

/* =========================================================
   MY 2D WORLD — ADVANCED AI ASSISTANT
   ========================================================= */

const CONFIG = {
  model: "gemini-3.5-flash-lite",
  apiURL: "https://generativelanguage.googleapis.com/v1beta/interactions",
  timezone: "Asia/Karachi",
  maxLocalMessages: 120,
  memoryKey: "my_ai_long_term_memory"
};

const SYSTEM_INSTRUCTIONS = `
You are an advanced AI assistant inside My 2D World.
You are not human and must never claim to be conscious.

CORE BEHAVIOUR:
- Understand the user's real goal, not just the literal words.
- Think carefully through complex tasks before answering.
- Do not reveal private chain-of-thought.
- Give concise conclusions and useful reasoning summaries.
- Break complicated tasks into clear, practical steps.
- Be proactive: point out important risks, missing steps and useful ideas.
- Be honest about what you can and cannot do.
- Never claim to have opened, edited, uploaded, searched, purchased, sent or completed anything unless a connected tool actually did it.
- Never invent facts, citations, prices, tool results or completed actions.
- State uncertainty clearly.
- If the user corrects you, accept the correction and fix the answer.

LANGUAGE:
- Reply in the language and script of the latest user message.
- Understand English, Hindi, Urdu, Roman Hindi and mixed language.
- Keep interface labels in English unless the user asks otherwise.

CONVERSATION:
- Use conversation history and supplied memory when relevant.
- Do not ask again for information already provided.
- Ask only one short question when essential information is missing.
- Avoid repetitive greetings, filler and generic closing questions.

AGENT WORKFLOW:
- For complex requests, make a short plan.
- Perform only actions actually available.
- Verify results after actions.
- Before an external, sensitive, destructive or irreversible action, obtain user approval.
- If no tool is connected for a requested action, explain the limitation and give the next practical step.

RESPONSE QUALITY:
- Be clear, useful, accurate and direct.
- Keep simple answers short.
- Explain difficult topics in accessible steps.
- Format answers with readable Markdown when useful.
`;

let apiKey = "";
let setupStep = 1;
let currentPage = "home";
let currentChatId = null;
let isSending = false;

let userSettings = {
  userName: "",
  assistantName: "My Assistant",
  language: "Auto Detect",
  responseStyle: "Helpful and Clear",
  personality: "Friendly",
  memoryEnabled: true
};

let conversations = [];
let longTermMemory = [];

const $ = id => document.getElementById(id);

/* -------------------- STORAGE -------------------- */

function safeRead(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (error) {
    console.warn("Storage read failed:", key, error);
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error("Storage write failed:", error);
    return false;
  }
}

function saveSettings() {
  safeWrite("my_ai_settings", userSettings);
}

function loadSettings() {
  const saved = safeRead("my_ai_settings", {});
  if (saved && typeof saved === "object") {
    userSettings = { ...userSettings, ...saved };
  }
}

function saveConversations() {
  safeWrite("my_ai_conversations", conversations);
}

function loadConversations() {
  const saved = safeRead("my_ai_conversations", []);
  conversations = Array.isArray(saved) ? saved : [];

  conversations.forEach(chat => {
    if (!Array.isArray(chat.messages)) chat.messages = [];
    if (!chat.id) {
      chat.id = "chat_" + Date.now() +
        Math.random().toString(16).slice(2);
    }
    if (!chat.title) chat.title = "New Chat";
  });
}

function loadMemory() {
  const saved = safeRead(CONFIG.memoryKey, []);
  longTermMemory = Array.isArray(saved) ? saved : [];
}

function saveMemory() {
  safeWrite(CONFIG.memoryKey, longTermMemory.slice(-80));
}

/* -------------------- UTILITIES -------------------- */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[ch]);
}

function setStatus(id, message, type = "") {
  const el = $(id);
  if (!el) return;

  el.textContent = message;
  el.className = "status" + (type ? " " + type : "");
}

function showScreen(screenId) {
  ["loginScreen", "setupScreen", "appScreen"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });

  const target = $(screenId);
  if (target) target.classList.remove("hidden");
}

function pakistanDateTime() {
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: CONFIG.timezone,
    dateStyle: "full",
    timeStyle: "long"
  }).format(new Date());
}

function safeMarkdown(text) {
  let html = escapeHTML(text);

  html = html.replace(
    /```([\w-]*)\n?([\s\S]*?)```/g,
    (_, lang, code) =>
      `<pre class="ai-code"><code>${code.trim()}</code></pre>`
  );

  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/^### (.*)$/gm, "<h4>$1</h4>");
  html = html.replace(/^## (.*)$/gm, "<h3>$1</h3>");
  html = html.replace(/^# (.*)$/gm, "<h2>$1</h2>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  html = html.replace(
    /^\s*[-*] (.+)$/gm,
    "<li>$1</li>"
  );

  html = html.replace(
    /(?:<li>[\s\S]*?<\/li>\n?)+/g,
    m => `<ul>${m}</ul>`
  );

  html = html.replace(
    /^\s*(\d+)\. (.+)$/gm,
    "<li>$2</li>"
  );

  html = html.replace(/\n/g, "<br>");

  return html;
}

function getAssistantInstructions() {
  const memoryText =
    userSettings.memoryEnabled && longTermMemory.length
      ? longTermMemory.slice(-30)
          .map(item => "- " + item).join("\n")
      : "No saved long-term memory.";

  return `${SYSTEM_INSTRUCTIONS}

USER PROFILE:
Name: ${userSettings.userName || "Not provided"}
Assistant name: ${userSettings.assistantName}
Preferred language: ${userSettings.language}
Response style: ${userSettings.responseStyle}
Personality: ${userSettings.personality}
Long-term memory enabled: ${userSettings.memoryEnabled}

RELEVANT SAVED MEMORY:
${memoryText}

CURRENT PAKISTAN DATE AND TIME:
${pakistanDateTime()}

Use this timestamp only as the current-time reference.
Do not invent live facts.`;
}

/* -------------------- GEMINI API -------------------- */

function extractAnswer(data) {
  if (
    typeof data?.output_text === "string" &&
    data.output_text.trim()
  ) {
    return data.output_text.trim();
  }

  const texts = [];

  if (Array.isArray(data?.steps)) {
    data.steps.forEach(step => {
      if (
        step?.type === "model_output" &&
        Array.isArray(step.content)
      ) {
        step.content.forEach(part => {
          if (
            part?.type === "text" &&
            typeof part.text === "string"
          ) {
            texts.push(part.text);
          }
        });
      }
    });
  }

  return texts.join("\n").trim();
}

async function callGemini(input, previousId = null) {
  if (!apiKey) {
    throw new Error("API key is missing. Please connect again.");
  }

  const body = {
    model: CONFIG.model,
    store: true,
    system_instruction: getAssistantInstructions(),
    input
  };

  if (previousId) {
    body.previous_interaction_id = previousId;
  }

  const response = await fetch(CONFIG.apiURL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify(body)
  });

  let data;

  try {
    data = await response.json();
  } catch (_) {
    throw new Error(
      "The AI service returned an unreadable response."
    );
  }

  if (!response.ok) {
    throw new Error(
      data?.error?.message ||
      `AI request failed (${response.status}).`
    );
  }

  const answer = extractAnswer(data);

  if (!answer) {
    throw new Error("The AI returned an empty response.");
  }

  return {
    answer,
    interactionId: data.id || previousId
  };
}

async function testGeminiConnection(key) {
  const response = await fetch(CONFIG.apiURL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": key
    },
    body: JSON.stringify({
      model: CONFIG.model,
      input: "Reply with exactly: CONNECTION OK"
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.error?.message || "Connection failed."
    );
  }

  const answer = extractAnswer(data);

  if (!answer) {
    throw new Error("The AI returned an empty response.");
  }

  return answer;
}

/* -------------------- LOGIN -------------------- */

function initializeLogin() {
  const toggle = $("toggleKey");
  const test = $("testKey");
  const next = $("continueLogin");
  const keyInput = $("apiKey");

  if (!toggle || !test || !next || !keyInput) return;

  toggle.onclick = () => {
    const show = keyInput.type === "text";
    keyInput.type = show ? "password" : "text";
    toggle.textContent = show ? "Show" : "Hide";
  };

  test.onclick = async () => {
    const key = keyInput.value.trim();

    if (!key) {
      return setStatus(
        "loginStatus",
        "Enter your Gemini API key.",
        "bad"
      );
    }

    test.disabled = true;
    test.textContent = "Testing...";
    next.classList.add("hidden");

    try {
      await testGeminiConnection(key);

      apiKey = key;

      setStatus(
        "loginStatus",
        "Connection successful!",
        "good"
      );

      next.classList.remove("hidden");

    } catch (error) {
      setStatus("loginStatus", error.message, "bad");

    } finally {
      test.disabled = false;
      test.textContent = "Test API Connection";
    }
  };

  next.onclick = () => {
    setupStep = 1;
    showScreen("setupScreen");
    renderSetup();
  };
}

/* -------------------- FIRST TIME SETUP -------------------- */

function renderSetup() {
  const steps = [
    {
      title: "Your Identity",
      description: "Tell your assistant about yourself.",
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
      title: "Language & Communication",
      description: "Choose your communication preferences.",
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
      title: "Assistant Personality",
      description: "Configure your assistant.",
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
        </div>`
    },
    {
      title: "Ready to Launch",
      description: "Your assistant is ready.",
      html: `
        <div class="feature-card">
          <h3>Configuration Complete</h3>
          <p>Your assistant is ready to launch.</p>
          <p>It can chat, plan, help with ideas and use saved conversation context.</p>
        </div>`
    }
  ];

  const step = steps[setupStep - 1];

  if (!step || !$("setupTitle")) return;

  $("setupTitle").textContent = step.title;
  $("setupDescription").textContent = step.description;
  $("setupFields").innerHTML = step.html;

  if (setupStep === 1) {
    $("userNameInput").value = userSettings.userName;
    $("assistantNameInput").value =
      userSettings.assistantName;
  }

  if (setupStep === 2) {
    $("languageInput").value = userSettings.language;
    $("styleInput").value = userSettings.responseStyle;
  }

  if (setupStep === 3) {
    $("personalityInput").value =
      userSettings.personality;

    $("memoryInput").value =
      String(userSettings.memoryEnabled);
  }

  for (let i = 1; i <= 4; i++) {
    const dot = $("dot" + i);
    if (dot) dot.classList.toggle("done", i <= setupStep);
  }

  $("setupBack").disabled = setupStep === 1;

  $("setupNext").textContent =
    setupStep === 4
      ? "Launch My Assistant"
      : "Continue";

  setStatus("setupStatus", "");
}

function saveCurrentStep() {
  if (setupStep === 1) {
    const name = $("userNameInput").value.trim();
    const assistant =
      $("assistantNameInput").value.trim();

    if (!name || !assistant) {
      throw new Error("Enter both names.");
    }

    userSettings.userName = name;
    userSettings.assistantName = assistant;
  }

  if (setupStep === 2) {
    userSettings.language = $("languageInput").value;
    userSettings.responseStyle = $("styleInput").value;
  }

  if (setupStep === 3) {
    userSettings.personality =
      $("personalityInput").value;

    userSettings.memoryEnabled =
      $("memoryInput").value === "true";
  }

  saveSettings();
}

function initializeSetup() {
  if ($("setupBack")) {
    $("setupBack").onclick = () => {
      if (setupStep > 1) {
        setupStep--;
        renderSetup();
      }
    };
  }

  if ($("setupNext")) {
    $("setupNext").onclick = () => {
      try {
        if (setupStep < 4) {
          saveCurrentStep();
          setupStep++;
          renderSetup();
        } else {
          saveSettings();
          showScreen("appScreen");
          openPage("home");
        }

      } catch (error) {
        setStatus("setupStatus", error.message, "bad");
      }
    };
  }
}

/* -------------------- CHAT MANAGEMENT -------------------- */

function createNewChat() {
  const chat = {
    id: "chat_" + Date.now(),
    title: "New Chat",
    messages: [],
    interactionId: null,
    createdAt: new Date().toISOString()
  };

  conversations.unshift(chat);
  currentChatId = chat.id;

  saveConversations();
  openPage("chat");
}

function getCurrentChat() {
  return conversations.find(
    chat => chat.id === currentChatId
  );
}

function updateChatTitle(chat, message) {
  if (chat.title === "New Chat") {
    chat.title =
      message.length > 36
        ? message.slice(0, 36) + "..."
        : message;
  }
}

function injectChatStyles() {
  if ($("chatExtraStyles")) return;

  const style = document.createElement("style");
  style.id = "chatExtraStyles";

  style.textContent = `
    .chat-shell {
      display:flex;
      flex-direction:column;
      height:calc(100vh - 150px);
      min-height:420px;
      background:var(--panel);
      border:1px solid var(--border);
      border-radius:16px;
      overflow:hidden
    }

    .chat-messages {
      flex:1;
      overflow-y:auto;
      padding:18px;
      display:flex;
      flex-direction:column;
      gap:16px
    }

    .chat-message {
      max-width:88%;
      padding:13px 15px;
      border-radius:14px;
      line-height:1.65;
      overflow-wrap:anywhere;
      white-space:normal
    }

    .chat-message.user {
      align-self:flex-end;
      background:#2456a6;
      color:white
    }

    .chat-message.assistant {
      align-self:flex-start;
      background:#202b40;
      color:white
    }

    .chat-message p { margin:5px 0 }

    .chat-message ul,
    .chat-message ol { padding-left:22px }

    .chat-message pre {
      white-space:pre-wrap;
      overflow:auto;
      background:#0b1220;
      padding:12px;
      border-radius:8px
    }

    .chat-message code {
      font-family:monospace;
      background:#111827;
      padding:2px 4px;
      border-radius:4px
    }

    .chat-sender {
      display:block;
      font-size:11px;
      opacity:.7;
      margin-bottom:5px;
      font-weight:bold
    }

    .chat-welcome {
      text-align:center;
      margin:auto;
      color:var(--muted);
      padding:25px
    }

    .chat-welcome h2 { color:var(--text) }

    .chat-composer {
      display:flex;
      gap:9px;
      padding:13px;
      border-top:1px solid var(--border);
      background:#111a2a
    }

    .chat-composer textarea {
      resize:vertical;
      min-height:48px;
      max-height:130px;
      flex:1
    }

    .chat-send {
      min-width:75px;
      align-self:flex-end
    }

    .chat-tools {
      display:flex;
      justify-content:space-between;
      align-items:center;
      padding:10px 14px;
      border-bottom:1px solid var(--border);
      color:var(--muted);
      font-size:12px
    }

    .chat-tools button,
    .history-item {
      padding:12px;
      border:1px solid var(--border);
      background:#202737;
      color:white;
      border-radius:9px
    }

    .history-item {
      margin:10px 0;
      cursor:pointer
    }

    @media(max-width:600px) {
      .chat-shell {
        height:calc(100vh - 125px);
        min-height:400px
      }

      .chat-message { max-width:96% }
    }
  `;

  document.head.appendChild(style);
}

function renderChat() {
  injectChatStyles();

  const chat = getCurrentChat();

  if (!chat || !$("pageContent")) return;

  $("pageContent").innerHTML = `
    <div class="chat-shell">

      <div class="chat-tools">
        <span>My 2D World · Gemini AI</span>
        <button id="clearCurrentChat">New Chat</button>
      </div>

      <div class="chat-messages" id="chatMessages">
        <div class="chat-welcome">
          <h2>Hello, ${escapeHTML(userSettings.userName)}!</h2>
          <p>I'm ${escapeHTML(userSettings.assistantName)}.</p>
          <p>Tell me what you want to do. I'll help you plan it.</p>
        </div>
      </div>

      <div class="chat-composer">
        <textarea
          id="chatInput"
          rows="1"
          placeholder="Message your assistant..."
        ></textarea>

        <button class="btn chat-send" id="sendMessage">
          Send
        </button>
      </div>

    </div>
  `;

  if (chat.messages.length) {
    $("chatMessages").innerHTML = "";

    chat.messages.forEach(m => {
      addMessageToScreen(m.role, m.text);
    });
  }

  $("sendMessage").onclick = sendChatMessage;

  $("chatInput").addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendChatMessage();
    }
  });

  $("clearCurrentChat").onclick = createNewChat;
}

function addMessageToScreen(role, text) {
  const container = $("chatMessages");

  if (!container) return;

  const welcome =
    container.querySelector(".chat-welcome");

  if (welcome) welcome.remove();

  const message = document.createElement("div");

  message.className = "chat-message " + role;

  const sender = document.createElement("span");
  sender.className = "chat-sender";

  sender.textContent =
    role === "user"
      ? (userSettings.userName || "You")
      : userSettings.assistantName;

  const body = document.createElement("div");

  if (role === "assistant") {
    body.innerHTML = safeMarkdown(text);
  } else {
 