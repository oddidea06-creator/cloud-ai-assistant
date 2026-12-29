
"use strict";

/* ==========================================
   MY CLOUD AI ASSISTANT
   VERSION 2 — PART 1
========================================== */

const CONFIG = {
  model: "gemini-3.5-flash-lite",
  apiURL: "https://generativelanguage.googleapis.com/v1beta/interactions"
};

const SYSTEM_INSTRUCTIONS = `
You are a helpful personal AI assistant.

LANGUAGE:
- Hindi: Devanagari.
- Urdu: Urdu script.
- English: English.
- Hinglish: Hinglish.
- Follow the language of the user's latest message.

PERSONALITY:
- Friendly, intelligent and helpful.
- Give practical answers.
- Explain technical things simply.
- Never invent facts.
- Remember the current conversation context.
- Interface language must remain English.
`;

let apiKey = "";
let setupStep = 1;
let currentPage = "home";
let currentChatId = null;

let userSettings = {
  userName: "",
  assistantName: "My Assistant",
  language: "Auto Detect",
  responseStyle: "Helpful and Clear",
  personality: "Friendly",
  memoryEnabled: true
};

let conversations = [];

const $ = id => document.getElementById(id);

/* STORAGE */

function saveSettings() {
  localStorage.setItem(
    "my_ai_settings",
    JSON.stringify(userSettings)
  );
}

function loadSettings() {
  try {
    const saved = localStorage.getItem("my_ai_settings");
    if (saved) {
      userSettings = {
        ...userSettings,
        ...JSON.parse(saved)
      };
    }
  } catch (error) {
    console.error(error);
  }
}

function saveConversations() {
  localStorage.setItem(
    "my_ai_conversations",
    JSON.stringify(conversations)
  );
}

function loadConversations() {
  try {
    const saved = localStorage.getItem("my_ai_conversations");
    if (saved) conversations = JSON.parse(saved);
    if (!Array.isArray(conversations)) conversations = [];
  } catch (error) {
    conversations = [];
  }
}

/* SCREEN MANAGEMENT */

function showScreen(screenId) {
  ["loginScreen", "setupScreen", "appScreen"].forEach(id => {
    const element = $(id);
    if (element) element.classList.add("hidden");
  });

  const target = $(screenId);
  if (target) target.classList.remove("hidden");
}

function setStatus(id, message, type = "") {
  const element = $(id);
  if (!element) return;
  element.textContent = message;
  element.className = "status " + type;
}

/* GEMINI API */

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
      data?.error?.message || "Connection failed"
    );
  }

  const answer = extractAnswer(data);

  if (!answer) throw new Error("Empty response");

  return answer;
}

function extractAnswer(data) {
  if (typeof data.output_text === "string") {
    return data.output_text.trim();
  }

  const texts = [];

  if (Array.isArray(data.steps)) {
    data.steps.forEach(step => {
      if (step.type === "model_output" &&
          Array.isArray(step.content)) {
        step.content.forEach(item => {
          if (item.type === "text" && item.text) {
            texts.push(item.text);
          }
        });
      }
    });
  }

  return texts.join("\n").trim();
}

/* LOGIN */

function initializeLogin() {
  const toggleButton = $("toggleKey");
  const testButton = $("testKey");
  const continueButton = $("continueLogin");
  const keyInput = $("apiKey");

  if (!toggleButton || !testButton ||
      !continueButton || !keyInput) return;

  toggleButton.onclick = () => {
    const showing = keyInput.type === "text";
    keyInput.type = showing ? "password" : "text";
    toggleButton.textContent = showing ? "Show" : "Hide";
  };

  testButton.onclick = async () => {
    const key = keyInput.value.trim();

    if (!key) {
      setStatus("loginStatus", "Enter your API key.", "bad");
      return;
    }

    testButton.disabled = true;
    testButton.textContent = "Testing...";
    continueButton.classList.add("hidden");

    try {
      await testGeminiConnection(key);
      apiKey = key;

      setStatus(
        "loginStatus",
        "Connection successful!",
        "good"
      );

      continueButton.classList.remove("hidden");

    } catch (error) {
      setStatus("loginStatus", error.message, "bad");

    } finally {
      testButton.disabled = false;
      testButton.textContent = "Test API Connection";
    }
  };

  continueButton.onclick = () => {
    setupStep = 1;
    showScreen("setupScreen");
    renderSetup();
  };
}

/* SETUP */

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
        </div>
      `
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
        </div>
      `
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
        </div>
      `
    },
    {
      title: "Ready to Launch",
      description: "Your assistant is ready.",
      html: `
        <div class="feature-card">
          <h3>Configuration Complete</h3>
          <p>Your assistant is ready to launch.</p>
        </div>
      `
    }
  ];

  const step = steps[setupStep - 1];

  $("setupTitle").textContent = step.title;
  $("setupDescription").textContent = step.description;
  $("setupFields").innerHTML = step.html;

  if (setupStep === 1) {
    $("userNameInput").value = userSettings.userName;
    $("assistantNameInput").value = userSettings.assistantName;
  }

  if (setupStep === 2) {
    $("languageInput").value = userSettings.language;
    $("styleInput").value = userSettings.responseStyle;
  }

  if (setupStep === 3) {
    $("personalityInput").value = userSettings.personality;
    $("memoryInput").value = String(userSettings.memoryEnabled);
  }

  for (let i = 1; i <= 4; i++) {
    const dot = $("dot" + i);
    if (dot) dot.classList.toggle("done", i <= setupStep);
  }

  $("setupBack").disabled = setupStep === 1;
  $("setupNext").textContent =
    setupStep === 4 ? "Launch My Assistant" : "Continue";

  setStatus("setupStatus", "");
}

function saveCurrentStep() {
  if (setupStep === 1) {
    const name = $("userNameInput").value.trim();
    const assistant = $("assistantNameInput").value.trim();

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
    userSettings.personality = $("personalityInput").value;
    userSettings.memoryEnabled =
      $("memoryInput").value === "true";
  }

  saveSettings();
}

function initializeSetup() {
  $("setupBack").onclick = () => {
    if (setupStep > 1) {
      setupStep--;
      renderSetup();
    }
  };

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

/* ASSISTANT INSTRUCTIONS */

function getAssistantInstructions() {
  return `
${SYSTEM_INSTRUCTIONS}
USER: ${userSettings.userName}
ASSISTANT: ${userSettings.assistantName}
LANGUAGE: ${userSettings.language}
STYLE: ${userSettings.responseStyle}
PERSONALITY: ${userSettings.personality}
MEMORY: ${userSettings.memoryEnabled}
`;
}



/* CHAT MANAGEMENT */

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
    chat.title = message.length > 32
      ? message.substring(0, 32) + "..."
      : message;
  }
}

/* CHAT STYLES */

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
      overflow:hidden;
    }

    .chat-messages {
      flex:1;
      overflow-y:auto;
      padding:18px;
      display:flex;
      flex-direction:column;
      gap:16px;
    }

    .chat-message {
      max-width:88%;
      padding:13px 15px;
      border-radius:14px;
      line-height:1.6;
      white-space:pre-wrap;
      overflow-wrap:anywhere;
    }

    .chat-message.user {
      align-self:flex-end;
      background:#493c91;
      color:white;
    }

    .chat-message.assistant {
      align-self:flex-start;
      background:#252e40;
      color:white;
    }

    .chat-sender {
      display:block;
      font-size:11px;
      opacity:.7;
      margin-bottom:5px;
      font-weight:bold;
    }

    .chat-welcome {
      text-align:center;
      margin:auto;
      color:var(--muted);
      padding:25px;
    }

    .chat-welcome h2 {
      color:var(--text);
    }

    .chat-composer {
      display:flex;
      gap:9px;
      padding:13px;
      border-top:1px solid var(--border);
      background:#151b27;
    }

    .chat-composer textarea {
      resize:none;
      min-height:48px;
      max-height:130px;
      flex:1;
      background:#101722;
    }

    .chat-send {
      min-width:75px;
      align-self:flex-end;
    }

    .chat-tools {
      display:flex;
      justify-content:space-between;
      align-items:center;
      padding:10px 14px;
      border-bottom:1px solid var(--border);
      color:var(--muted);
      font-size:12px;
    }

    .chat-tools button,
    .history-item {
      padding:12px;
      border:1px solid var(--border);
      background:#202737;
      color:white;
      border-radius:9px;
    }

    .history-item {
      margin:10px 0;
      cursor:pointer;
    }

    @media(max-width:600px) {
      .chat-shell {
        height:calc(100vh - 125px);
        min-height:400px;
      }
      .chat-message {
        max-width:95%;
      }
    }
  `;

  document.head.appendChild(style);
}

/* RENDER CHAT */

function renderChat() {
  injectChatStyles();

  const chat = getCurrentChat();
  if (!chat) return;

  $("pageContent").innerHTML = `
    <div class="chat-shell">

      <div class="chat-tools">
        <span>Gemini AI</span>
        <button id="clearCurrentChat">New Chat</button>
      </div>

      <div class="chat-messages" id="chatMessages">
        <div class="chat-welcome">
          <h2>Hello, ${escapeHTML(userSettings.userName)}!</h2>
          <p>I'm ${escapeHTML(userSettings.assistantName)}.</p>
          <p>Ask me anything. I'm ready to help.</p>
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

  if (chat.messages.length > 0) {
    $("chatMessages").innerHTML = "";

    chat.messages.forEach(message => {
      addMessageToScreen(message.role, message.text);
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

/* DISPLAY MESSAGE */

function addMessageToScreen(role, text) {
  const container = $("chatMessages");
  if (!container) return;

  const welcome = container.querySelector(".chat-welcome");
  if (welcome) welcome.remove();

  const message = document.createElement("div");
  message.className = "chat-message " + role;

  const sender = document.createElement("span");
  sender.className = "chat-sender";
  sender.textContent = role === "user"
    ? userSettings.userName || "You"
    : userSettings.assistantName;

  const body = document.createElement("div");
  body.textContent = text;

  message.appendChild(sender);
  message.appendChild(body);
  container.appendChild(message);

  container.scrollTop = container.scrollHeight;
}

/* SEND CHAT MESSAGE */

async function sendChatMessage() {
  const input = $("chatInput");
  const button = $("sendMessage");

  if (!input || !button) return;

  const message = input.value.trim();
  if (!message) return;

  if (!apiKey) {
    alert("Please connect your API key again.");
    showScreen("loginScreen");
    return;
  }

  const chat = getCurrentChat();
  if (!chat) return;

  input.value = "";
  input.disabled = true;
  button.disabled = true;
  button.textContent = "...";

  chat.messages.push({
    role: "user",
    text: message,
    time: new Date().toISOString()
  });

  updateChatTitle(chat, message);
  saveConversations();

  addMessageToScreen("user", message);

  const typing = document.createElement("div");
  typing.className = "chat-message assistant";
  typing.id = "assistantTyping";
  typing.textContent = "Thinking...";

  $("chatMessages").appendChild(typing);

  try {
    const requestBody = {
      model: CONFIG.model,
      input: getAssistantInstructions() +
        "\n\nUser message:\n" + message
    };

    if (chat.interactionId) {
      requestBody.previous_interaction_id = chat.interactionId;
      requestBody.input = message;
    }

    const response = await fetch(CONFIG.apiURL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data?.error?.message || "Gemini request failed"
      );
    }

    const answer = extractAnswer(data);

    if (!answer) {
      throw new Error("Empty AI response.");
    }

    if (data.id) {
      chat.interactionId = data.id;
    }

    const typingElement = $("assistantTyping");
    if (typingElement) typingElement.remove();

    chat.messages.push({
      role: "assistant",
      text: answer,
      time: new Date().toISOString()
    });

    saveConversations();
    addMessageToScreen("assistant", answer);

  } catch (error) {
    const typingElement = $("assistantTyping");
    if (typingElement) typingElement.remove();

    addMessageToScreen(
      "assistant",
      "Sorry, something went wrong.\n" + error.message
    );

  } finally {
    input.disabled = false;
    button.disabled = false;
    button.textContent = "Send";
    input.focus();
  }
}

/* CHAT HISTORY */

function renderHistory() {
  const content = $("pageContent");

  if (conversations.length === 0) {
    content.innerHTML = `
      <div class="placeholder">
        <h2>No Chat History</h2>
        <p>Your conversations will appear here.</p>
        <button class="btn" id="startFirstChat">
          Start New Chat
        </button>
      </div>
    `;

    $("startFirstChat").onclick = createNewChat;
    return;
  }

  content.innerHTML = `
    <div class="placeholder">
      <h2>Your Conversations</h2>
      <div id="historyList"></div>
    </div>
  `;

  const list = $("historyList");

  conversations.forEach(chat => {
    const item = document.createElement("div");
    item.className = "history-item";

    const title = document.createElement("strong");
    title.textContent = chat.title;

    const details = document.createElement("p");
    details.textContent =
      (chat.messages || []).length + " messages";

    item.appendChild(title);
    item.appendChild(details);

    item.onclick = () => {
      currentChatId = chat.id;
      openPage("chat");
    };

    list.appendChild(item);
  });
}

/* NAVIGATION */

function openPage(page) {
  currentPage = page;

  const titles = {
    home: "Home",
    chat: "AI Chat",
    coding: "Coding Assistant",
    agents: "AI Agents",
    skills: "Skills",
    files: "Files",
    history: "Chat History",
    settings: "Settings"
  };

  $("pageTitle").textContent = titles[page] || "Home";

  document.querySelectorAll(".nav-btn[data-page]")
    .forEach(button => {
      button.classList.toggle(
        "active",
        button.dataset.page === page
      );
    });

  const content = $("pageContent");

  if (page === "home") {
    content.innerHTML = `
      <div class="welcome">
        <h1>Welcome, ${escapeHTML(userSettings.userName)}!</h1>
        <p>Your personal AI workspace is ready.</p>
      </div>

      <div class="grid">
        ${feature("✧", "AI Chat", "Talk with your assistant.", "chat")}
        ${feature("⌘", "Coding Assistant", "Programming help.", "coding")}
        ${feature("◈", "AI Agents", "Manage AI agents.", "agents")}
        ${feature("▤", "Files", "Workspace files.", "files")}
        ${feature("✳", "Skills", "Assistant skills.", "skills")}
        ${feature("⚙", "Settings", "Configure your assistant.", "settings")}
      </div>
    `;

  } else if (page === "chat") {
    if (!currentChatId || !getCurrentChat()) {
      if (conversations.length > 0) {
        currentChatId = conversations[0].id;
      } else {
        createNewChat();
        return;
      }
    }

    renderChat();

  } else if (page === "history") {
    renderHistory();

  } else if (page === "settings") {
    content.innerHTML = `
      <div class="placeholder">
        <h2>Assistant Settings</h2>
        <p>Your Name: ${escapeHTML(userSettings.userName)}</p>
        <p>Assistant: ${escapeHTML(userSettings.assistantName)}</p>
        <p>Language: ${escapeHTML(userSettings.language)}</p>
        <p>Style: ${escapeHTML(userSettings.responseStyle)}</p>
        <p>Personality: ${escapeHTML(userSettings.personality)}</p>
        <button class="btn" id="editSetup">Edit Setup</button>
      </div>
    `;

    $("editSetup").onclick = () => {
      setupStep = 1;
      showScreen("setupScreen");
      renderSetup();
    };

  } else {
    content.innerHTML = `
      <div class="placeholder">
        <h2>${escapeHTML(titles[page] || "Workspace")}</h2>
        <p>This feature will be added in a future update.</p>
      </div>
    `;
  }

  $("sidebar").classList.remove("open");
}

/* FEATURE CARDS */

function feature(icon, title, description, page) {
  return `
    <div class="feature-card" style="cursor:pointer"
      onclick="openPage('${page}')">
      <div class="emoji">${icon}</div>
      <h3>${escapeHTML(title)}</h3>
      <p>${escapeHTML(description)}</p>
    </div>
  `;
}

/* SECURITY: ESCAPE HTML */

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

/* NAVIGATION BUTTONS */

function initializeNavigation() {
  document.querySelectorAll(".nav-btn[data-page]")
    .forEach(button => {
      button.addEventListener("click", () => {
        openPage(button.dataset.page);
      });
    });

  $("menuButton").onclick = () => {
    $("sidebar").classList.toggle("open");
  };

  $("newChatTop").onclick = createNewChat;

  $("logoutButton").onclick = () => {
    apiKey = "";
    $("apiKey").value = "";

    setStatus("loginStatus", "Logged out.");
    $("continueLogin").classList.add("hidden");

    showScreen("loginScreen");
  };
}

/* START APPLICATION */

function initializeAgent01() {
  loadSettings();
  loadConversations();

  initializeLogin();
  initializeSetup();
  initializeNavigation();

  showScreen("loginScreen");

  console.log("My Cloud AI Assistant ready.");
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeAgent01
  );
} else {
  initializeAgent01();
}
