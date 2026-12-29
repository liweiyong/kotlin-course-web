/* ============================================================
   Kotlin 课程教学网 · 原型交互脚本
   章节渲染 / 筛选 / 主题切换 / 移动菜单 / 滚动效果 / 入场动画
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 1. 章节数据（来自教材写作提纲与正文） ---------- */
  var chapters = [
    { n: 1,  title: '走进 Kotlin 与 Android Studio', tag: 'basic',    desc: '搭建开发环境，跑通第一个 Kotlin/JVM 工程，建立 Git 与 AI 协作基线。', hours: 8,  progress: 0 },
    { n: 2,  title: 'Kotlin 基础语法与数据运算',     tag: 'basic',    desc: '变量、类型、字符串模板、运算与输入输出，写出社团信息卡。', hours: 10, progress: 0 },
    { n: 3,  title: '程序流程控制',                 tag: 'advanced', desc: '分支、循环、区间与调试，让程序按业务规则做出判断。', hours: 10, progress: 0 },
    { n: 4,  title: '数组、集合与字符串处理',       tag: 'advanced', desc: '用集合组织社团数据，掌握过滤、聚合与文本处理。', hours: 10, progress: 0 },
    { n: 5,  title: '函数与 Lambda 表达式',         tag: 'advanced', desc: '封装可复用逻辑，用 Lambda 与作用域函数简化集合处理。', hours: 10, progress: 0 },
    { n: 6,  title: '类与对象',                     tag: 'advanced', desc: '从成员、构造器到可见性，建立面向对象的第一个模型。', hours: 10, progress: 0 },
    { n: 7,  title: '继承、接口与多态',             tag: 'advanced', desc: '用抽象与接口拆分职责，理解多态与对象复用。', hours: 10, progress: 0 },
    { n: 8,  title: '数据类、伴生对象与扩展',       tag: 'advanced', desc: '掌握 Kotlin 特色机制，让模型与工具代码更简洁。', hours: 10, progress: 0 },
    { n: 9,  title: '空安全与异常处理',             tag: 'advanced', desc: '用可空类型与安全调用消除空指针，建立异常分层思路。', hours: 10, progress: 0 },
    { n: 10, title: '泛型、集合进阶与协程入门',     tag: 'project',  desc: '泛型、型变、惰性序列与协程入门，为 Android 开发收口。', hours: 8,  progress: 0 }
  ];

  // 用教材真实标题覆盖原型占位标题（章节索引由 chapter-index.js 提供）
  if (window.CHAPTER_INDEX) {
    window.CHAPTER_INDEX.forEach(function (x) {
      var c = chapters.find(function (y) { return y.n === x.n; });
      if (c) { c.title = x.title; c.hours = x.hours; }
    });
  }

  var tagLabel = { basic: '基础篇', advanced: '进阶篇', project: '实战篇' };
  var icons = {
    clock: '<svg><use href="#i-clock"/></svg>',
    book: '<svg><use href="#i-book"/></svg>',
    play: '<svg><use href="#i-play"/></svg>'
  };

  var grid = document.getElementById('chapterGrid');
  var tabs = document.getElementById('chapterTabs');

  function renderChapters(filter) {
    if (!grid) return;
    var list = filter === 'all' ? chapters : chapters.filter(function (c) { return c.tag === filter; });
    grid.innerHTML = list.map(function (c, i) {
      return '' +
        '<article class="chapter-card" data-no="' + c.n + '" style="animation-delay:' + (i * 25) + 'ms">' +
          '<div class="chapter-top">' +
            '<span class="chapter-no">CHAPTER ' + String(c.n).padStart(2, '0') + '</span>' +
            '<span class="chapter-tag ' + c.tag + '">' + tagLabel[c.tag] + '</span>' +
          '</div>' +
          '<h3>' + c.title + '</h3>' +
          '<p class="chapter-desc">' + c.desc + '</p>' +
          '<div class="chapter-meta">' +
            '<span>' + icons.clock + c.hours + ' 课时</span>' +
            '<span>' + icons.book + (c.progress === 100 ? '已学完' : c.progress > 0 ? '学习中' : '未开始') + '</span>' +
            '<span class="chapter-play">' + icons.play + '</span>' +
          '</div>' +
          '<div class="chapter-progress"><i style="width:' + c.progress + '%"></i></div>' +
        '</article>';
    }).join('');
  }

  renderChapters('all');

  if (tabs) {
    tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.tab');
      if (!btn) return;
      tabs.querySelectorAll('.tab').forEach(function (t) {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      renderChapters(btn.dataset.filter);
    });
  }

  /* ---------- 2. 章节卡片点击反馈（原型演示） ---------- */
  if (grid) {
    grid.addEventListener('click', function (e) {
      var card = e.target.closest('.chapter-card');
      if (!card) return;
      var no = card.dataset.no;
      window.location.href = 'player.html#ch' + no + '/s1';
    });
  }

  var toastTimer = null;
  function showToast(message) {
    var toast = document.getElementById('appToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'appToast';
      toast.style.cssText = 'position:fixed;left:50%;bottom:32px;transform:translate(-50%,12px);z-index:200;' +
        'background:var(--text);color:var(--bg);padding:12px 20px;border-radius:10px;font-size:13px;' +
        'box-shadow:var(--shadow-3);opacity:0;pointer-events:none;transition:all .25s ease;white-space:pre-line;text-align:center;';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    requestAnimationFrame(function () {
      toast.style.opacity = '1';
      toast.style.transform = 'translate(-50%,0)';
    });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.style.opacity = '0';
      toast.style.transform = 'translate(-50%,12px)';
    }, 2200);
  }

  /* ---------- 3. 主题切换（记住选择） ---------- */
  var themeToggle = document.getElementById('themeToggle');
  var urlTheme = /[?&]theme=(dark|light)/.exec(window.location.search);
  var savedTheme = null;
  try { savedTheme = localStorage.getItem('kt-theme'); } catch (e) {}
  var initialTheme = urlTheme ? urlTheme[1] : savedTheme;
  if (initialTheme === 'dark' || initialTheme === 'light') {
    document.documentElement.dataset.theme = initialTheme;
  }
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('kt-theme', next); } catch (e) {}
    });
  }

  /* ---------- 4. 移动端菜单 ---------- */
  var menuToggle = document.getElementById('menuToggle');
  var navLinks = document.getElementById('navLinks');
  if (menuToggle) {
    menuToggle.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    });
  }
  if (navLinks) {
    navLinks.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        document.body.classList.remove('nav-open');
        if (menuToggle) menuToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------- 5. 滚动效果：导航阴影 + 返回顶部 ---------- */
  var header = document.getElementById('siteHeader');
  var backTop = document.getElementById('backTop');
  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    if (header) header.classList.toggle('scrolled', y > 12);
    if (backTop) backTop.classList.toggle('show', y > 420);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (backTop) {
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ---------- 6. 滚动入场动画 ---------- */
  var revealItems = document.querySelectorAll('.reveal');
  var staticMode = /[?&]noanim=1/.test(window.location.search);
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* staticMode=1 时跳过动画，便于截图/打印；无脚本时内容也默认可见 */
  if (!staticMode && !reduceMotion && 'IntersectionObserver' in window) {
    // 同一容器内错峰入场（仿 Qurtuba 仪表盘的逐项浮现）
    var groups = new WeakMap();
    revealItems.forEach(function (el) {
      el.classList.add('js-reveal');
      var p = el.parentElement;
      if (!p) return;
      var idx = groups.has(p) ? groups.get(p) : 0;
      groups.set(p, idx + 1);
      el.style.setProperty('--d', Math.min(idx, 6) * 70 + 'ms');
    });
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealItems.forEach(function (el) { observer.observe(el); });

    // 统计数字滚动：只动文本节点，保留 <span> 单位
    var statObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        statObserver.unobserve(entry.target);
        var node = entry.target.firstChild;
        if (!node || node.nodeType !== 3) return;
        var target = parseInt(node.textContent.trim(), 10);
        if (!isFinite(target)) return;
        var start = null;
        function frame(t) {
          if (start === null) start = t;
          var p = Math.min((t - start) / 900, 1);
          node.textContent = String(Math.round(target * (1 - Math.pow(1 - p, 3))));
          if (p < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
    }, { threshold: 0.5 });
    document.querySelectorAll('.stat-num').forEach(function (el) { statObserver.observe(el); });

    // 导航当前区块高亮
    var navLinks = document.querySelectorAll('.nav-links a');
    var sectionObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        navLinks.forEach(function (a) {
          a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    ['overview', 'features', 'chapters', 'ai-lab', 'path'].forEach(function (id) {
      var sec = document.getElementById(id);
      if (sec) sectionObserver.observe(sec);
    });
  }
})();
