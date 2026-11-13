#!/usr/bin/env python3
"""Focused PR 38 not-found boundary check. Reads a running server. No writes."""

import json
import os
import re
import sys
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ORIGIN = os.environ.get("CHECK_ORIGIN", "http://127.0.0.1:3402")
ENV_LOCAL = Path(
    os.environ.get(
        "ENV_LOCAL",
        "/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e/apps/marketing/.env.local",
    )
)

PATHS = [
    "/",
    "/definitely-missing-merge-check",
    "/missing/nested/path",
    "/contact",
    "/studio",
    "/studio/presentation",
]


def load_secret_markers():
    markers = []
    if not ENV_LOCAL.exists():
        return markers
    for line in ENV_LOCAL.read_text().splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        key, value = s.split("=", 1)
        value = value.strip().strip('"').strip("'")
        if key.endswith("TOKEN") or key.endswith("SECRET") or key.endswith("KEY"):
            if len(value) >= 12:
                markers.append(key)
                markers.append(value)  # searched, never printed
    return markers


class VisibleCounter(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip_depth = 0
        self.counts = {
            "header": 0,
            "footer": 0,
            "main": 0,
            "primary": 0,
            "skip_text": 0,
            "not_found_copy": 0,
            "studio": 0,
        }
        self.text_buf = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip_depth += 1
            return
        if self.skip_depth:
            return
        attr = dict(attrs)
        if tag == "header":
            self.counts["header"] += 1
        elif tag == "footer":
            self.counts["footer"] += 1
        elif tag == "main" and attr.get("id") == "main-content":
            self.counts["main"] += 1
        elif attr.get("aria-label") == "Primary":
            self.counts["primary"] += 1
        if attr.get("id") == "__next_error__":
            self.counts["next_error_id"] = self.counts.get("next_error_id", 0) + 1

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip_depth:
            self.skip_depth -= 1

    def handle_data(self, data):
        if self.skip_depth:
            return
        if "Skip to main content" in data:
            self.counts["skip_text"] += data.count("Skip to main content")
        if "We can't find that page" in data or "We can’t find that page" in data:
            self.counts["not_found_copy"] += 1
        if "NextStudio" in data or "sanity" in data.lower() and "studio" in data.lower():
            self.counts["studio"] += 1
        self.text_buf.append(data)


def flight_blob(html: str) -> str:
    parts = re.findall(r"self\.__next_f\.push\((\[.*?\])\)\s*</script>", html, flags=re.S)
    decoded = []
    for part in parts:
        try:
            value = json.loads(part)
        except json.JSONDecodeError:
            decoded.append(part)
            continue
        if isinstance(value, list) and len(value) >= 2 and isinstance(value[1], str):
            decoded.append(value[1])
        else:
            decoded.append(json.dumps(value))
    return "\n".join(decoded)


def split_rows(text: str):
    starts = [(m.start(), m.group(1)) for m in re.finditer(r"(?:^|\n)([0-9a-f]+):", text)]
    spans = {}
    for n, (pos, row_id) in enumerate(starts):
        end = starts[n + 1][0] if n + 1 < len(starts) else len(text)
        spans[row_id] = text[pos:end]
    return spans


def slice_value(text: str, start: int):
    """Return the JS/JSON value beginning at start, using bracket depth."""
    i = start
    while i < len(text) and text[i] in " \n":
        i += 1
    if i >= len(text):
        return ""
    if text.startswith("$undefined", i):
        return "$undefined"
    if text[i] not in "[{":
        # reference or literal until comma
        m = re.match(r"[^,\]]+", text[i:])
        return m.group(0) if m else text[i : i + 40]
    open_ch = text[i]
    close_ch = "]" if open_ch == "[" else "}"
    depth = 0
    in_str = False
    esc = False
    for j in range(i, len(text)):
        ch = text[j]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
            continue
        if ch == open_ch or (open_ch == "[" and ch == "[") or (open_ch == "{" and ch == "{"):
            if ch == "[" or ch == "{":
                depth += 1
            continue
        if ch in "[{":
            depth += 1
            continue
        if ch in "]}":
            depth -= 1
            if depth == 0:
                return text[i : j + 1]
    return text[i : i + 500]


def resolve(spans, value, depth=0):
    if depth > 6:
        return value
    value = value.strip()
    m = re.fullmatch(r"\[\"\$L([0-9a-f]+)\",\[\]\]", value)
    if m and m.group(1) in spans:
        return spans[m.group(1)]
    m = re.fullmatch(r"\"\$L([0-9a-f]+)\"", value)
    if m and m.group(1) in spans:
        return spans[m.group(1)]
    # expand $L refs that are the whole children list roughly by substitution of one level
    def repl(match):
        row_id = match.group(1)
        return spans.get(row_id, match.group(0))

    expanded = re.sub(r"\$L([0-9a-f]+)", repl, value)
    return expanded


def classify(fragment: str) -> str:
    if fragment.strip() in ("", "$undefined", "undefined"):
        return "absent"
    shell = "Skip to main content" in fragment or '"header"' in fragment
    copy = "We can't find that page" in fragment or "max-w-2xl" in fragment
    if shell and copy:
        return "full-shell"
    if shell:
        return "shell-without-copy"
    if copy:
        return "content-only"
    if fragment.startswith('["$L') or "$L" in fragment[:40]:
        return "unresolved-ref"
    return "other"


def analyze_flight(blob: str):
    spans = split_rows(blob)
    found = []
    for row_id, body in spans.items():
        cursor = 0
        while True:
            i = body.find('"notFound":', cursor)
            if i < 0:
                break
            value = slice_value(body, i + len('"notFound":'))
            resolved = resolve(spans, value)
            kind = classify(resolved)
            # Is this the root router? Heuristic: value is a row ref whose body itself contains a header,
            # and the same row also has a later children shell. Record raw value head.
            found.append(
                {
                    "row": row_id,
                    "raw": value[:80],
                    "kind": kind,
                    "skip": resolved.count("Skip to main content"),
                    "header": resolved.count('"header"'),
                    "copy": resolved.count("We can't find that page"),
                }
            )
            cursor = i + len('"notFound":')
    rendered_skip = blob.count("Skip to main content")
    digest = "NEXT_HTTP_ERROR_FALLBACK;404" in blob
    tree = ""
    m = re.search(r'"children":\["\(marketing\)"', blob)
    tree = "marketing-group" if m else tree
    if '"children":["/_not-found"' in blob or '"/_not-found"' in blob:
        tree = (tree + "+_not-found") if tree else "_not-found"
    return {
        "notFoundSlots": found,
        "flightSkipLiterals": rendered_skip,
        "digest404": digest,
        "treeHint": tree,
        "flightBytes": len(blob),
    }


def fetch(path: str, rsc=False):
    req = urllib.request.Request(ORIGIN + path)
    if rsc:
        req.add_header("RSC", "1")
        req.add_header("Accept", "text/x-component")
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            body = res.read()
            return res.status, dict(res.headers), body
    except urllib.error.HTTPError as exc:
        body = exc.read()
        return exc.code, dict(exc.headers), body


def main():
    markers = load_secret_markers()
    secret_values = [m for m in markers if not m.endswith(("TOKEN", "SECRET", "KEY"))]
    report = []
    for path in PATHS:
        status, headers, raw = fetch(path)
        html = raw.decode("utf-8", "replace")
        parser = VisibleCounter()
        parser.feed(html)
        blob = flight_blob(html)
        # document responses embed flight; pure RSC does not
        flight = analyze_flight(blob if blob else html)
        try:
            rsc_status, rsc_headers, rsc_raw = fetch(path, rsc=True)
            rsc_text = rsc_raw.decode("utf-8", "replace")
            rsc_flight = analyze_flight(rsc_text)
        except Exception as exc:  # noqa: BLE001
            rsc_status, rsc_flight, rsc_text = f"error:{exc}", {}, ""
        leaked = [name for name, value in zip(markers[0::2], secret_values) if value and value in html]
        # zip above is wrong if markers alternate key,value. Fix:
        leaked = []
        keys = []
        vals = []
        for idx, item in enumerate(markers):
            if idx % 2 == 0:
                keys.append(item)
            else:
                vals.append(item)
        for key, value in zip(keys, vals):
            if value and value in html:
                leaked.append(key)
            if value and value in (rsc_text if isinstance(rsc_text, str) else ""):
                leaked.append(key + ":rsc")
        canonical = ""
        m = re.search(r'rel="canonical" href="([^"]+)"', html)
        if m:
            canonical = m.group(1)
        next_error = 'id="__next_error__"' in html or "id='__next_error__'" in html
        report.append(
            {
                "path": path,
                "status": status,
                "contentType": headers.get("Content-Type", ""),
                "cache": headers.get("x-nextjs-cache") or headers.get("X-Nextjs-Cache") or headers.get("Cache-Control", "")[:80],
                "nextErrorDocument": next_error,
                "visible": parser.counts,
                "canonical": canonical,
                "secretKeysInBody": leaked,
                "documentFlight": flight,
                "rscStatus": rsc_status,
                "rscFlight": rsc_flight,
            }
        )
    json.dump(report, sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
