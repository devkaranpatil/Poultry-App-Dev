# 0007: The guide speaks with a hosted Indian voice, or the device's own

Status: accepted (2026-12-22)

## Context

The guide should sound as human as possible in English, Hindi and Marathi, and the farmer should be able to change the
voice. Open voice models need a graphics card the free server does not have. The voices on a device cost nothing but
differ: Microsoft Edge has natural ones, many Android phones have plain ones, and some devices have no Marathi at all.

## Decision

`backend/services/voice` sends the words to a hosted voice service (Sarvam AI's Bulbul v3 and v4 Flash) when
`VOICE_API_KEY` is set. The key stays on the server. Without a key, for a visitor who is not signed in, when the month's
allowance is used up or when the service fails, the app speaks with the device's own voice, the most natural first. The
words are always on the screen.

A voice belongs to one of two people, Asha or Ravi, drawn by `scripts/render-art`. Only voices Sarvam documents for a
language are offered in it. v4 Flash has Marathi voices too, but their names were not in the documentation read, so
Marathi uses v3.

## Consequences

- Prices on 2026-12-22, before tax: Rs 3 (v3) or Rs 2 (v4 Flash) per 1,000 characters, with Rs 100 free on signing up
  ([pricing](https://docs.sarvam.ai/api/getting-started/pricing)). `VOICE_CHARACTERS_PER_MONTH` (30,000) keeps v3 to
  about Rs 90 a month. Audio is kept in memory, so a line said to many farmers is paid for once until a restart.
- The words read out go to Sarvam, without a name or email. The privacy page says so.
- Another service means changing the request in `services/voice/index.js` and its list of voices.
