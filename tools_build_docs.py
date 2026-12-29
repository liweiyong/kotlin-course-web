# -*- coding: utf-8 -*-
"""
把原教学网站的「课程学习指南 / 附录 A-J」无损纳入现有课程网：
- 保留正文 HTML 一字不改
- 原 CSS 作用域化到 .doc-body（不污染统一外壳）
- 颜色映射到主站统一色板
- 套统一顶栏 / 页脚 / 深浅主题
并把 10 章源码 zip 复制到 assets/src。
"""
import re, os, shutil, sys, zipfile, glob, json

sys.stdout.reconfigure(encoding='utf-8')

SRC = r"H:/百度云同步盘/课程教学/Android/Kotlin/2026-12-06-15-45-28/2026-12-06-15-45-28"
DST = os.path.dirname(os.path.abspath(__file__))

# 颜色映射：原页面色 -> 主站色板（长 hex 优先）
COLOR_MAP = {
    '#2b6cff': '#2563eb', '#1e4fd8': '#1d4ed8', '#eef3ff': '#eff6ff',
    '#1a2230': '#0f172a', '#5a6675': '#475569', '#8a94a3': '#94a3b8',
    '#e4e7ec': '#e2e8f0', '#f6f8fc': '#f8fafc', '#f5f6f8': '#f8fafc',
    '#fbfcfd': '#f8fafc', '#f2f4f7': '#f1f5f9', '#1f2733': '#0f172a',
    '#eef4ff': '#eff6ff', '#eaf7f0': '#ecfdf5', '#0f9d58': '#059669',
    '#fdf4e7': '#fffbeb', '#f3efff': '#f5f3ff', '#fdeeee': '#fef2f2',
    '#fdf0f0': '#fef2f2', '#e6f6fa': '#ecfeff', '#0d9488': '#0891b2',
    '#e8f7f5': '#ecfeff', '#b91c1c': '#dc2626', '#0b3fa8': '#1d4ed8',
    '#12213a': '#0f172a', '#2b3648': '#1e293b', '#2b3a52': '#334155',
    '#22304a': '#1e293b', '#344054': '#334155', '#3d4a5c': '#475569',
    '#8492a6': '#94a3b8', '#dbe3ee': '#e2e8f0', '#cbdcff': '#bfdbfe',
    '#e2ecff': '#dbeafe', '#0b47c4': '#1d4ed8', '#e9f0ff': '#dbeafe',
    '#f5f8ff': '#eff6ff', '#c9d6ee': '#cbd5e1', '#3b4a63': '#475569',
    '#0b1f3f': '#1e3a8a', '#fdf6f6': '#fef2f2', '#f6d5d5': '#fecaca',
    '#cfeadd': '#a7f3d0', '#f3e0c0': '#fde68a', '#f0b4b4': '#fca5a5',
    '#a35a05': '#b45309', '#f0f3f9': '#f1f5f9', '#6b7684': '#64748b',
}


def clean(s):
    s = re.sub(r'<[^>]+>', '', s or '')
    return re.sub(r'\s+', ' ', s).strip()


def remap_colors(text):
    # 先替换 6 位，再替换 3 位（用占位避免二次替换）
    holder = {}
    def repl6(m):
        c = m.group(0).lower()
        v = COLOR_MAP.get(c, c)
        if v != c:
            k = '__CLRMAP%d__' % len(holder)
            holder[k] = v
            return k
        return c
    text = re.sub(r'#[0-9a-fA-F]{6}\b', repl6, text)
    for k, v in holder.items():
        text = text.replace(k, v)
    return text


def strip_layout_decls(body):
    """body/html 被作用域化到 .doc-body 时，剔除会破坏外层卡片布局的声明。
    原 body{margin:0} 若保留会覆盖 docs.css 的 margin:0 auto，导致纸张贴左。"""
    parts = [d.strip() for d in body.split(';') if d.strip()]
    keep = []
    for d in parts:
        prop = d.split(':', 1)[0].strip().lower()
        if prop in ('margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
                    'margin-inline', 'margin-block', 'padding', 'padding-top', 'padding-right',
                    'padding-bottom', 'padding-left', 'padding-inline', 'padding-block',
                    'width', 'height', 'max-width', 'min-width', 'position', 'float'):
            continue
        keep.append(d)
    return ';'.join(keep)


def scope_rules(css, prefix='.doc-body'):
    """把顶层选择器加作用域前缀；@media/@supports 递归；@keyframes 原样保留。"""
    out, i, n = [], 0, len(css)
    while i < n:
        if css.startswith('/*', i):
            j = css.find('*/', i + 2)
            j = n - 2 if j < 0 else j
            out.append(css[i:j + 2])
            i = j + 2
            continue
        b = css.find('{', i)
        if b < 0:
            out.append(css[i:])
            break
        head = css[i:b].strip()
        depth, j = 1, b + 1
        while j < n and depth > 0:
            if css[j] == '{':
                depth += 1
            elif css[j] == '}':
                depth -= 1
            j += 1
        body = css[b + 1:j - 1]
        if head.startswith('@'):
            if head.startswith('@media') or head.startswith('@supports'):
                out.append(head + '{' + scope_rules(body, prefix) + '}')
            else:
                out.append(head + '{' + body + '}')
        else:
            for s in [x.strip() for x in head.split(',')]:
                if not s or s == ':root':
                    continue
                if s in ('body', 'html'):
                    s2 = prefix
                    decl = strip_layout_decls(body)
                elif s.startswith('body ') or s.startswith('html '):
                    s2 = prefix + s[4:]
                    decl = body
                else:
                    s2 = prefix + ' ' + s
                    decl = body
                if decl.strip():
                    out.append(s2 + '{' + decl + '}')
        i = j
    return '\n'.join(out)


def extract_vars(css):
    """抽出 :root 变量块，改为 .doc-body 变量块（含颜色映射）。"""
    blocks = []
    def repl(m):
        blocks.append(m.group(1))
        return ''
    css2 = re.sub(r':root\s*\{([^}]*)\}', repl, css)
    vars_css = ''
    if blocks:
        merged = '\n'.join(blocks)
        merged = remap_colors(merged)
        vars_css = '.doc-body{' + merged + '}\n'
    return css2, vars_css


TOP = '''<header class="doc-top">
  <a class="doc-back" href="index.html"><svg viewBox="0 0 24 24"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>返回课程首页</a>
  <div class="doc-top-title">__TITLE__</div>
  <nav class="doc-quick" aria-label="配套资源导航">
    <a href="guide.html">学习指南</a><a href="appendix.html">附录速查</a><a href="source.html">配套源码</a>
  </nav>
  <button class="doc-theme" id="themeToggleDoc" type="button" aria-label="切换深浅主题" title="切换主题">
    <svg class="ic-sun"><use href="#dc-sun"/></svg><svg class="ic-moon"><use href="#dc-moon"/></svg>
  </button>
</header>'''

FOOT = '''<footer class="doc-foot">
  <div class="doc-foot-in"><span>© 2026 Kotlin 编程基础课程教学网 · <b>李维勇</b>（liwy@njcit.cn） 版权所有</span><span>Copyright © 2026 Li Weiyong (liwy@njcit.cn). All rights reserved.</span></div>
</footer>'''

SCRIPT = '''<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">
  <symbol id="dc-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></symbol>
  <symbol id="dc-moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></symbol>
</svg>
<script>
(function () {
  function apply() {
    var u = /[?&]theme=(dark|light)/.exec(location.search);
    var t = u ? u[1] : null;
    if (!t) { try { t = localStorage.getItem('kt-theme'); } catch (e) {} }
    document.documentElement.dataset.theme = (t === 'dark' || t === 'light') ? t : 'light';
  }
  apply();
  var btn = document.getElementById('themeToggleDoc');
  if (btn) btn.addEventListener('click', function () {
    var d = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = d ? 'light' : 'dark';
    try { localStorage.setItem('kt-theme', d ? 'light' : 'dark'); } catch (e) {}
  });
})();
</script>'''


def build(name, src_file, out_file, title, drop_nav=False):
    s = open(os.path.join(SRC, src_file), encoding='utf-8', errors='ignore').read()
    m = re.search(r'<style[^>]*>(.*?)</style>', s, re.S)
    css = m.group(1) if m else ''
    body = re.search(r'<body[^>]*>(.*)</body>', s, re.S).group(1)

    css, vars_css = extract_vars(css)
    css = remap_colors(css)
    scoped = scope_rules(css, '.doc-body')

    if drop_nav:
        body = re.sub(r'<nav\b.*?</nav>', '', body, count=1, flags=re.S)

    # 正文内联样式中的旧色也统一（只替换颜色字面量，不动任何文字内容）
    body = remap_colors(body)

    top = TOP.replace('__TITLE__', title)
    html = '''<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>%s</title>
<link rel="stylesheet" href="css/docs.css" />
<style>
%s
%s
</style>
</head>
<body>
%s
<main class="doc-body" data-doc="%s">
%s
</main>
%s
%s
</body>
</html>
''' % (title, vars_css, scoped, top, name, body, FOOT, SCRIPT)
    open(os.path.join(DST, out_file), 'w', encoding='utf-8').write(html)
    print('built %s: html %d bytes, css %d bytes' % (out_file, len(html), len(scoped)))


def chapter_sources():
    files = []
    for f in glob.glob(os.path.join(SRC, '第*章-*.html')):
        name = os.path.basename(f)
        if '备份' in name or '样章' in name:
            continue
        m = re.match(r'第(\d+)章-', name)
        if m:
            files.append((int(m.group(1)), f))
    return sorted(files)


def build_appendix():
    cards, errors, snippets = [], [], []
    for n, f in chapter_sources():
        raw = open(f, encoding='utf-8').read()
        title = clean(re.search(r'<h1[^>]*>(.*?)</h1>', raw, re.S).group(1))
        points = [clean(x) for x in re.findall(r'<article class="kp"[^>]*>\s*<h3[^>]*>(.*?)</h3>', raw, re.S)]
        cards.append('<section class="appendix-ch"><h3>第 %d 章 · %s</h3><ul>%s</ul></section>' %
                     (n, title, ''.join('<li>%s</li>' % p for p in points)))
        for e in re.findall(r'<div class="err"[^>]*>(.*?)</div>', raw, re.S):
            txt = clean(e)
            if txt and len(txt) < 400:
                errors.append('<tr><td>第 %d 章</td><td>%s</td></tr>' % (n, txt))
        cap = re.search(r'<div class="codecap">(.*?)</div>\s*(?:<p class="env">.*?</p>)?\s*<pre[^>]*>(.*?)</pre>', raw, re.S)
        if cap:
            snippets.append('<details><summary>第 %d 章 · %s</summary><pre><code>%s</code></pre></details>' %
                            (n, clean(cap.group(1)), cap.group(2)))
    terms = [
        ('val / var', 'val 初始化后不能重新赋值；var 可重新赋值。默认优先 val。'),
        ('字符串模板', '用 $name 或 ${expression} 把变量或表达式嵌入字符串。'),
        ('可空类型', '在类型后加 ? 表示允许 null；用 ?.、?:、!! 或 if 收窄处理。'),
        ('Lambda', '可作为值传递的函数表达式，常与集合 filter / map / forEach 配合。'),
        ('数据类', '用 data class 自动获得 equals、hashCode、toString、copy 与解构能力。'),
        ('伴生对象', 'companion object 中的成员属于类而非实例，可通过类名访问。'),
        ('扩展函数', '在不修改原类源码的前提下为类型增加函数，使用时需 import。'),
        ('Sequence', '惰性序列，适合多步链式处理；终结操作触发求值。'),
        ('协程', '可挂起的并发执行方式；挂起不等于阻塞线程。'),
    ]
    body = '''<div class="appendix-hero"><span class="eyebrow">QUICK REFERENCE</span><h1>附录速查</h1><p>知识点索引、高频报错与示例代码均直接摘自教材正文，便于复习时快速定位。</p></div>
<section class="appendix-sec"><h2>版本与工具基线</h2><div class="kv-grid">
<div><b>Kotlin</b><span>2.5.0</span></div><div><b>编译器</b><span>K2</span></div><div><b>JDK</b><span>17</span></div><div><b>AGP</b><span>9.5.3（仅环境基线）</span></div><div><b>Gradle</b><span>9.6.0</span></div><div><b>compileSdk / minSdk</b><span>36 / 24</span></div></div></section>
<section class="appendix-sec"><h2>知识点索引</h2><div class="appendix-grid">%s</div></section>
<section class="appendix-sec"><h2>高频报错摘录</h2><div class="table-wrap"><table class="data-table"><thead><tr><th>章节</th><th>教材原文</th></tr></thead><tbody>%s</tbody></table></div></section>
<section class="appendix-sec"><h2>代表代码</h2>%s</section>
<section class="appendix-sec"><h2>术语速查</h2><div class="kv-grid">%s</div></section>''' % (
        ''.join(cards), ''.join(errors[:40]), ''.join(snippets[:12]),
        ''.join('<div><b>%s</b><span>%s</span></div>' % t for t in terms))
    extra_css = '''.appendix-hero{padding:30px 0 10px}.appendix-hero h1{font-size:38px;margin:10px 0}.appendix-sec{margin:34px 0}.appendix-sec h2{font-size:23px;margin-bottom:16px}.appendix-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.appendix-ch{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:18px}.appendix-ch h3{font-size:16px;margin:0 0 10px}.appendix-ch ul{margin:0;padding-left:20px;font-size:13.5px;color:var(--text-2)}.kv-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.kv-grid div{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px}.kv-grid b{display:block;font-size:14px}.kv-grid span{font-size:12.5px;color:var(--text-2)}details{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px;margin:10px 0}summary{cursor:pointer;font-weight:650}@media(max-width:720px){.appendix-grid,.kv-grid{grid-template-columns:1fr}}'''
    shell = '''<!DOCTYPE html><html lang="zh-CN" data-theme="light"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>附录速查 · Kotlin 编程基础</title><link rel="stylesheet" href="css/docs.css"><style>%s</style></head><body>%s<main class="doc-body" data-doc="appendix">%s</main>%s%s</body></html>''' % (extra_css, TOP.replace('__TITLE__', '附录速查 · Kotlin 编程基础'), body, FOOT, SCRIPT)
    open(os.path.join(DST, 'appendix.html'), 'w', encoding='utf-8').write(shell)
    print('built appendix.html')


def build_source():
    src_root = os.path.join(SRC, 'Kotlin编程基础-项目代码')
    dst_dir = os.path.join(DST, 'assets', 'src')
    os.makedirs(dst_dir, exist_ok=True)
    index_js = open(os.path.join(DST, 'data', 'chapter-index.js'), encoding='utf-8').read()
    idx = json.loads(re.search(r'=\s*(\[.*\])\s*;', index_js, re.S).group(1))
    items = []
    for n in range(1, 11):
        matches = [d for d in os.listdir(src_root) if d.startswith('第%02d章' % n)]
        if not matches:
            raise RuntimeError('missing source project ch%02d' % n)
        proj = os.path.join(src_root, matches[0])
        zip_path = os.path.join(dst_dir, 'ch%02d.zip' % n)
        with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
            for root, dirs, files in os.walk(proj):
                dirs[:] = [d for d in dirs if d not in ('.gradle', 'build', '.idea', '.git')]
                for fn in files:
                    if fn.startswith('.') or fn.endswith(('.bin', '.lock')):
                        continue
                    p = os.path.join(root, fn)
                    z.write(p, os.path.relpath(p, src_root))
        meta = idx[n - 1]
        items.append('<a class="source-card" href="assets/src/ch%02d.zip" download><span class="source-no">%02d</span><div><h3>%s</h3><p>%d 学时 · %d 个任务 · Gradle 工程 + JUnit 测试</p></div><svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/></svg></a>' % (n, n, meta['title'], meta['hours'], meta['tasks']))
    all_zip = os.path.join(dst_dir, 'Kotlin-programming-all-code.zip')
    with zipfile.ZipFile(all_zip, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in range(1, 11):
            z.write(os.path.join(dst_dir, 'ch%02d.zip' % n), 'ch%02d.zip' % n)
    body = '''<div class="source-hero"><span class="eyebrow">SOURCE CODE</span><h1>10 章配套源码</h1><p>每章一个完整 Gradle 工程，含 Kotlin 主代码与 JUnit 测试；已排除 .gradle、build 等本地构建产物。</p><a class="btn btn-primary" href="assets/src/Kotlin-programming-all-code.zip" download>下载全书总包</a></div><div class="source-list">%s</div><section class="source-help"><h2>使用方式</h2><ol><li>下载并解压章节 ZIP。</li><li>用 Android Studio 选择对应章节目录打开工程。</li><li>等待 Gradle Sync 完成，确认 JDK 17 与 Kotlin 2.5.0。</li><li>主代码位于 <code>src/main/kotlin</code>，测试位于 <code>src/test/kotlin</code>。</li></ol></section>''' % ''.join(items)
    css = '''.source-hero{padding:30px 0}.source-hero h1{font-size:38px;margin:10px 0}.source-list{display:grid;gap:12px;margin:24px 0}.source-card{display:flex;align-items:center;gap:18px;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:18px;transition:transform .2s,border-color .2s}.source-card:hover{transform:translateY(-3px);border-color:var(--primary)}.source-no{font-size:26px;font-weight:800;color:var(--primary);min-width:44px}.source-card h3{font-size:17px;margin:0 0 4px}.source-card p{font-size:13px;margin:0}.source-card svg{margin-left:auto;color:var(--primary)}.source-help{background:var(--bg-soft);border:1px solid var(--border);border-radius:12px;padding:24px;margin-top:30px}.source-help h2{margin-top:0;font-size:21px}.source-help li{margin:8px 0;color:var(--text-2)}@media(max-width:640px){.source-card{align-items:flex-start}.source-no{min-width:34px;font-size:22px}}'''
    shell = '''<!DOCTYPE html><html lang="zh-CN" data-theme="light"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>配套源码 · Kotlin 编程基础</title><link rel="stylesheet" href="css/docs.css"><style>%s</style></head><body>%s<main class="doc-body" data-doc="source">%s</main>%s%s</body></html>''' % (css, TOP.replace('__TITLE__', '配套源码 · Kotlin 编程基础'), body, FOOT, SCRIPT)
    open(os.path.join(DST, 'source.html'), 'w', encoding='utf-8').write(shell)
    print('built source.html and 11 zip packages')


if __name__ == '__main__':
    build('guide', 'Kotlin编程基础-教材写作提纲.html', 'guide.html',
          '课程学习指南 · Kotlin 编程基础', drop_nav=True)
    build_appendix()
    build_source()
