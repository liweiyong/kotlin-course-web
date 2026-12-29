/* ============================================================
   AI 加油站 · 课程助学智能体（三层优化落地版）
   ------------------------------------------------------------
   本地模式：教材切片(L2) + 规则层(报错库/版本库/追问/拒答) → 五段结构化回答
   DeepSeek 模式：注入系统提示词 + 教材上下文 + 当前单元，开放问答
   交互：开场引导 / 上下文感知 / 简明-详细 / 代码复制+权限提示 /
         追问气泡 / 反馈闭环 / 兜底降级+转人工 / 无障碍 / 边界声明
   ============================================================ */
(function () {
  'use strict';

  var KB = window.AI_KNOWLEDGE || [];       // L2 教材 80 节
  var OKB = window.AI_OFFICIAL_KB || [];     // L1 官方文档切片
  var RULES = window.AI_AGENT_RULES || {};
  var ERRORS = RULES.ERRORS || [];
  var VDIFFS = RULES.VERSION_DIFFS || [];
  var FOLLOWUPS = RULES.FOLLOWUPS || {};
  var REFUSAL = RULES.REFUSAL || {};
  var ULINK = RULES.UNIT_LINKS || {};
  var SNIPPETS = RULES.CODE_SNIPPETS || {};
  var SYS = RULES.SYSTEM_PROMPT || '';

  var logEl = document.getElementById('chatLog');
  var inputEl = document.getElementById('chatInput');
  var formEl = document.getElementById('chatForm');
  var sendBtn = document.getElementById('sendBtn');
  var countEl = document.getElementById('charCount');
  var scopeEl = document.getElementById('chapterScope');
  var nameEl = document.getElementById('agentName');
  var statusEl = document.getElementById('agentStatus');
  var modalEl = document.getElementById('settingsModal');
  var ctxChip = document.getElementById('ctxChip');

  var STORE_CHAT = 'kt-ai-chat-v2';
  var STORE_SET = 'kt-ai-settings-v1';
  var STORE_CTX = 'kt-current-unit';
  var STORE_FB = 'kt-ai-feedback-v1';
  var STORE_UNRESOLVED = 'kt-ai-unresolved-v1';
  var STORE_ONBOARD = 'kt-ai-onboarded-v1';
  var STORE_DEPTH = 'kt-ai-depth-v1';

  var state = {
    mode: 'local',
    history: [],
    scope: 'all',
    depth: get(STORE_DEPTH, 'brief'),
    context: null,
    lastAnswer: null
  };

  /* ---------- Kotlin 课程术语 ---------- */
  var TERMS = {
    'val': { d: '只读变量，初始化后不能重新赋值；但它指向的对象内部状态仍可能改变。', b: '它不承诺对象不可变。' },
    'var': { d: '可变变量，初始化后可以重新赋值。', b: '它只说明引用可改。' },
    '类型推断': { d: '编译器根据初始化值或表达式推断类型，例如 val count = 0 推断为 Int。', b: '它不免除你理解实际类型。' },
    'String?': { d: '可空字符串类型，可以保存 null；非空 String 不能直接接收 null。', b: '可空类型不能直接调用成员。' },
    '?.': { d: '安全调用，接收者为 null 时返回 null，不执行调用。', b: '它不会提供默认业务结果。' },
    '?:': { d: 'Elvis 运算符，左侧为 null 时使用右侧的替代值或控制流。', b: '它只处理 null，不处理空字符串。' },
    '!!': { d: '非空断言；值为 null 时会抛出 NullPointerException。', b: '它不是空安全修复，只是断言。' },
    '智能转换': { d: '编译器在 if 判空、is 类型检查等条件满足时，将变量收窄为更具体类型。', b: '它依赖编译器能证明条件成立。' },
    'data class': { d: '用于主要保存数据的类，自动生成 equals、hashCode、toString、copy 与解构等能力。', b: '主构造器至少需要一个 val/var 属性参数。' },
    'copy': { d: '数据类复制函数，用指定属性创建新对象，原对象不变。', b: '它不做深拷贝。' },
    'object': { d: '对象声明，表示只有一个实例，可直接通过名字访问成员，不能像普通类那样调用构造器。', b: '它不提供公开构造器。' },
    'companion object': { d: '伴生对象，成员可通过类名访问，常用于工厂方法或共享常量。', b: '它不是类实例。' },
    'open': { d: '允许类或成员被继承、重写；Kotlin 默认是 final。', b: '只给类加 open 不会让方法自动可重写。' },
    'override': { d: '子类或实现类重写父类/接口成员的显式标记。', b: '父成员本身必须可重写。' },
    'abstract': { d: '抽象类或成员不能直接使用/实现，必须由子类给出实现。', b: '抽象类不能直接实例化。' },
    '扩展函数': { d: '在不修改原类的情况下为类型增加函数，接收者作为 this 使用。', b: '它不是成员函数，不能访问 private 成员。' },
    '泛型': { d: '把类型参数化，例如 Box<T> 与 fun <T> first(items: List<T>): T。', b: '泛型不是 any。' },
    'out': { d: '协变，类型参数只作为输出；Producer<Derived> 可当作 Producer<Base>。', b: '不能把 out T 再作为消费位置。' },
    'in': { d: '逆变，类型参数只作为输入消费。', b: '不能把 in T 再作为输出位置。' },
    'reified': { d: '内联函数的类型参数在调用点保留实际类型，可支持 T::class 与 is T。', b: '它只能用于 inline 函数。' },
    'suspend': { d: '声明函数可挂起，允许调用其他挂起函数。', b: '它本身不代表并发，也不自动切线程。' },
    '协程': { d: '可挂起的计算单元，配合作用域与结构化并发管理生命周期。', b: '它不是轻量线程的简单别名。' },
    'CoroutineScope': { d: '协程作用域，管理一组协程的生命周期与上下文。', b: '它不负责具体线程调度。' },
    'launch': { d: '在作用域中启动协程并返回 Job，适合不直接返回结果的任务。', b: '它不阻塞调用方。' },
    'delay': { d: '非阻塞地挂起当前协程一段时间。', b: '它不是 Thread.sleep。' },
    'viewModelScope': { d: 'ViewModel 的官方协程作用域，ViewModel 销毁时自动取消。', b: '它不脱离 ViewModel 生命周期。' },
    'lifecycleScope': { d: 'LifecycleOwner 的协程作用域，随生命周期销毁而取消。', b: '它不适合需要跨页面长期存活的数据。' },
    'Dispatchers.IO': { d: '用于阻塞式 I/O 操作的调度器。', b: '它不是所有任务都需要的默认线程。' },
    'withContext': { d: '在指定上下文中执行挂起代码块，完成后恢复原上下文。', b: '它不创建新协程。' },
    'runBlocking': { d: '阻塞当前线程直到协程完成的桥接工具。', b: '不应作为 Android 常规并发入口。' },
    'K2': { d: 'Kotlin 新版编译器，教材以 Kotlin 2.5.0 的 K2 为基线。', b: '编译器版本不等于语言版本的全部行为。' },
    'JDK': { d: 'Kotlin/JVM 与 Android 构建使用的 Java 开发工具链，教材要求 JDK 17。', b: '它不等于 compileSdk。' },
    'Gradle': { d: 'Android 工程构建工具，教材配套 Gradle 9.6.0。', b: '它与 AGP 有配套关系。' },
    'compileSdk': { d: '编译时使用的 Android SDK 版本，教材为 36。', b: '它不决定最低运行版本。' },
    'minSdk': { d: '应用可运行的最低 Android API 级别，教材为 24。', b: '它不等于 compileSdk。' },
    'Qoder CN': { d: '课程配套的智能开发工具，可辅助生成代码与排查问题。', b: '它不替代编译器和官方文档验证。' }
  };

  /* ---------- 工具 ---------- */
  function get(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } }
  function set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function firstSentence(s) { var m = String(s).split(/[。！？\n]/); return (m[0] || '').trim(); }

  function tokenize(q) {
    var stop = ['的', '了', '和', '是', '在', '我', '你', '吗', '呢', '什', '么', '怎', '为', '如', '何', '请', '这', '那', '一', '下', '帮', '可', '以', '问', '题', '代', '码', '段'];
    var toks = [];
    (String(q).toLowerCase().match(/[a-z][a-z0-9@._#-]*/g) || []).forEach(function (w) { if (w.length > 1) toks.push(w); });
    var cn = String(q).replace(/[^\u4e00-\u9fa5]/g, '').replace(/[^\u4e00-\u9fa5]/g, '');
    for (var i = 0; i < cn.length - 1; i++) {
      var bg = cn.substr(i, 2);
      if (stop.indexOf(bg) === -1) toks.push(bg);
    }
    return toks.filter(function (t, i) { return toks.indexOf(t) === i; });
  }

  function pool() {
    return state.scope && state.scope !== 'all'
      ? KB.filter(function (x) { return 'ch' + x.ch === state.scope; })
      : KB;
  }
  function officialPool() {
    return state.scope && state.scope !== 'all'
      ? OKB.filter(function (x) { return 'ch' + x.ch === state.scope; })
      : OKB;
  }

  /* ---------- 多路召回：L1 官方库 + L2 教材库，L1 优先 ---------- */
  // 命中项带 level 字段：L1 官方权威 / L2 课程默认口径
  function retrieve(q, limit) {
    var toks = tokenize(q);
    if (!toks.length) return [];
    limit = limit || 3;
    var cur = state.context && state.context.ch;
    var all = pool().concat(officialPool());
    var ql = String(q).toLowerCase();
    // 问题里的英文专名（长度≥3，如 kotlin / gradle / jdk / coroutines），用于 L1 整名精确匹配
    var proper = String(q).toLowerCase().match(/[a-z][a-z0-9 ]{2,18}/g) || [];
    return all.map(function (item) {
      var title = item.chapter + item.title + (item.doc_title || '');
      var tl = title.toLowerCase();
      var score = 0;
      toks.forEach(function (t) {
        if (title.indexOf(t) >= 0) score += 6;
        var c = item.text.split(t).length - 1;
        if (c > 0) score += Math.min(c, 4);
      });
      var isL1 = item.level === 'L1';
      // L1 标题整名精确匹配：英文专名或关键短语原样命中标题时强加权，确保官方指南被召回
      if (isL1) {
        proper.forEach(function (ph) {
          var p = ph.trim();
          if (p.length >= 3 && tl.indexOf(p) >= 0) score += 30;
        });
        if (/版本|K2|基线/.test(q) && /版本说明/.test(title)) score += 25;
        score = score * 1.15;          // 来源优先级：L1 官方 > L2 教材
      }
      if (cur && item.ch === cur) score = score * 1.5; // 当前单元加权
      return { item: item, score: score, level: isL1 ? 'L1' : 'L2' };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, limit);
  }

  function firstOfficial(hits) {
    if (!hits) return null;
    for (var i = 0; i < hits.length; i++) if (hits[i].level === 'L1') return hits[i];
    return null;
  }
  function officialName(hit) {
    var it = hit && hit.item;
    if (!it) return '';
    return (it.doc_title || '官方文档') + (it.doc_section ? ' · ' + it.doc_section : '');
  }
  // 依据来源列表：把命中的 L1/L2 都列出，L1 在前
  function sourcesFromHits(hits, n) {
    n = n || 3;
    var out = [], seen = {};
    (hits || []).slice(0, n).forEach(function (h) {
      var nm = h.level === 'L1' ? officialName(h) : unitText(h.item.ch);
      var key = h.level + '|' + nm;
      if (!seen[key]) { seen[key] = 1; out.push(src(h.level, nm)); }
    });
    return out;
  }

  function excerpt(text, toks) {
    var pos = -1;
    for (var i = 0; i < toks.length; i++) {
      var p = text.indexOf(toks[i]);
      if (p >= 0) { pos = p; break; }
    }
    if (pos < 0) pos = 0;
    var start = Math.max(0, pos - 80);
    var end = Math.min(text.length, start + 420);
    return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\s*\n\s*/g, ' ') + (end < text.length ? '…' : '');
  }

  /* ---------- 意图识别 ---------- */
  function classify(q) {
    if (/^(你好|您好|hi|hello|嗨)/i.test(q)) return 'greet';
    if (/练习|习题|出题|测一测/.test(q)) return 'practice';
    // 无法确定优先：明确说教材没有 / 官方也查不到
    if (/教材.*没有|查不到|找不到.*文档|完全没有|官方.*没有|怎么办.*没有/.test(q)) return 'unknown';
    // 报错优先级最高：显式报错词 / 英文错误文案 / 具体现象
    if (/报错|错误|异常|失败|跑不起来|没反应|不生效|不刷新|编译不过|crash|error|undefined|readonly|not found|allowed|assignable|missing|expected/i.test(q)) return 'error';
    if (/版本|兼容|Kotlin 2\.5|K2|JDK|Gradle|AGP|compileSdk|minSdk|协程依赖/.test(q)) return 'version';
    if (/并发|多线程|性能调优|架构|高级|毕设|竞赛|AI 能力集成|选学/.test(q)) return 'scope';
    if (/写(个|一段|一|一版)|代码|示例|怎么写|帮我写|实现|存一个|存个|保存|发(个|一个).*请求|怎么用|如何处理|安全处理/.test(q)) return 'code';
    // 概念：术语本身或概念问法
    if (/是什么|什么区别|有何区别|区别|概念|什么意思|管什么|为什么|分别管|还要加|和.*区别|与.*区别|[?？]$/.test(q)) {
      if (Object.keys(TERMS).some(function (t) { return q.indexOf(t) >= 0; })) return 'concept';
    }
    if (/是什么|什么区别|区别|概念|什么意思|管什么|为什么/.test(q)) return 'concept';
    return 'general';
  }

  function unitText(ch) {
    var u = ULINK[ch];
    return u ? '第 ' + ch + ' 章 · ' + u.title : ('第 ' + ch + ' 章');
  }

  function chunk(picks, n) { return picks.slice(0, n || 3); }

  /* ---------- 回答构造：统一五段结构 ---------- */
  function answer(o) {
    // o: {conclusion, steps, code, principle, sources, followups, fallback, askVersion, plain}
    return {
      role: 'assistant',
      conclusion: o.conclusion || '',
      steps: o.steps || [],
      code: o.code || null,
      principle: o.principle || '',
      sources: o.sources || [],       // [{level:'L2', name:'教材第10章'}]
      followups: o.followups || [],
      fallback: !!o.fallback,
      askVersion: !!o.askVersion,
      plain: o.plain || ''
    };
  }
  function src(level, name) { return { level: level, name: name }; }

  /* ---------- 各类分支回答 ---------- */
  function answerError(q, hits, toks) {
    var matched = ERRORS.filter(function (e) { return e.pat.test(q); });
    var askV = !/Kotlin|2\.5|JDK|Gradle|Android Studio|版本|模拟器|真机|设备/i.test(q);
    var causes, fix, source, ch;
    if (matched.length) {
      var e = matched[0];
      causes = [e.cause]; if (e.variant) causes.push(e.variant);
      fix = e.fix; source = e.src; ch = e.ch;
    } else if (hits.length) {
      causes = ['先按报错行列核对语法与标识符', '再核对实际类型、可空性与导入'];
      fix = '贴出完整报错和对应代码，做最小复现后逐项验证';
      source = 'L2 · ' + unitText(hits[0].item.ch); ch = hits[0].item.ch;
    } else {
      var kw = toks.filter(function (t) { return /[a-zA-Z@]/.test(t); })[0] || '报错首句';
      return answer({ conclusion: '无法确认这条报错，教材与官方片段没有足够依据。',
        steps: ['在 Kotlin 官方文档或 Android Studio 检索「' + kw + '」', '提供完整报错、相关代码、Kotlin/JDK/Gradle 版本', '按最小复现逐项排查，不要凭报错片段猜 API'],
        sources: [src('L2', '教材真实报错库'), src('L1', 'Kotlin 官方文档')], followups: chunk(FOLLOWUPS.error), askVersion: true, fallback: true });
    }
    var m0 = matched[0] || null, steps = ['现象：' + (m0 ? m0.text : '记录完整报错与出现位置')];
    if (askV) steps.push('先确认：Kotlin 版本、JDK 17、Gradle JDK 与运行环境？');
    causes.forEach(function (c, i) { steps.push('原因 ' + (i + 1) + '：' + c + ' → ' + (i === 0 ? fix : '对照最近改动逐项检查')); });
    var code = null;
    if (/NullPointerException|空指针|!!.*崩溃/.test(q) && SNIPPETS['空安全示例']) {
      var sn = SNIPPETS['空安全示例']; code = { file: sn.file, api: sn.api, code: sn.code, config: sn.config, src: sn.src };
    }
    var srcs = [], parts = source.split(' · '); srcs.push(src(parts[0] || 'L2', parts[1] || source));
    if (hits.length) srcs.push(src(hits[0].level, hits[0].level === 'L1' ? officialName(hits[0]) : unitText(hits[0].item.ch) + ' · ' + hits[0].item.title));
    var off = firstOfficial(hits), principle = off ? '官方「' + officialName(off) + '」：' + excerpt(off.item.text, toks) : '';
    if (off) srcs.push(src('L1', officialName(off)));
    return answer({ conclusion: firstSentence(m0 ? m0.cause : causes[0]).slice(0, 40), steps: steps.slice(0, 3), code: code,
      principle: principle, sources: srcs, followups: chunk(FOLLOWUPS.error), askVersion: askV });
  }

  function answerVersion(q, hits, toks) {
    var list = VDIFFS.filter(function (d) { return q.indexOf(d.topic) >= 0 || d.topic.indexOf(q.trim()) >= 0; });
    if (!list.length) list = VDIFFS.filter(function (d) { return /版本|兼容|Kotlin|JDK|Gradle|SDK|协程|K2/.test(q); });
    if (!list.length) list = [VDIFFS[0]];
    var steps = ['先核对当前工程实际版本与教材基线', list[0].fix, '版本未对齐前，不随意升级或复制其他版本配置'];
    var srcs = list.map(function (d) { var p = d.src.split(' · '); return src(p[0] || 'L2', p[1] || d.src); });
    var off = firstOfficial(hits), principle = list.map(function (d) { return d.text; }).join('；');
    if (off) { srcs.push(src('L1', officialName(off))); principle += '；官方「' + officialName(off) + '」：' + excerpt(off.item.text, toks); }
    return answer({ conclusion: '先对齐教材版本基线，再判断兼容问题。', steps: steps, principle: principle, sources: srcs, followups: chunk(FOLLOWUPS.version) });
  }

  function answerCode(q, hits, toks) {
    var sn = null;
    if (/空安全|判空|可空|Elvis|!!/.test(q)) sn = SNIPPETS['空安全示例'];
    else if (/协程|suspend|delay|launch/.test(q)) sn = SNIPPETS['协程示例'];
    else if (/泛型|sealed|ApiResult|out/.test(q)) sn = SNIPPETS['泛型结果'];
    var code = null, off = firstOfficial(hits);
    if (off && off.item.code) code = { file: 'app/src/main/java/.../（按官方示例调整包名）', api: off.item.version || 'Kotlin 2.5.0', code: off.item.code,
      config: /协程|coroutine/i.test(q) ? 'kotlinx-coroutines-core（JVM）或 kotlinx-coroutines-android（Android）' : '', src: 'L1 · ' + officialName(off) };
    else if (sn) code = { file: sn.file, api: sn.api, code: sn.code, config: sn.config, src: sn.src };
    if (!code && hits.length) {
      var t = hits[0].item.text;
      var cm = t.match(/```[\s\S]{0,3000}?```/) || t.match(/(fun |class |val |var |interface |sealed class )[\s\S]{0,240}/);
      if (cm) code = { file: '参照教材配套工程 ch' + hits[0].item.ch, api: 'Kotlin 2.5.0', code: cm[0].replace(/```[a-z]*|```/g, '').trim(), config: '', src: 'L2 · ' + unitText(hits[0].item.ch) };
    }
    var srcs = [];
    if (off) srcs.push(src('L1', officialName(off))); else if (code) srcs.push(src(code.src.split(' · ')[0] || 'L2', code.src));
    else if (hits.length) srcs = sourcesFromHits(hits, 2);
    var principle = off ? '官方「' + officialName(off) + '」：' + excerpt(off.item.text, toks) : (hits.length && !code ? '教材相关片段：' + excerpt(hits[0].item.text, toks) : '');
    return answer({ conclusion: code ? '按教材与官方口径给出示例。' : '未找到可直接运行的代码示例。',
      steps: code ? ['复制代码到【' + code.file + '】', '核对版本与依赖：' + code.api + (code.config ? '；' + code.config : ''), '在 Android Studio 中编译运行，并验证边界输入'] : ['把需求说具体：输入、输出与所在文件', '提供 Kotlin 版本与当前代码', '或切到 DeepSeek 模式开放问答'],
      code: code, principle: principle, sources: srcs, followups: chunk(code ? FOLLOWUPS.code : FOLLOWUPS.general), fallback: !code });
  }

  function answerConcept(q, hits, toks) {
    var found = Object.keys(TERMS).sort(function (a, b) { return b.length - a.length; }).filter(function (t) { return q.indexOf(t) >= 0; });
    var lines = found.map(function (t) { return t + '：' + TERMS[t].d + (TERMS[t].b && TERMS[t].b !== '—' ? ' 它不管：' + TERMS[t].b : ''); });
    var off = firstOfficial(hits), srcs = [], principle = '';
    if (off) { principle = '官方「' + officialName(off) + '」：' + excerpt(off.item.text, toks); srcs.push(src('L1', officialName(off))); }
    else if (hits.length) principle = '教材原文参考：' + excerpt(hits[0].item.text, toks);
    found.forEach(function (t) {
      if (/val|var|推断/.test(t)) srcs.push(src('L2', unitText(2)));
      else if (/\?|!!|智能/.test(t)) srcs.push(src('L2', unitText(9)));
      else if (/data|copy|object|扩展/.test(t)) srcs.push(src('L2', unitText(8)));
      else if (/泛型|out|in|reified/.test(t)) srcs.push(src('L2', unitText(10)));
      else if (/协程|suspend|Scope|launch|delay|Dispatcher|Context|runBlocking/.test(t)) srcs.push(src('L2', unitText(10)));
      else if (/open|override|abstract/.test(t)) srcs.push(src('L2', unitText(7)));
    });
    if (!srcs.length && hits.length) srcs = sourcesFromHits(hits, 2);
    return answer({ conclusion: firstSentence(lines[0] || '按教材口径解释。').slice(0, 40), steps: lines.length ? lines : ['教材/官方原文：' + excerpt((off || hits[0]).item.text, toks)], principle: principle, sources: srcs, followups: chunk(FOLLOWUPS.concept) });
  }

  function answerScope(q) {
    return answer({ conclusion: '本教材未展开这一功能，不建议直接照搬进课程工程。',
      steps: ['先查 Kotlin 或 Android 官方文档确认 API 与版本要求', '用最小工程验证，再决定是否纳入项目', '把官方依据与教材第 1 章版本基线对齐'],
      principle: '本书定位：' + (RULES.CONSTANTS ? RULES.CONSTANTS.structure : 'Kotlin 基础课程'), sources: [src('L1', 'Kotlin 官方文档 / Android Developers')], followups: chunk(FOLLOWUPS.scope), fallback: true });
  }

  function answerFallback(q, toks) {
    var ctxLine = state.context ? '当前在第 ' + state.context.ch + ' 章，' : '';
    var unresolved = get(STORE_UNRESOLVED, 0) + 1; set(STORE_UNRESOLVED, unresolved);
    var kw = (toks || tokenize(q)).filter(function (t) { return /[a-zA-Z@]/.test(t); })[0] || 'API 名称';
    var extra = unresolved >= 2 ? '连续两次未解决：建议整理代码与报错后转人工答疑。' : '';
    if (unresolved >= 2) set(STORE_UNRESOLVED, 0);
    return answer({ conclusion: ctxLine + '未检索到可靠内容，我不能凭记忆编造。',
      steps: ['在 Kotlin 官方文档或 Android Studio 检索「' + kw + '」', '补充完整代码、报错、Kotlin/JDK/Gradle 版本', '查看教材对应章节；仍无法解决建议转人工答疑'],
      principle: extra, sources: [src('L2', state.context ? unitText(state.context.ch) : '教材真实报错库'), src('L1', 'Kotlin 官方文档')], followups: chunk(FOLLOWUPS.general).concat(['转人工答疑']), fallback: true });
  }

  /* ---------- 本地回答总入口 ---------- */
  function localAnswer(q) {
    var toks = tokenize(q);
    var hits = retrieve(q, 3);
    var intent = classify(q);

    if (intent === 'greet') return answer({
      conclusion: '你好，我在。按教材口径帮你把代码跑起来。',
      steps: [
        '问概念：val 和 var 有什么区别？',
        '问代码：用 ?. 和 ?: 处理空输入',
        '问报错：把完整报错贴给我，先核对 Kotlin 与 JDK 版本'
      ],
      sources: [src('L2', '本地教材索引 · 10 章 80 节')],
      followups: ['我这个报错怎么办', '这段代码怎么写', '这个概念没听懂']
    });

    if (intent === 'practice') {
      var srcItem = (hits[0] && hits[0].item) || pool()[Math.floor(Math.random() * pool().length)];
      if (!srcItem) return answerFallback(q);
      return answer({
        conclusion: '练习（' + unitText(srcItem.ch) + ' · ' + srcItem.title + '）',
        steps: [
          '用自己的话说：本节要解决的核心问题是什么？',
          '写出一个能验证理解的最小操作或代码片段',
          '若结果与预期不同，先检查哪三处？'
        ],
        sources: [src('L2', unitText(srcItem.ch) + ' · ' + srcItem.title)],
        followups: ['给我参考答案思路', '这题对应哪个实训任务', '换一章出题']
      });
    }

    if (intent === 'unknown') return answer({
      conclusion: '无法确认，教材与已入库资料都无法支撑结论。',
      steps: [
        '给出官方文档检索关键词，例如报错首句或 API 名',
        '按教材排错法做最小复现，在模拟器或真机验证',
        '把完整报错与 API 版本贴回来；仍无法解决建议转人工答疑'
      ],
      sources: [src('L2', '教材真实报错库')],
      followups: chunk(FOLLOWUPS.error),
      askVersion: true,
      fallback: true
    });
    if (intent === 'error') return answerError(q, hits, toks);
    if (intent === 'version') return answerVersion(q, hits, toks);
    if (intent === 'code') return answerCode(q, hits, toks);
    if (intent === 'scope') return answerScope(q);
    if (intent === 'concept') return answerConcept(q, hits, toks);

    // general / 兜底
    if (hits.length) {
      var g = answerConcept(q, hits, toks);
      // 用教材片段首句做结论时，去掉省略号前缀，避免"…"开头
      g.conclusion = (firstSentence(excerpt(hits[0].item.text, toks)).replace(/^…/, '').slice(0, 40)) || '在教材里找到相关内容。';
      return g;
    }
    return answerFallback(q);
  }

  /* ---------- 回答转纯文本（复制/历史兼容） ---------- */
  function toPlain(a) {
    if (a.plain) return a.plain;
    var out = [];
    if (a.conclusion) out.push('【结论】' + a.conclusion);
    if (a.code) {
      out.push('【代码 · ' + a.code.api + '】');
      out.push('【文件路径】' + a.code.file);
      out.push(a.code.code);
      if (a.code.config) out.push('【配置】' + a.code.config);
    }
    if (a.steps && a.steps.length) {
      out.push('【操作】');
      a.steps.forEach(function (s, i) { out.push((i + 1) + '. ' + s); });
    }
    if (a.principle) out.push('【依据】' + a.principle);
    if (a.sources && a.sources.length) {
      out.push('【来源】' + a.sources.map(function (s) { return s.level + ' ' + s.name; }).join('；'));
    }
    if (a.followups && a.followups.length) out.push('【追问】' + a.followups.join(' / '));
    return out.join('\n');
  }

  /* ---------- 消息渲染 ---------- */
  function clearWelcome() { var w = logEl.querySelector('.welcome'); if (w) w.remove(); }

  function renderWelcome() {
    var onboarded = get(STORE_ONBOARD, false);
    var cards = [
      { q: "val 变量为什么不能重新赋值？", label: 'val 与 var 的区别', ico: '#' },
      { q: '输入可能为空，怎么用 ?. 和 ?: 安全处理？', label: '空安全代码怎么写', ico: '#' },
      { q: "报错 Cannot use 'T' as reified type parameter 怎么办？", label: '泛型报错怎么查', ico: '#' }
    ];
    var html = '<div class="welcome"><div class="w-ico"><svg><use href="#ai-spark"/></svg></div>' +
      '<h2>今天想学点什么？</h2>' +
      '<p>教材（L2）为默认口径，官方文档（L1）为权威依据；结论 → 代码 → 操作 → 来源 → 追问，五段到位。</p>';
    if (!onboarded) {
      html += '<div class="onboard" role="group" aria-label="场景入口">';
      cards.forEach(function (c, i) {
        html += '<button type="button" class="onboard-card" data-q="' + esc(c.q) + '"><span class="oc-n">0' + (i + 1) + '</span><b>' + esc(c.label) + '</b><small>点击直接提问</small></button>';
      });
      html += '</div>';
    } else {
      html += '<div class="welcome-hint">输入问题，或用左侧"快捷提问"开始。</div>';
    }
    html += '</div>';
    logEl.innerHTML = html;
  }

  function bubbleHTML(a) {
    if (a.plain) return '<div class="bubble">' + esc(a.plain).replace(/\n/g, '<br>') + '</div>';
    var h = '<div class="bubble structured">';
    if (a.conclusion) h += '<div class="ans-conclusion"><span class="ans-tag">结论</span>' + esc(a.conclusion) + '</div>';

    if (a.code) {
      h += '<div class="code-wrap">';
      h += '<div class="code-head"><span class="code-path">' + esc(a.code.file) + '</span><span class="code-api">' + esc(a.code.api) + '</span><button type="button" class="code-copy" data-copy-code aria-label="复制代码">复制</button></div>';
      h += '<pre class="code-block"><code>' + esc(a.code.code) + '</code></pre>';
      if (a.code.config) h += '<div class="code-config">配置/依赖提示：' + esc(a.code.config) + '</div>';
      h += '</div>';
    }

    if (a.steps && a.steps.length) {
      h += '<ol class="ans-steps">';
      a.steps.forEach(function (s) { h += '<li>' + esc(s) + '</li>'; });
      h += '</ol>';
    }

    if (state.depth === 'detail' && a.principle) h += '<div class="ans-principle"><span class="ans-tag">原理/依据</span>' + esc(a.principle) + '</div>';
    if (state.depth === 'detail' && a.code && a.code.src) h += '<div class="ans-principle"><span class="ans-tag">代码出处</span>' + esc(a.code.src) + '</div>';

    if (a.sources && a.sources.length) {
      h += '<div class="src-list">';
      a.sources.forEach(function (s) {
        h += '<span class="src-chip"><i class="lv ' + esc((RULES.SOURCE_LEVELS[s.level] || {}).cls || 'l2') + '">' + esc(s.level) + '</i>' + esc(s.name) + '</span>';
      });
      h += '</div>';
    }

    if (a.followups && a.followups.length) {
      h += '<div class="followups" role="group" aria-label="追问建议"><span class="fu-label">你可以接着问</span>';
      a.followups.forEach(function (f) { h += '<button type="button" class="fu-chip" data-q="' + esc(f) + '">' + esc(f) + '</button>'; });
      h += '</div>';
    }

    h += '<div class="fb-bar" role="group" aria-label="回答反馈"><span class="fb-label">这条回答</span>' +
      '<button type="button" class="fb-btn" data-fb="up" aria-label="有用">有用</button>' +
      '<button type="button" class="fb-btn" data-fb="down" aria-label="无用">无用</button>' +
      '<span class="fb-reasons" hidden><button type="button" data-reason="答案错">答案错</button><button type="button" data-reason="看不懂">看不懂</button><button type="button" data-reason="跑不起来">跑不起来</button><button type="button" data-reason="答非所问">答非所问</button></span>' +
      '</div>';
    h += '</div>';
    return h;
  }

  function renderMessage(msg, animate) {
    clearWelcome();
    var wrap = document.createElement('div');
    wrap.className = 'msg ' + (msg.role === 'user' ? 'user' : 'ai');
    var av = document.createElement('span');
    av.className = 'msg-av';
    av.textContent = msg.role === 'user' ? '我' : 'AI';
    var body = document.createElement('div');
    body.className = 'msg-body';
    var who = document.createElement('div');
    who.className = 'msg-name';
    who.textContent = msg.role === 'user' ? '我' : (state.mode === 'local' ? '课程助学智能体' : 'DeepSeek');
    body.appendChild(who);

    var bubbleHolder = document.createElement('div');
    if (msg.role === 'assistant') {
      bubbleHolder.innerHTML = bubbleHTML(msg); // 结构化渲染
    } else {
      var ub = document.createElement('div');
      ub.className = 'bubble';
      ub.textContent = msg.text || '';
      bubbleHolder.appendChild(ub);
    }
    body.appendChild(bubbleHolder);

    if (!animate) wrap.style.animation = 'none';
    wrap.appendChild(av);
    wrap.appendChild(body);
    logEl.appendChild(wrap);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function pushMessage(msg) {
    state.history.push(msg);
    if (state.history.length > 60) state.history = state.history.slice(-60);
    set(STORE_CHAT, state.history);
    if (msg.role === 'assistant') state.lastAnswer = msg;
    renderMessage(msg, true);
  }

  function showTyping() {
    clearWelcome();
    var wrap = document.createElement('div');
    wrap.className = 'msg ai';
    wrap.innerHTML = '<span class="msg-av">AI</span><div class="msg-body"><div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>';
    logEl.appendChild(wrap);
    logEl.scrollTop = logEl.scrollHeight;
    return wrap;
  }
  function removeTyping(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }

  /* ---------- 反馈闭环 ---------- */
  function saveFeedback(kind, reason) {
    var fb = get(STORE_FB, []);
    fb.push({
      kind: kind,
      reason: reason || '',
      time: Date.now(),
      mode: state.mode,
      unit: state.context ? state.context.ch : null,
      q: (state.history.filter(function (m) { return m.role === 'user'; }).pop() || {}).text || ''
    });
    if (fb.length > 200) fb = fb.slice(-200);
    set(STORE_FB, fb);
  }

  /* ---------- 代码块复制 ---------- */
  function copyCode(btn) {
    var wrap = btn.closest('.code-wrap');
    var code = wrap && wrap.querySelector('code');
    if (!code) return;
    var txt = code.textContent;
    var done = function () { var o = btn.textContent; btn.textContent = '已复制 ✓'; setTimeout(function () { btn.textContent = o; }, 1600); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(txt).then(done, fallback);
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      document.body.removeChild(ta);
    }
  }

  /* ---------- 上下文感知 ---------- */
  function loadContext() {
    var c = get(STORE_CTX, null);
    state.context = c && c.ch ? c : null;
    if (!ctxChip) return;
    if (state.context) {
      ctxChip.hidden = false;
      ctxChip.textContent = '当前：第 ' + state.context.ch + ' 章 · ' + (state.context.lesson || state.context.chapter || '').replace(/^第\s*\d+\s*章\s*/, '').slice(0, 18);
    } else {
      ctxChip.hidden = true;
    }
  }

  function contextBlock() {
    if (!state.context) return '（尚未读取到当前单元，按全书教材口径作答）';
    return '学生当前所在：第 ' + state.context.ch + ' 章 · ' + (state.context.lesson || '') + '（' + (state.context.chapter || '') + '）。优先对齐该单元知识范围；跨单元时提示"这属于第 X 单元内容"。';
  }

  /* ---------- DeepSeek（注入系统提示词 + 上下文 + 教材片段） ---------- */
  function getSettings() {
    return get(STORE_SET, { key: '', url: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' });
  }
  function deepSeekAnswer(q) {
    var cfg = getSettings();
    if (!cfg.key) {
      pushMessage(answer({
        conclusion: '还没有填写 DeepSeek API Key。',
        steps: ['点右上角设置按钮填写 Key', '或切回本地智能体离线使用', 'Key 只保存在本浏览器，不上传'],
        sources: [src('L2', 'AI 加油站设置')],
        followups: ['本地模式能答这个问题吗', '如何获取 DeepSeek Key']
      }));
      return;
    }
    var hits = retrieve(q, 5);
    var l1 = hits.filter(function (h) { return h.level === 'L1'; }).map(function (h) {
      return '【L1 官方 · ' + officialName(h) + '】' + h.item.text.slice(0, 800);
    }).join('\n\n');
    var ctx = hits.filter(function (h) { return h.level !== 'L1'; }).map(function (h) {
      return '【L2 教材 · 第 ' + h.item.ch + ' 章 ' + h.item.title + '】' + h.item.text.slice(0, 700);
    }).join('\n\n');
    var sysL1 = '\n\n# 官方文档片段（L1，权威，可直引并注明文档名与章节）\n' + (l1 || '（本次未命中 L1 官方片段；不得虚构 API，需声明不确定）');
    var system = SYS + '\n\n# 当前上下文\n' + contextBlock() + '\n\n# 教材片段（L2，默认口径）\n' + (ctx || '（当前范围未检索到片段）') + sysL1;
    var payload = {
      model: cfg.model || 'deepseek-chat',
      messages: [{ role: 'system', content: system }, { role: 'user', content: q }],
      temperature: 0.3,
      stream: false
    };
    var typing = showTyping();
    sendBtn.disabled = true;
    fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify(payload)
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error('HTTP ' + r.status + '：' + t.slice(0, 160)); });
      return r.json();
    }).then(function (data) {
      removeTyping(typing);
      var text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      pushMessage({
        role: 'assistant',
        plain: text || '接口返回内容为空，请重试。'
      });
    }).catch(function (err) {
      removeTyping(typing);
      pushMessage(answer({
        conclusion: '调用失败：' + err.message.slice(0, 40),
        steps: ['若为 CORS/网络错误，本地文件直连接口常被拦截', '改用自建代理地址，或切回本地智能体', '把问题用本地模式再问一次'],
        sources: [src('L2', 'AI 加油站设置')],
        followups: ['切回本地智能体', '如何配置代理']
      }));
    }).finally(function () { sendBtn.disabled = false; });
  }

  /* ---------- 发送 ---------- */
  function send(q) {
    q = (q || '').trim();
    if (!q || sendBtn.disabled) return;
    set(STORE_ONBOARD, true);
    if (ctxChip) ctxChip.hidden = true; // 首问后收起，节省空间
    pushMessage({ role: 'user', text: q });
    inputEl.value = '';
    countEl.textContent = '0 字';
    if (state.mode === 'deepseek') {
      deepSeekAnswer(q);
    } else {
      var typing = showTyping();
      setTimeout(function () {
        removeTyping(typing);
        pushMessage(localAnswer(q));
      }, 420);
    }
  }

  /* ---------- 事件绑定 ---------- */
  logEl.addEventListener('click', function (e) {
    var cbtn = e.target.closest('[data-copy-code]');
    if (cbtn) { copyCode(cbtn); return; }

    var onboard = e.target.closest('.onboard-card');
    if (onboard) { send(onboard.dataset.q); return; }

    var fu = e.target.closest('.fu-chip');
    if (fu) { send(fu.dataset.q); return; }

    var fb = e.target.closest('.fb-btn[data-fb]');
    if (fb) {
      var bar = fb.closest('.fb-bar');
      if (fb.dataset.fb === 'up') {
        saveFeedback('up');
        fb.textContent = '已收到，谢谢反馈';
        bar.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      } else {
        var reasons = bar.querySelector('.fb-reasons');
        if (reasons) reasons.hidden = false;
      }
      return;
    }

    var reason = e.target.closest('.fb-reasons button[data-reason]');
    if (reason) {
      saveFeedback('down', reason.dataset.reason);
      var bar2 = reason.closest('.fb-bar');
      if (bar2) bar2.innerHTML = '<span class="fb-done">已记录：' + esc(reason.dataset.reason) + '，将用于知识库补录</span>';
      return;
    }
  });

  document.querySelectorAll('.depth').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.depth = btn.dataset.depth;
      set(STORE_DEPTH, state.depth);
      document.querySelectorAll('.depth').forEach(function (x) {
        var on = x === btn;
        x.classList.toggle('active', on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
  });

  /* ---------- 模式 / 范围 / 历史 ---------- */
  function initScope() {
    var chapters = [];
    KB.forEach(function (x) {
      if (!chapters.some(function (c) { return c.n === x.ch; })) chapters.push({ n: x.ch, title: x.chapter });
    });
    chapters.forEach(function (c) {
      var o = document.createElement('option');
      o.value = 'ch' + c.n;
      o.textContent = '第 ' + c.n + ' 章 · ' + c.title.slice(0, 16);
      scopeEl.appendChild(o);
    });
    scopeEl.addEventListener('change', function () {
      state.scope = scopeEl.value;
      updateStatus();
    });
  }

  function updateStatus() {
    statusEl.textContent = state.mode === 'local'
      ? (state.scope === 'all'
          ? '本地知识库 · 80 节教材 + ' + OKB.length + ' 条官方指南（L1）已就绪'
          : '本地知识库 · 第 ' + state.scope.slice(2) + ' 章 + 官方文档')
      : 'DeepSeek · 已注入系统提示词 + L1 官方片段 + L2 教材上下文';
  }

  function initHistory() {
    var h = get(STORE_CHAT, []);
    if (h.length) {
      h.forEach(function (m) { renderMessage(m, false); });
      state.history = h;
    } else {
      renderWelcome();
    }
  }

  document.querySelectorAll('.mode').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.mode').forEach(function (x) {
        x.classList.remove('active'); x.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active'); btn.setAttribute('aria-selected', 'true');
      state.mode = btn.dataset.mode;
      nameEl.textContent = state.mode === 'local' ? '课程助学智能体' : 'DeepSeek 助学智能体';
      updateStatus();
    });
  });

  document.getElementById('promptList').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-q]');
    if (!b) return;
    set(STORE_ONBOARD, true);
    send(b.dataset.q);
  });

  formEl.addEventListener('submit', function (e) { e.preventDefault(); send(inputEl.value); });
  inputEl.addEventListener('input', function () { countEl.textContent = inputEl.value.length + ' 字'; });
  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(inputEl.value); }
  });

  document.getElementById('clearChat').addEventListener('click', function () {
    if (state.history.length && !confirm('确定清空当前对话？')) return;
    state.history = [];
    set(STORE_CHAT, []);
    renderWelcome();
  });

  document.getElementById('copyLast').addEventListener('click', function () {
    var last = state.history.slice().reverse().find(function (m) { return m.role === 'assistant'; });
    if (!last) return;
    var txt = last.plain || toPlain(last);
    var ta = document.createElement('textarea');
    ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  });

  /* ---------- 设置弹窗 ---------- */
  function openModal() {
    var cfg = getSettings();
    document.getElementById('dsKey').value = cfg.key || '';
    document.getElementById('dsUrl').value = cfg.url || 'https://api.deepseek.com/v1/chat/completions';
    document.getElementById('dsModel').value = cfg.model || 'deepseek-chat';
    modalEl.hidden = false;
  }
  document.getElementById('settingsBtn').addEventListener('click', openModal);
  document.getElementById('closeSettings').addEventListener('click', function () { modalEl.hidden = true; });
  modalEl.addEventListener('click', function (e) { if (e.target === modalEl) modalEl.hidden = true; });
  document.getElementById('saveSettings').addEventListener('click', function () {
    set(STORE_SET, {
      key: document.getElementById('dsKey').value.trim(),
      url: document.getElementById('dsUrl').value.trim() || 'https://api.deepseek.com/v1/chat/completions',
      model: document.getElementById('dsModel').value.trim() || 'deepseek-chat'
    });
    modalEl.hidden = true;
    updateStatus();
  });
  document.getElementById('resetSettings').addEventListener('click', function () {
    set(STORE_SET, { key: '', url: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' });
    openModal();
  });

  /* ---------- 主题 ---------- */
  function applyTheme() {
    var u = /[?&]theme=(dark|light)/.exec(location.search);
    var t = u ? u[1] : null;
    if (!t) { try { t = localStorage.getItem('kt-theme'); } catch (e) {} }
    document.documentElement.dataset.theme = (t === 'dark' || t === 'light') ? t : 'light';
  }
  applyTheme();
  document.getElementById('themeToggleAI').addEventListener('click', function () {
    var d = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = d ? 'light' : 'dark';
    try { localStorage.setItem('kt-theme', d ? 'light' : 'dark'); } catch (e) {}
  });

  /* ---------- 初始化 ---------- */
  initScope();
  loadContext();
  updateStatus();
  initHistory();

  // 供自动化验收调用（只读，不改变产品行为）
  window.__AI_LAB__ = {
    localAnswer: localAnswer,
    classify: classify,
    retrieve: retrieve,
    getRules: function () { return RULES; },
    getOfficialKB: function () { return OKB; },
    state: state
  };
})();
