"""Downloads the documents listed in datasets/knowledge/manifest.json and converts them to plain text
for the assistant's retrieval index (backend/services/rag).

    python datasets/scripts/fetch_knowledge.py            # fetch what is missing, rebuild text
    python datasets/scripts/fetch_knowledge.py --refresh  # download everything again
    python datasets/scripts/fetch_knowledge.py --only=tnau-housing,tnau-disease   # rebuild some sources' text

Output (git-ignored; some sources are copyrighted):
    datasets/knowledge/raw/<id>.<pdf|html>
    datasets/knowledge/text/<id>.txt

PDF text comes from `pdftotext` (poppler) when it is installed, otherwise from `pypdf` (pip install pypdf).
`pdftotext` keeps table rows together, so it is preferred for the cost-norm tables.

A scanned PDF has no text layer (the text comes out under MIN_TEXT_CHARS). Those are read with OCR instead:
pages are rendered by PyMuPDF (pip install pymupdf) and read by Tesseract with the `eng` and `hin` models
(`winget install UB-Mannheim.TesseractOCR`; put hin.traineddata from tessdata_best in ~/tessdata, or set TESSDATA_PREFIX).
A manifest source may set "ocrLang" (default "hin+eng").
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "knowledge"
RAW = ROOT / "raw"
TEXT = ROOT / "text"
USER_AGENT = "Mozilla/5.0 (poultry planner knowledge builder)"
MIN_TEXT_CHARS = 500
OCR_DPI = 300
TESSERACT_WINDOWS = Path("C:/Program Files/Tesseract-OCR/tesseract.exe")


def download(url: str, target: Path) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=120) as response:
        target.write_bytes(response.read())


def pdf_to_text(path: Path, layout: bool) -> str:
    if shutil.which("pdftotext"):
        # Without -enc, Windows builds write Latin-1, which turns dashes, bullets and "°" into replacement characters.
        args = ["pdftotext", "-enc", "UTF-8"] + (["-layout"] if layout else []) + [str(path), "-"]
        return subprocess.run(args, capture_output=True, check=True).stdout.decode("utf-8", "replace")
    try:
        from pypdf import PdfReader
    except ImportError:
        sys.exit("Install poppler (pdftotext) or `pip install pypdf` to read PDFs.")
    return "\n\n".join((page.extract_text() or "") for page in PdfReader(str(path)).pages)


def ocr_pdf(path: Path, lang: str) -> str:
    tesseract = shutil.which("tesseract") or (str(TESSERACT_WINDOWS) if TESSERACT_WINDOWS.exists() else None)
    if not tesseract:
        print(f"  {path.name} is scanned and Tesseract is not installed; no text")
        return ""
    try:
        import pymupdf
    except ImportError:
        print(f"  {path.name} is scanned; `pip install pymupdf` to read it with OCR")
        return ""
    env = dict(os.environ)
    user_tessdata = Path.home() / "tessdata"
    if "TESSDATA_PREFIX" not in env and user_tessdata.exists():
        env["TESSDATA_PREFIX"] = str(user_tessdata)
    pages = []
    with pymupdf.open(path) as document, tempfile.TemporaryDirectory() as folder:
        for number, page in enumerate(document, 1):
            image = Path(folder) / f"page{number}.png"
            page.get_pixmap(dpi=OCR_DPI).save(image)
            result = subprocess.run([tesseract, str(image), "-", "-l", lang, "--psm", "6"],
                                    capture_output=True, env=env)
            pages.append(result.stdout.decode("utf-8", "replace"))
    return "\n\n".join(pages)


TABLE_CELL_MAX_CHARS = 150  # a row with a longer cell is page layout, not data: its cells stay paragraphs
HEADER_CELL_MAX_CHARS = 40


def _cell(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _is_header(cells: list[str]) -> bool:
    """A table's first row names its columns: short cells, none of them a bare figure, at least two filled."""
    filled = [cell for cell in cells if cell]
    figure = re.compile(r"[\d\s.,%/\-–>+<]+")
    return len(filled) >= 2 and all(len(cell) <= HEADER_CELL_MAX_CHARS and not figure.fullmatch(cell) for cell in filled)


class _TextExtractor(HTMLParser):
    """
    HTML to text. Table rows are rebuilt from their cells: pages exported from Word put a <p> in every cell, and
    without this each cell landed on a line of its own, so "14th day" and "IBD Vaccine" were no longer one row
    (the model read the broiler vaccination schedule a row off). A data row under a header row reads
    "Age: 14th day; Vaccine: IBD Vaccine; Route of administration: I/O or I/N." so it survives the search
    collapsing whitespace; layout tables (long cells) keep each cell as paragraphs.
    """

    BLOCKS = {"p", "div", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "section"}

    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []
        self.skip = 0
        self.frames: list[dict] = []  # open tables, rows and cells, innermost last

    def _buffer(self) -> list[str]:
        for frame in reversed(self.frames):
            if frame["kind"] == "cell":
                return frame["buf"]
        return self.parts

    def _close_cell(self) -> None:
        cell = self.frames.pop()
        self.frames[-1]["cells"].append("".join(cell["buf"]))

    def _close_row(self) -> None:
        if self.frames and self.frames[-1]["kind"] == "cell":
            self._close_cell()
        row = self.frames.pop()
        table = next((frame for frame in reversed(self.frames) if frame["kind"] == "table"), None)
        self._buffer().append(self._render_row(row["cells"], table))

    def _close_until(self, kind: str) -> None:
        while self.frames:
            top = self.frames[-1]["kind"]
            if top == "cell":
                self._close_cell()
            elif top == "row":
                self._close_row()
            else:
                self.frames.pop()
            if top == kind:
                return

    def _render_row(self, raw_cells: list[str], table) -> str:
        cells = [_cell(text) for text in raw_cells]
        if not any(cells):
            return "\n"
        if len(cells) < 2 or any(len(cell) > TABLE_CELL_MAX_CHARS for cell in cells):
            return "\n\n" + "\n\n".join(text.strip() for text in raw_cells if text.strip()) + "\n\n"
        if table is not None and table["header"] is None:
            table["header"] = cells if _is_header(cells) else []
            if table["header"]:
                return "\n\n" + " | ".join(cells) + "\n\n"
        header = table["header"] if table is not None else []
        last = table["last"] if table is not None else None
        if header and last and len(cells) < len(header):
            # A cell spanning rows (rowspan) appears in the first of them only: carry it down.
            cells = last[: len(header) - len(cells)] + cells
        if table is not None and header and len(cells) == len(header):
            table["last"] = cells
        if header and len(header) == len(cells):
            pairs = [f"{name}: {value}" if name else value for name, value in zip(header, cells) if value]
            return "\n\n" + "; ".join(pairs) + ".\n\n"
        return "\n\n" + " | ".join(cell for cell in cells if cell) + ".\n\n"

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "head"):
            self.skip += 1
            return
        if self.skip:
            return
        if tag == "table":
            self._buffer().append("\n")
            self.frames.append({"kind": "table", "header": None, "last": None})
        elif tag == "tr":
            if self.frames and self.frames[-1]["kind"] in ("row", "cell"):
                self._close_until("row")  # a row the page left open
            self.frames.append({"kind": "row", "cells": []})
        elif tag in ("td", "th"):
            if self.frames and self.frames[-1]["kind"] == "cell":
                self._close_cell()  # a cell the page left open
            if not self.frames or self.frames[-1]["kind"] != "row":
                self.frames.append({"kind": "row", "cells": []})
            self.frames.append({"kind": "cell", "buf": []})
        elif tag in self.BLOCKS:
            self._buffer().append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "head"):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag in ("td", "th"):
            if self.frames and self.frames[-1]["kind"] == "cell":
                self._close_cell()
        elif tag == "tr":
            if self.frames and self.frames[-1]["kind"] in ("row", "cell"):
                self._close_until("row")
        elif tag == "table":
            if any(frame["kind"] == "table" for frame in self.frames):
                self._close_until("table")
            self._buffer().append("\n")
        elif tag in self.BLOCKS:
            self._buffer().append("\n")

    def handle_data(self, data):
        if not self.skip:
            self._buffer().append(data)

    def close(self):
        super().close()
        while self.frames:
            self._close_until(self.frames[-1]["kind"])


def _blocks_to_text(markup: str) -> str:
    parser = _TextExtractor()
    parser.feed(markup)
    parser.close()
    return html.unescape("".join(parser.parts))


def _next_data_articles(raw: str) -> list[str]:
    """Next.js sites (Vikaspedia) ship the article as HTML inside a JSON blob instead of in the page body."""
    match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', raw, flags=re.S)
    if not match:
        return []
    found: list[str] = []

    def walk(node) -> None:
        if isinstance(node, str):
            if len(node) > 400 and "<" in node and ">" in node:
                found.append(node)
        elif isinstance(node, dict):
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    try:
        walk(json.loads(match.group(1)))
    except ValueError:
        return []
    return found


def html_to_text(path: Path) -> str:
    data = path.read_bytes()
    try:
        raw = data.decode("utf-8")
    except UnicodeDecodeError:
        raw = data.decode("cp1252", "replace")  # older sites (TNAU Agritech) are Windows-1252
    raw = re.sub(r"<!--.*?-->", " ", raw, flags=re.S)
    articles = _next_data_articles(raw)
    if articles:
        return "\n\n".join(_blocks_to_text(article) for article in articles)
    return _blocks_to_text(raw)


def tidy(text: str) -> str:
    text = text.replace("\r", "").replace("\x0c", "\n\n").replace(" ", " ")
    text = re.sub(r"[ \t]+", " ", text)
    lines = [line.strip() for line in text.split("\n")]
    # Drop bare page numbers and rows of dots or dashes.
    lines = [line for line in lines if not re.fullmatch(r"(page )?\d{1,3}|[.\-_=\s|]{1,}", line, flags=re.I)]
    # Site navigation bars; a table row with figures in it is data and stays.
    lines = [line for line in lines if line.count(" | ") < 4 or re.search(r"\d", line)]
    text = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", text).strip() + "\n"


def trim(text: str, source: dict) -> str:
    """Keeps the article: from the source's `textStart` up to its `textEnd`, when the manifest gives them."""
    start, end = source.get("textStart"), source.get("textEnd")
    if start and start in text:
        text = text[text.index(start):]
    if end and end in text:
        text = text[: text.index(end)].rstrip() + "\n"
    return text


def main() -> None:
    refresh = "--refresh" in sys.argv
    only_arg = next((arg for arg in sys.argv if arg.startswith("--only=")), None)
    only = set(only_arg[len("--only="):].split(",")) if only_arg else None
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    RAW.mkdir(parents=True, exist_ok=True)
    TEXT.mkdir(parents=True, exist_ok=True)

    for source in manifest["sources"]:
        if only is not None and source["id"] not in only:
            continue
        extension = "pdf" if source["format"] == "pdf" else "html"
        raw_path = RAW / f"{source['id']}.{extension}"
        if refresh or not raw_path.exists():
            print(f"download {source['id']}")
            try:
                download(source["url"], raw_path)
            except Exception as err:  # keep going: a missing source is reported, not fatal
                print(f"  FAILED: {err}")
                continue
        text = pdf_to_text(raw_path, source.get("layout", False)) if extension == "pdf" else html_to_text(raw_path)
        if extension == "pdf" and len(text.strip()) < MIN_TEXT_CHARS:
            print(f"  {source['id']}: no text layer, reading with OCR")
            text = ocr_pdf(raw_path, source.get("ocrLang", "hin+eng")) or text
        text = trim(tidy(text), source)
        (TEXT / f"{source['id']}.txt").write_text(text, encoding="utf-8")
        print(f"  {source['id']}: {len(text.split()):,} words")


if __name__ == "__main__":
    main()
