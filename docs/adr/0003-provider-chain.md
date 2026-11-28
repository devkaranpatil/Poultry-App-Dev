# 0003: Answer through a chain: hosted open model, then NVIDIA, then the server's own Qwen

Status: accepted (2026-11-28). Replaces "the server's Qwen first", tried earlier the same day.

## Context

The free Oracle ARM server can run Qwen3-4B, which keeps answers private and free. In the live test on 2026-11-28,
though, a new question took 221 s, and the local model gave no first word within 45 s. Free hosted tiers answer in
seconds but have per-minute and monthly limits (Groq's free tier: 7,000 input tokens a minute, about 2,700 per
question).

## Decision

`LLM_CHAIN=primary,nvidia,local` (`backend/services/llm/chain.js`): a hosted open model on an OpenAI-style API first,
NVIDIA's API second, and the server's Qwen last. A provider that fails, is rate-limited or is too slow with its first
word hands the question to the next. The local model answers one question at a time and is skipped while busy.
Hosted calls are counted per month (`AI_HOSTED_CALLS_PER_MONTH`) and questions per person per day.

## Consequences

- Measured after the change: 1.2 to 5 s to the first word; a Groq 429 handed over to NVIDIA, which answered in 2 s.
- Answer quality depends on which provider answered, so the advisor shows "answered by" and the evaluation can be run
  per provider. Unpaced runs send most questions to NVIDIA; its five misses (80/85) were all about answer quality.
- When every hosted provider is down or used up, the app still answers, slowly, and says so ("slow mode").
