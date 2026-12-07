/* Copyright (C) 2026 Enrico Miot (EndrX)
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
// === SKAI for Firefox — Ollama client (MV2, XMLHttpRequest to get past CORS) ===

// =========================================================
// MODEL CHOICE: made only in SKAI Manager (SKAI_APPS.md of skai_manager).
// SKAI Manager writes ~/.mozilla/managed-storage/skai@skorpion.json; the
// add-on reads it with browser.storage.managed (data: skai_enabled,
// chat_model, embed_model, ollama_host). No such file = automatic, AI on.
// Chat model: chat_model when installed ("name" or "name:latest"), else the
// installed CHAT model with the most parameters (details.parameter_size of
// /api/tags, the size on disk breaks ties). Embedding models are never chosen.
// =========================================================
function parameterCount(model) {
  const text  = String((model.details && model.details.parameter_size) || "").trim();
  const match = /^(?:(\d+)\s*x\s*)?([\d.]+)\s*([kKmMbBtT])?/.exec(text);
  if (!match) return 0;
  const mult = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[(match[3] || "").toLowerCase()] || 1;
  const value = parseFloat(match[2]) * mult * (match[1] ? parseInt(match[1], 10) : 1);
  return Number.isFinite(value) ? value : 0;
}

const EMBEDDING_NAME     = /embed|minilm|bge-|bge:|mxbai|nomic-embed|snowflake-arctic-embed|granite-embedding/i;
const EMBEDDING_FAMILIES = ["bert", "nomic-bert", "xlm-roberta", "jina-bert-v2"];

function modelName(model) {
  return String(model.name || model.model || "");
}

function isEmbeddingModel(model) {
  const details  = model.details || {};
  const families = (details.families || []).concat([details.family || ""]).map(f => String(f).toLowerCase());
  return EMBEDDING_NAME.test(modelName(model)) || families.some(f => EMBEDDING_FAMILIES.includes(f));
}

function pickBiggestModel(models) {
  if (!models.length) return null;
  return models.reduce((a, b) => {
    const pa = parameterCount(a), pb = parameterCount(b);
    if (pb !== pa) return pb > pa ? b : a;
    return (b.size || 0) > (a.size || 0) ? b : a;
  });
}

/** The chat model to use: the chosen one when installed, else the biggest installed chat model ("" for none). */
function pickChatModel(models, chosen) {
  if (chosen) {
    // an embedding model can't chat: never taken, even when chosen
    const names = models.filter(m => !isEmbeddingModel(m)).map(modelName);
    const found = [chosen, chosen + ":latest"].find(n => names.includes(n));
    if (found) return found;
  }
  const best = pickBiggestModel(models.filter(m => !isEmbeddingModel(m)));
  return best ? modelName(best) : "";
}

/** What SKAI Manager chose, from the managed storage. Without the file: automatic, AI on. */
async function readManagedSettings() {
  let data = null;
  try {
    data = await browser.storage.managed.get();
  } catch (e) {
    data = null;   // no managed storage file for this add-on
  }
  data = (data && typeof data === "object") ? data : {};
  const host = String(data.ollama_host || "").trim().replace(/\/+$/, "");
  return {
    enabled:   data.skai_enabled !== false,
    chatModel: String(data.chat_model || ""),
    host:      /^https?:\/\/[^\s/]+$/i.test(host) ? host : DEFAULT_OLLAMA_URL
  };
}

/** The models Ollama has (the entries of /api/tags), or null when it does not answer. */
function fetchModels() {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", OLLAMA_BASE_URL + "/api/tags", true);
    xhr.timeout = OLLAMA_PROBE_TIMEOUT;

    xhr.onload = function() {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText).models || []);
          return;
        } catch(e) {
          console.warn("[SKAI] Unreadable /api/tags:", e.message);
        }
      } else {
        console.warn("[SKAI] /api/tags HTTP", xhr.status);
      }
      resolve(null);
    };

    xhr.onerror   = function() { console.warn("[SKAI] Ollama unreachable"); resolve(null); };
    xhr.ontimeout = function() { console.warn("[SKAI] /api/tags timed out"); resolve(null); };

    xhr.send();
  });
}

/** Sets OLLAMA_MODEL; tells the sidebar (MODEL_LOADED) when it changed. */
function setCurrentModel(name) {
  if (name === OLLAMA_MODEL) return;
  OLLAMA_MODEL = name;
  if (name) broadcast({ type: "MODEL_LOADED", model: name });
}

/**
 * Choose the model again (reads SKAI Manager's choice every time, so a change
 * counts at once, without restarting Firefox). Resolves true when there is a
 * model to use; false when the AI is turned off, Ollama is unreachable or it
 * has no chat model: the "AI unavailable" case.
 */
async function loadModel() {
  const cfg = await readManagedSettings();
  OLLAMA_BASE_URL = cfg.host;
  if (!cfg.enabled) {
    console.log("[SKAI] AI turned off in SKAI Manager");
    setCurrentModel("");
    return false;
  }
  const models = await fetchModels();
  if (!models) {
    setCurrentModel("");
    return false;
  }
  const name = pickChatModel(models, cfg.chatModel);
  if (!name) {
    console.warn("[SKAI] Ollama has no chat model installed");
    setCurrentModel("");
    return false;
  }
  if (name !== OLLAMA_MODEL) console.log(`[SKAI] Model: ${name}${cfg.chatModel ? " (SKAI Manager: " + cfg.chatModel + ")" : " (automatic)"}`);
  setCurrentModel(name);
  return true;
}

// =========================================================
// CHAT
// =========================================================
// The answer being generated now (so that Stop can abort it).
let currentChatXHR = null;

// Stops the answer being generated: the only thing that stops askOllama,
// since there is no automatic timeout.
function abortOllama() {
  if (!currentChatXHR) return false;
  currentChatXHR.abort();
  return true;
}

function askOllama(userMessage, history, onChunk) {
  history = history || [];

  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    { role: "user",   content: userMessage }
  ];

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", OLLAMA_BASE_URL + "/api/chat", true);
    xhr.setRequestHeader("Content-Type", "application/json");
    // 0 → the request never expires: wait for the model as long as needed.
    xhr.timeout = OLLAMA_TIMEOUT;

    currentChatXHR = xhr;

    let rawText = "";
    let lastPos = 0;

    // --- "It is taking long" watchdog ----------------------------------
    // Stops nothing: it counts how long no token has arrived and tells the
    // sidebar, again and again while the model stays silent.
    const startedAt  = Date.now();
    let lastActivity = Date.now();
    let lastNotify   = 0;
    let warned       = false;

    const watchdog = setInterval(function() {
      const now  = Date.now();
      const idle = now - lastActivity;
      if (idle < OLLAMA_SLOW_MS) return;
      if (lastNotify && now - lastNotify < OLLAMA_SLOW_REPEAT_MS) return;
      lastNotify = now;
      warned     = true;
      broadcast({
        type:       "AI_SLOW",
        model:      OLLAMA_MODEL,
        elapsedSec: Math.round((now - startedAt) / 1000),
        idleSec:    Math.round(idle / 1000),
        streaming:  rawText.length > 0
      });
    }, 1000);

    function stopWatchdog() {
      clearInterval(watchdog);
      if (warned) broadcast({ type: "AI_SLOW_END" });
      if (currentChatXHR === xhr) currentChatXHR = null;
    }

    function markActivity() {
      lastActivity = Date.now();
      if (warned) {
        // Writing again: remove the notice and re-arm the watchdog.
        warned     = false;
        lastNotify = 0;
        broadcast({ type: "AI_SLOW_END" });
      }
    }
    // --------------------------------------------------------------------

    xhr.onprogress = function() {
      markActivity();

      const chunk = xhr.responseText.slice(lastPos);
      lastPos = xhr.responseText.length;

      const lines = chunk.split("\n").filter(Boolean);
      for (const line of lines) {
        try {
          const parsed = JSON.parse(line);
          if (parsed.message && parsed.message.content) {
            rawText += parsed.message.content;
            if (onChunk) onChunk(parsed.message.content, rawText);
          }
        } catch(e) {}
      }
    };

    xhr.onload = function() {
      stopWatchdog();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parseAIResponse(rawText));
      } else {
        reject(new Error("Ollama HTTP " + xhr.status + ": " + xhr.statusText));
      }
    };

    xhr.onerror = function() {
      stopWatchdog();
      const err = new Error(t("errUnreachable"));
      err.unavailable = true;
      reject(err);
    };

    xhr.onabort = function() {
      stopWatchdog();
      const err = new Error(t("stopped"));
      err.aborted = true;
      reject(err);
    };

    // Safety net, in case OLLAMA_TIMEOUT is set above 0 again.
    xhr.ontimeout = function() {
      stopWatchdog();
      reject(new Error(t("errTimeout")));
    };

    xhr.send(JSON.stringify({
      model:   OLLAMA_MODEL,
      messages: messages,
      stream:  true,
      options: { temperature: 0.3, top_p: 0.9 }
    }));
  });
}

// =========================================================
// HEALTH CHECK (used by background.js)
// =========================================================
function checkOllamaHealth() {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", OLLAMA_BASE_URL + "/api/tags", true);
    xhr.timeout = OLLAMA_HEALTH_TIMEOUT;
    xhr.onload    = function() { resolve(xhr.status >= 200 && xhr.status < 300); };
    xhr.onerror   = function() { resolve(false); };
    xhr.ontimeout = function() { resolve(false); };
    xhr.send();
  });
}

// =========================================================
// AI ANSWER PARSER
// =========================================================
function parseAIResponse(raw) {
  const text = raw.trim();
  try { return JSON.parse(text); } catch(e) {}
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fence) { try { return JSON.parse(fence[1]); } catch(e) {} }
  const braceMatch = text.match(/\{[\s\S]*\}/);
  if (braceMatch) { try { return JSON.parse(braceMatch[0]); } catch(e) {} }
  return {
    decision:  "chat",
    reply:     text || t("notUnderstood"),
    actions:   [],
    reasoning: "fallback"
  };
}
