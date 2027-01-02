"""Writes down short recordings with TinyASR. Started by index.js, which talks to it over stdin and stdout.

In:  one line of JSON {"id", "language", "bytes"}, then that many bytes of 16 kHz mono 16-bit samples.
Out: one line of JSON {"id", "text"} or {"id", "error"}.
It ends when stdin closes, so it never outlives the API.
"""

import json
import sys

from tinyasr_indic import STT


def main() -> None:
    models = {language: STT(language) for language in ("hi", "mr", "en")}  # hi and mr share one model
    source, out = sys.stdin.buffer, sys.stdout
    while line := source.readline():
        job = json.loads(line)
        pcm = source.read(job["bytes"])
        if len(pcm) < job["bytes"]:
            return
        answer = {"id": job["id"]}
        try:
            answer["text"] = models[job["language"]].transcribe(pcm).text
        except Exception as error:  # the next recording may be fine
            print(f"Speech: {type(error).__name__}", file=sys.stderr, flush=True)
            answer["error"] = "failed"
        out.write(json.dumps(answer) + "\n")
        out.flush()


main()
