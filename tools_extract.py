# -*- coding: utf-8 -*-
"""无损抽取 Kotlin 教材 10 章正文，生成 player-data.js / chapter-index.js。"""
import glob
import json
import os
import re
import shutil
import sys

sys.stdout.reconfigure(encoding="utf-8")

SRC = r"H:/百度云同步盘/课程教学/Android/Kotlin/2026-12-06-15-45-28/2026-12-06-15-45-28"
DST = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DST, "data", "player-data.js")
IMG_DST = os.path.join(DST, "assets", "img")

SEC_PAT = re.compile(r"^[一二三四五六七八]、")
SECTION_NAMES = ["学习目标", "情境导入", "知识储备", "任务实施", "课堂实训", "AI 加油站", "本章小结", "课后习题与拓展任务"]


def clean(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    return re.sub(r"\s+", " ", s).strip()


def find_body_end(body):
    candidates = [body.find('<div class="chapnav">'), body.find('<footer')]
    candidates = [x for x in candidates if x >= 0]
    return min(candidates) if candidates else len(body)


def extract(path, num):
    raw = open(path, encoding="utf-8").read()
    style_m = re.search(r"<style[^>]*>(.*?)</style>", raw, re.S)
    style = style_m.group(1) if style_m else ""
    body_m = re.search(r"<body[^>]*>(.*)</body>", raw, re.S)
    body = body_m.group(1)
    end = find_body_end(body)
    body = body[:end]

    h1 = re.search(r"<h1[^>]*>(.*?)</h1>", body, re.S)
    full_title = clean(h1.group(1)) if h1 else f"第 {num} 章"
    title = re.sub(r"^第\s*\d+\s*章\s*", "", full_title).strip()

    meta_m = re.search(r'<div class="meta">(.*?)</div>', body, re.S)
    meta_spans = [clean(x) for x in re.findall(r"<span>(.*?)</span>", meta_m.group(1), re.S)] if meta_m else []
    hours, tasks = 0, 0
    badge = ""
    for x in meta_spans:
        m = re.search(r"(\d+)\s*学时\s*·\s*(\d+)\s*个任务", x)
        if m:
            hours, tasks = int(m.group(1)), int(m.group(2))
        elif "高职" not in x:
            badge = x

    # 只按八段式 h2 标题切分，兼容“知识储备”没有 section 包裹的正文
    h2s = list(re.finditer(r'<h2[^>]*class="section-title"[^>]*>(.*?)</h2>', body, re.S))
    sec_starts = []
    for m in h2s:
        txt = clean(m.group(1))
        if SEC_PAT.match(txt):
            sec_starts.append((m, txt))
    if len(sec_starts) != 8:
        raise RuntimeError(f"{os.path.basename(path)}: expected 8 sections, got {len(sec_starts)}")

    sections = []
    for i, (m, txt) in enumerate(sec_starts):
        stop = sec_starts[i + 1][0].start() if i + 1 < len(sec_starts) else len(body)
        seg = body[m.start():stop].strip()
        # 最后一节附带知识清单与变更说明，保持原文完整
        seg = re.sub(r'src="Kotlin编程基础-教学网站/assets/chapimg/', 'src="assets/img/', seg)
        sections.append({"id": f"s{i+1}", "title": txt, "html": seg})

    # 章首知识地图：从“知识地图”h2 到“一、学习目标”前
    intro = ""
    map_m = re.search(r'<h2[^>]*class="section-title"[^>]*id="map"[^>]*>', body)
    if map_m:
        intro = body[map_m.start():sec_starts[0][0].start()].strip()
        intro = re.sub(r'src="Kotlin编程基础-教学网站/assets/chapimg/', 'src="assets/img/', intro)

    # 复制本章配图
    src_img_dir = os.path.join(SRC, "Kotlin编程基础-教学网站", "assets", "chapimg", f"ch{num:02d}")
    if os.path.isdir(src_img_dir):
        os.makedirs(os.path.join(IMG_DST, f"ch{num:02d}"), exist_ok=True)
        for f in os.listdir(src_img_dir):
            if f.startswith(".") or not f.lower().endswith((".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif")):
                continue
            shutil.copy2(os.path.join(src_img_dir, f), os.path.join(IMG_DST, f"ch{num:02d}", f))

    return {
        "n": num, "title": title, "full": full_title, "badge": badge,
        "meta": meta_spans, "hours": hours, "tasks": tasks,
        "introHtml": intro, "sections": sections,
    }, style


def main():
    files = []
    for f in glob.glob(os.path.join(SRC, "第*章-*.html")):
        name = os.path.basename(f)
        if "备份" in name or "样章" in name:
            continue
        m = re.match(r"第(\d+)章-", name)
        if m:
            files.append((int(m.group(1)), f))
    files.sort(key=lambda x: x[0])
    if len(files) != 10:
        raise RuntimeError(f"expected 10 chapter files, got {len(files)}")

    data, index, all_css, seen_css = [], [], [], set()
    total_tasks = total_hours = 0
    for n, f in files:
        d, css = extract(f, n)
        data.append(d)
        index.append({"n": n, "title": d["title"], "full": d["full"], "hours": d["hours"], "tasks": d["tasks"]})
        total_tasks += d["tasks"]
        total_hours += d["hours"]
        if css not in seen_css:
            seen_css.add(css)
            all_css.append(f"/* ===== Chapter {n:02d} ===== */\n" + css)
        print(f"Ch{n:02d}: {len(d['sections'])} sections, {sum(len(s['html']) for s in d['sections'])} chars, {d['hours']}h/{d['tasks']}tasks -> {d['title']}")

    js = "(function(){\n  \"use strict\";\n  window.COURSE_CSS = " + json.dumps("\n".join(all_css), ensure_ascii=False) + ";\n  window.COURSE_DATA = " + json.dumps(data, ensure_ascii=False) + ";\n})();\n"
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(js)

    with open(os.path.join(DST, "data", "chapter-index.js"), "w", encoding="utf-8") as fh:
        fh.write("window.CHAPTER_INDEX=" + json.dumps(index, ensure_ascii=False) + ";\n")

    meta = {
        "chapters": len(data),
        "sections": sum(len(d["sections"]) for d in data),
        "hours": total_hours,
        "tasks": total_tasks,
        "images": sum(len(os.listdir(os.path.join(IMG_DST, f"ch{n:02d}"))) for n, _ in files),
        "version": "Kotlin 2.5.0",
        "ide": "Android Studio + Qoder CN",
        "project": "青蓝社团助手",
    }
    with open(os.path.join(DST, "data", "course-meta.js"), "w", encoding="utf-8") as fh:
        fh.write("window.COURSE_META=" + json.dumps(meta, ensure_ascii=False) + ";\n")
    print("WROTE", OUT, os.path.getsize(OUT), "bytes")
    print("META", meta)


if __name__ == "__main__":
    main()
