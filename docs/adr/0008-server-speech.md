# 0008: The server writes down what farmers say, with TinyASR

Status: accepted (2027-01-02)

## Context

The microphone used the browser's own speech recognition. Some browsers send the voice to their maker, and some have no
recognition at all, so the microphone was missing there. Telegram published TinyASR in December 2026: open speech models
(Apache 2.0) of about 32 MB that need no graphics card. Its makers report 7.8 % wrong words in English, 10.4 % in Hindi
and 18.2 % in Marathi on read speech ([model card](https://huggingface.co/TelegramMessenger/TinyASR)).

It also runs inside the browser, but then every farmer downloads about 32 MB first and the phone needs about 120 MB of
memory. No hosted service offers it.

## Decision

`POST /api/voice/transcribe` takes at most 31 seconds of sound and returns the words. `backend/services/speech` keeps one
Python process (`worker.py`, package `tinyasr-indic`) and talks to it over its input and output: no port and no second
service. Visitors may use it too, because the setup questions come before signing in; they have a lower limit.

The browser sends plain 16 kHz samples, so the server never decodes a media file from a stranger. Recordings are not
stored or logged.

When the program is missing, busy or fails, the browser's own recognition is used, where there is one.

## Consequences

- No running cost. It uses one of the server's two cores while it writes, one recording at a time, with six waiting.
- Words appear after the farmer stops talking, not while they talk.
- Plain samples are larger than compressed sound: about 32 KB for each second of talking.
- `tinyasr-indic` is a young package by one person, not by Telegram. Its version and hashes are pinned, and its Python
  code was read on 2027-01-02 (the compiled engine inside it was not).
- In English the model writes "lakh" as "lark", "luck" or "lunch"; `withLakhs` puts it right after a number.
- Checked with computer voices only. Real farmers, noisy sheds and the speed on the Oracle server are not yet measured.
