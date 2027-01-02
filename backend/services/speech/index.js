// What the farmer says, written down: a short recording in, its words out. Telegram's open TinyASR model does it on
// this server (worker.py, one Python process started on the first recording), so the voice goes to no other company.
// Without the program (`npm run speech:install`) the browser's own speech recognition is used. See docs/adr/0008.

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const SAMPLE_RATE = 16_000;
const MAX_SECONDS = 31;
/** 16-bit mono samples. */
const MAX_BYTES = MAX_SECONDS * SAMPLE_RATE * 2;

const FOLDER = path.join(__dirname, "..", "..", ".speech");
const INSTALLED = process.platform === "win32" ? path.join(FOLDER, "Scripts", "python.exe") : path.join(FOLDER, "bin", "python");

/** SPEECH_PYTHON: another Python with the packages, or "off". */
const python = () => String(process.env.SPEECH_PYTHON || "").trim() || INSTALLED;
/** Written last by scripts/installSpeech.js, so a half-finished install does not count. */
const READY = path.join(FOLDER, "ready");
const isSpeechInstalled = () => python() !== "off" && existsSync(python() === INSTALLED ? READY : python());

class SpeechError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// The model writes an Indian "lakh" in English as another word. After a number only the sum makes sense.
const NUMBER = "\\d[\\d,.]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|half|quarter|few";
const MISHEARD = new RegExp(`\\b(${NUMBER})\\s+(?:lark|luck|lack|lunch|lac)(s|es)?\\b`, "gi");
const withLakhs = (text) => text.replace(MISHEARD, (_, number, plural) => `${number} lakh${plural ? "s" : ""}`);

function createSpeech({ command, args, timeoutMs = 20_000, maxWaiting = 6 } = {}) {
  let child = null;
  let active = null;
  let nextId = 1;
  const waiting = [];

  const settle = (error, text) => {
    const job = active;
    if (!job) return;
    active = null;
    clearTimeout(job.timer);
    if (error) job.reject(error);
    else job.resolve(text);
    next();
  };

  function start() {
    // Only what Python needs: the server's keys stay out of a process that reads strangers' recordings.
    const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PYTHONUTF8: "1" };
    const started = spawn(command || python(), args || [process.env.SPEECH_WORKER || path.join(__dirname, "worker.py")], {
      env,
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
    });
    child = started;
    const gone = (reason) => {
      if (child !== started) return;
      child = null;
      settle(new SpeechError(reason, "SPEECH_UNAVAILABLE"));
    };
    started.on("error", () => gone("The speech program could not be started"));
    started.on("exit", () => gone("The speech program stopped"));
    started.stdin.on("error", () => {}); // it stopped while being written to: "exit" tells
    started.stdout.setEncoding("utf8");
    let held = "";
    started.stdout.on("data", (chunk) => {
      const lines = (held + chunk).split("\n");
      held = lines.pop();
      for (const line of lines) {
        let answer;
        try {
          answer = JSON.parse(line);
        } catch {
          continue;
        }
        if (child !== started || answer?.id !== active?.id) continue;
        if (typeof answer.text === "string") settle(null, answer.text);
        else settle(new SpeechError("The recording could not be read", "SPEECH_UNAVAILABLE"));
      }
    });
  }

  function stop() {
    const old = child;
    child = null;
    old?.kill();
  }

  // One at a time: the model uses a whole core, and the server has two.
  function next() {
    if (active || waiting.length === 0) return;
    active = waiting.shift();
    active.timer = setTimeout(() => {
      stop();
      settle(new SpeechError("The speech program took too long", "SPEECH_UNAVAILABLE"));
    }, timeoutMs);
    if (!child) start();
    const { id, language, pcm } = active;
    child.stdin.write(`${JSON.stringify({ id, language, bytes: pcm.length })}\n`);
    child.stdin.write(pcm);
  }

  return {
    /** `pcm`: 16-bit mono samples at 16 kHz. Empty when nobody spoke. The recording is kept nowhere. */
    async transcribe({ pcm, language }) {
      if (waiting.length + (active ? 1 : 0) >= maxWaiting) throw new SpeechError("Too many recordings are waiting", "SPEECH_BUSY");
      const text = await new Promise((resolve, reject) => {
        waiting.push({ id: nextId++, pcm, language, resolve, reject });
        next();
      });
      return language === "en" ? withLakhs(text.trim()) : text.trim();
    },
    close() {
      const error = new SpeechError("The speech program was closed", "SPEECH_UNAVAILABLE");
      waiting.splice(0).forEach((job) => job.reject(error));
      stop();
      settle(error);
    },
  };
}

module.exports = { createSpeech, isSpeechInstalled, withLakhs, SpeechError, MAX_BYTES, FOLDER, INSTALLED, READY };
