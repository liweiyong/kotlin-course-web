# -*- coding: utf-8 -*-
"""从 Kotlin 教材播放器数据生成 AI 加油站 L2 知识切片与报错摘录。"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data", "player-data.js")


def load_data():
    t = open(DATA, encoding="utf-8").read()
    m = re.search(r"window\.COURSE_DATA\s*=\s*(\[.*\])\s*;", t, re.S)
    if not m:
        raise RuntimeError("COURSE_DATA not found")
    return json.loads(m.group(1))


def plain(s):
    s = re.sub(r"<script\b.*?</script>", "", s, flags=re.S | re.I)
    s = re.sub(r"<style\b.*?</style>", "", s, flags=re.S | re.I)
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"</(?:p|div|li|tr|h[1-6]|pre|section|article)>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def main():
    chapters = load_data()
    kb, errors = [], []
    for c in chapters:
        for i, s in enumerate(c["sections"], start=1):
            text = plain(s["html"])
            if len(text) > 9000:
                text = text[:9000] + "\n（片段过长，完整内容见教材原文）"
            kb.append({
                "ch": c["n"], "sec": i,
                "title": re.sub(r"^[一二三四五六七八]、", "", s["title"]),
                "chapter": c["title"], "text": text,
            })
            for e in re.findall(r'<div class="err"[^>]*>(.*?)</div>', s["html"], re.S):
                txt = plain(e)
                if txt and len(txt) < 500:
                    errors.append({"ch": c["n"], "sec": i, "text": txt})
    out = "window.AI_KNOWLEDGE=" + json.dumps(kb, ensure_ascii=False, separators=(",", ":")) + ";\n"
    path = os.path.join(ROOT, "data", "ai-knowledge.js")
    open(path, "w", encoding="utf-8").write(out)
    err_path = os.path.join(ROOT, "data", "ai-error-excerpts.json")
    open(err_path, "w", encoding="utf-8").write(json.dumps(errors, ensure_ascii=False, indent=2))
    print("knowledge:", len(kb), "slices,", os.path.getsize(path), "bytes")
    print("error excerpts:", len(errors), "->", err_path)


if __name__ == "__main__":
    main()
