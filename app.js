
"use strict";

/* ==========================================
   AGENT 01 — MAIN ASSISTANT
   LOGIN + SETUP + APP NAVIGATION
========================================== */

const CONFIG = {
  model: "gemini-3.5-flash-lite",
  apiBase: "https://generativelanguage.googleapis.com/v1beta/models/",
  aiStudioURL: "https://aistudio.google.com/app/apikey"
};

const SYSTEM_INSTRUCTIONS = `
You are a personal AI assistant.

LANGUAGE:
- Reply in the same language and script as the user's latest message.
- Hindi: Devanagari.
- Urdu: Urdu script.
- English: English.
- Hinglish: Hinglish.

IDENTITY:
- Call the user by their saved name.
- Use your configured assistant name.
- Be helpful, honest and practical.
- Never claim an action was completed unless it actually was.
- The application interface must remain in English.
`;

let apiKey = "";
let setupStep = 1;
let currentPage = "home";

let userSettings = {
  userName: "",
  assistantName: "My Assistant",
  language: "Auto Detect",
  responseStyle: "Helpful and Clear",
  personality: "Friendly",
  memoryEnabled: true
};

const $ = id => document.getElementById(id);

/* STORAGE */

function saveSettings() {
  try {
    localStorage.setItem("my_ai_settings", JSON.stringify(userSettings));
  } catch (error) {
    console.error("Settings could not be saved:", error);
  }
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
    console.error("Settings loading failed:", error);
  }
}

/* SCREEN MANAGEMENT */

function showScreen(screenId) {
  ["loginScreen", "setupScreen", "appScreen"].forEach(id => {
    const element = $(id);
    if (element) element.classList.add("hidden");
  });

  const target = $(screenId);

  if (target) {
    target.classList.remove("hidden");
  }
}

function setStatus(id, message, type = "") {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.className = "status " + type;
}

/* GEMINI CONNECTION */

async function testGeminiConnection(key) {
  const url =
    CONFIG.apiBase +
    encodeURIComponent(CONFIG.model) +
    ":generateContent";

  const response = await fetch(url, {
    method: "POST",

    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": key
    },

    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Reply with exactly: CONNECTION OK"
            }
          ]
        }
      ],

      generationConfig: {
        maxOutputTokens: 30
      }
    })
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data?.error?.message ||
      "Connection failed: " + response.status
    );
  }

  const answer = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("");

  if (!answer) {
    throw new Error("Gemini returned an empty response.");
  }

  return answer;
}

/* LOGIN */

function initializeLogin() {
  const toggleButton = $("toggleKey");
  const testButton = $("testKey");
  const continueButton = $("continueLogin");
  const keyInput = $("apiKey");

  if (!toggleButton || !testButton || !continueButton || !keyInput) {
    console.error("Login elements are missing from index.html");
    return;
  }

  toggleButton.onclick = () => {
    const showing = keyInput.type === "text";

    keyInput.type = showing ? "password" : "text";
    toggleButton.textContent = showing ? "Show" : "Hide";
  };

  testButton.onclick = async () => {
    const key = keyInput.value.trim();

    if (!key) {
      setStatus(
        "loginStatus",
        "Please enter your Gemini API key.",
        "bad"
      );
      return;
    }

    testButton.disabled = true;
    testButton.textContent = "Testing Connection...";
    continueButton.classList.add("hidden");

    try {
      await testGeminiConnection(key);

      apiKey = key;

      setStatus(
        "loginStatus",
        "Connection successful! Gemini is ready.",
        "good"
      );

      continueButton.classList.remove("hidden");

    } catch (error) {
      apiKey = "";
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

/* SETUP WIZARD */

function renderSetup() {
  const steps = [
    {
      title: "Your Identity",
      description: "Tell your assistant who you are.",
      html: `
        <div class="field">
          <label>Your Name</label>
          <input id="userNameInput" placeholder="Enter your name">
        </div>

        <div class="field">
          <label>Assistant Name</label>
          <input id="assistantNameInput" placeholder="Enter assistant name">
        </div>
      `
    },

    {
      title: "Language & Communication",
      description: "Choose how your assistant communicates.",
      html: `
        <div class="field">
          <label>Conversation Language</label>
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
      description: "Configure your assistant's personality.",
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
      description: "Your assistant configuration is complete.",
      html: `
        <div class="feature-card">
          <h3>Assistant Configuration</h3>
          <p>Your personal AI assistant is ready for launch.</p>
          <p class="small">Your settings will be saved on this device.</p>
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

    if (dot) {
      dot.classList.toggle("done", i <= setupStep);
    }
  }

  $("setupBack").disabled = setupStep === 1;

  $("setupNext").textContent =
    setupStep === 4 ? "Launch My Assistant" : "Continue";

  setStatus("setupStatus", "");
}

/* SAVE SETUP DATA */

function saveCurrentStep() {
  if (setupStep === 1) {
    const name = $("userNameInput").value.trim();
    const assistant = $("assistantNameInput").value.trim();

    if (!name || !assistant) {
      throw new Error("Please enter both names.");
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

/* SETUP BUTTONS */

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

USER NAME: ${userSettings.userName}
ASSISTANT NAME: ${userSettings.assistantName}
LANGUAGE: ${userSettings.language}
RESPONSE STYLE: ${userSettings.responseStyle}
PERSONALITY: ${userSettings.personality}
MEMORY ENABLED: ${userSettings.memoryEnabled}

Always follow these preferences.
`;
}

/* APP NAVIGATION */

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

  document.querySelectorAll(".nav-btn[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  const content = $("pageContent");

  if (page === "home") {
    content.innerHTML = `
      <div class="welcome">
        <h1>Welcome, ${escapeHTML(userSettings.userName)}!</h1>
        <p>Your personal AI workspace is ready.</p>
      </div>

      <div class="grid">
        ${feature("✧", "AI Chat", "Talk with your personal assistant.", "chat")}
        ${feature("⌘", "Coding Assistant", "Get help with programming.", "coding")}
        ${feature("◈", "AI Agents", "Manage your AI agents.", "agents")}
        ${feature("▤", "Files", "Manage your workspace files.", "files")}
        ${feature("✳", "Skills", "Explore assistant skills.", "skills")}
        ${feature("⚙", "Settings", "Configure your assistant.", "settings")}
      </div>
    `;

  } else if (page === "settings") {
    content.innerHTML = `
      <div class="placeholder">
        <h2>Assistant Settings</h2>
        <p><b>Your Name:</b> ${escapeHTML(userSettings.userName)}</p>
        <p><b>Assistant Name:</b> ${escapeHTML(userSettings.assistantName)}</p>
        <p><b>Language:</b> ${escapeHTML(userSettings.language)}</p>
        <p><b>Response Style:</b> ${escapeHTML(userSettings.responseStyle)}</p>
        <p><b>Personality:</b> ${escapeHTML(userSettings.personality)}</p>
        <p><b>Memory:</b> ${userSettings.memoryEnabled ? "Enabled" : "Disabled"}</p>
        <button class="btn" id="editSetup">Edit Setup</button>
      </div>
    `;

    $("editSetup").onclick = () => {
      setupStep = 1;
      showScreen("setupScreen");
      renderSetup();
    };

  } else {
    const descriptions = {
      chat: "Your AI conversation workspace will be connected next.",
      coding: "Your coding assistant will be added in a future update.",
      agents: "Your specialized AI agents will appear here.",
      skills: "Your assistant skills will appear here.",
      files: "Your file management tools will appear here.",
      history: "Your saved conversations will appear here."
    };

    content.innerHTML = `
      <div class="placeholder">
        <h2>${escapeHTML(titles[page] || "Workspace")}</h2>
        <p>${escapeHTML(descriptions[page] || "Workspace coming soon.")}</p>
      </div>
    `;
  }

  $("sidebar").classList.remove("open");
}

function feature(icon, title, description, page) {
  return `
    <div class="feature-card" style="cursor:pointer"
      onclick="openPage('${page}')">
      <div class="emoji">${icon}</div>
      <h3>${title}</h3>
      <p>${description}</p>
    </div>
  `;
}

/* HTML ESCAPING */

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

/* OTHER BUTTONS */

function initializeNavigation() {
  document.querySelectorAll(".nav-btn[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      openPage(button.dataset.page);
    });
  });

  $("menuButton").onclick = () => {
    $("sidebar").classList.toggle("open");
  };

  $("newChatTop").onclick = () => openPage("chat");

  $("logoutButton").onclick = () => {
    apiKey = "";
    $("apiKey").value = "";

    setStatus("loginStatus", "You have been logged out.");
    $("continueLogin").classList.add("hidden");

    showScreen("loginScreen");
  };
}

/* START AGENT 01 */

function initializeAgent01() {
  loadSettings();
  initializeLogin();
  initializeSetup();
  initializeNavigation();

  showScreen("loginScreen");

  console.log("Agent 01 — Main Assistant initialized.");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeAgent01);
} else {
  initializeAgent01();
}
