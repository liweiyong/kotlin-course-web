/* AI 加油站 · Kotlin 课程规则层。教材为 L2，官方文档为 L1，社区为 L3。 */
(function () {
  'use strict';
  var CONSTANTS = {
    baselineVersion: 'Kotlin 2.5.0（K2 编译器）',
    ide: 'Android Studio + Qoder CN',
    jdk: 'JDK 17', agp: 'Android Gradle Plugin 9.5.3', gradle: 'Gradle 9.6.0',
    sdk: 'compileSdk 36 / minSdk 24',
    structure: '10 章 · 80 节 · 96 学时 · 59 个实训任务',
    project: '青蓝社团助手',
    versionNote: '教材以 Kotlin 2.5.0、K2 编译器、JDK 17 与 compileSdk 36 为验证基线，最低支持 minSdk 24。插件与 Gradle 版本需按教材工程配置，不将其他版本参数混用。'
  };
  var SOURCE_LEVELS = {
    L1: { name: '官方', desc: 'Kotlin 官方文档、Android Developers', rule: '可作为结论依据，标注文档标题与章节', cls: 'l1' },
    L2: { name: '课程', desc: '教材正文、配套源码与附录', rule: '默认口径；与 L1 冲突时以 L1 为准并说明差异', cls: 'l2' },
    L3: { name: '社区', desc: '技术博客与问答社区', rule: '非官方，须与 L1 交叉验证', cls: 'l3' }
  };
  var OUTPUT_TEMPLATE = {
    brief: ['一句话结论', '可运行代码', '三步以内操作', '依据来源', '一个追问建议'],
    detail: ['一句话结论', '可运行代码', '三步以内操作', '原理与教材依据', '依据来源', '一个追问建议']
  };
  var ERRORS = [
    { pat: /No matching toolchains|toolchains found|Requested.*17/i, text: 'No matching toolchains found for types: JAVA. Requested: [17]', cause: 'Android Studio 没有找到教材要求的 JDK 17 工具链', fix: '在 Settings → Build Tools → Gradle 中选择已安装的 JDK 17；确认 Gradle JDK 不是未安装的版本', variant: '只设置了 JAVA_HOME，但 IDE 的 Gradle JDK 仍指向别处', src: 'L2 · 教材第 1 章', ch: 1 },
    { pat: /plugin.*not found|org\.jetbrains\.kotlin\.android.*not found|插件.*找不到/i, text: "Plugin [id: 'org.jetbrains.kotlin.android', version: '2.5.0'] was not found", cause: 'settings.gradle.kts 的 pluginManagement.repositories 缺少插件门户', fix: '加入 gradlePluginPortal()，并按教材保留 google()、mavenCentral()，然后重新 Sync', variant: '网络无法访问仓库，或插件版本与教材不一致', src: 'L2 · 教材第 1 章', ch: 1 },
    { pat: /Expecting '\)'|Expecting element|count件|字符串模板|插值/i, text: "Syntax error: Expecting ')' / Unresolved reference: count件", cause: '字符串模板、括号或英文标识符写法不完整，中文被当作标识符', fix: '检查 $ 后的变量名；表达式用 ${...}；括号成对闭合，标识符不要夹中文', variant: '中文标点、反引号字符串内的转义', src: 'L2 · 教材第 1 章', ch: 1 },
    { pat: /val.*cannot be reassigned|cannot be reassigned|val.*重新赋值/i, text: "'val' cannot be reassigned", cause: 'val 是只读引用，初始化后不能重新赋值', fix: '需要改值时改为 var；若只是修改对象内部状态，保留 val 并修改对象的 var 属性', variant: '把引用不可变误解为对象不可变', src: 'L2 · 教材第 2 章', ch: 2 },
    { pat: /Initializer type mismatch|initializer.*mismatch/i, text: 'Initializer type mismatch', cause: '初始化值类型与声明类型不一致', fix: '核对 expected 与 actual；例如 Int 赋给 Double 要写 3.0 或调用 toDouble()', variant: '数值字面量类型与预期不同', src: 'L2 · 教材第 2 章', ch: 2 },
    { pat: /Condition type mismatch|Boolean.*expected|if.*类型/i, text: "Condition type mismatch: inferred type is 'Int' but 'Boolean' was expected", cause: 'if/while 的条件不是 Boolean', fix: '使用比较或逻辑表达式，如 if (count > 0)，不要写 if (count)', variant: '把赋值表达式当作条件', src: 'L2 · 教材第 2 章', ch: 2 },
    { pat: /Unresolved reference.*total|Unresolved reference.*BigDecimal|unresolved reference.*name|Unresolved reference.*age|unresolved reference.*setScale|Unresolved reference.*secret/i, text: 'Unresolved reference', cause: '名称未定义、未导入，或构造参数未声明为属性', fix: '核对拼写与 import；构造参数加 val/var 后才能作为成员访问；扩展函数不能访问 private 成员', variant: '作用域错误或漏写导入', src: 'L2 · 教材第 2、5、6、8 章', ch: 0 },
    { pat: /Unit.*result|result.*字符串|表达式体|返回.*Unit/i, text: '类型推断结果为 Unit，result 并非期望的字符串', cause: '表达式体最后一行是 println 等返回 Unit 的调用', fix: '把要返回的表达式放在最后一行；需要打印时先计算 val result，再 println(result)，最后返回 result', variant: '块体未显式声明返回类型', src: 'L2 · 教材第 3 章', ch: 3 },
    { pat: /break.*continue.*loop|only allowed inside loops/i, text: "'break' and 'continue' are only allowed inside loops", cause: 'break/continue 放在循环外', fix: '移入 for/while/do-while；需要提前结束函数时用 return', variant: 'Lambda 中误以为会跳出的循环', src: 'L2 · 教材第 3 章', ch: 3 },
    { pat: /Assignments are not expressions/i, text: 'Assignments are not expressions, and only expressions are allowed in this context', cause: '在需要表达式的位置使用了赋值语句', fix: '把赋值拆成独立语句；需要返回值时改用 if/when/Elvis 表达式', variant: '把 Java 的赋值表达式习惯带入 Kotlin', src: 'L2 · 教材第 3 章', ch: 3 },
    { pat: /NumberFormatException|toBigDecimal.*空|空输入/i, text: 'java.lang.NumberFormatException', cause: '字符串不是合法数字，或输入为空', fix: '先 trim()，再用 toBigDecimalOrNull() 判空，为空时 continue 或给出默认值', variant: '只捕获异常但未处理脏数据', src: 'L2 · 教材第 3 章', ch: 3 },
    { pat: /ArrayIndexOutOfBoundsException|数组.*越界/i, text: 'ArrayIndexOutOfBoundsException', cause: '访问了 0 到 lastIndex 之外的数组下标', fix: '访问前检查 indices；或用 getOrNull(index) 返回可空值并处理 null', variant: '循环边界写成 <= size', src: 'L2 · 教材第 4 章', ch: 4 },
    { pat: /Unresolved reference 'add'.*List|List.*add/i, text: "Unresolved reference 'add' on receiver of type 'List<Int>'", cause: 'List 是只读接口，没有 add', fix: '需要增删时改用 mutableListOf 或 MutableList；不需要修改时保留 listOf', variant: '把只读接口与不可变对象混淆', src: 'L2 · 教材第 4 章', ch: 4 },
    { pat: /NullPointerException|空指针|!!.*崩溃/i, text: 'java.lang.NullPointerException', cause: '对 null 使用了 !!，或不安全地访问了可空值', fix: '改用 ?.、?:、if 判空或 getOrNull；只有确定非空且能说明理由时才使用 !!', variant: 'getOrNull 返回 null 后再次 !!', src: 'L2 · 教材第 4、9 章', ch: 9 },
    { pat: /containsMatchIn|正则.*误判|整串匹配/i, text: 'containsMatchIn 匹配到子串，合法前缀加任意后缀也被放行', cause: 'containsMatchIn 只要求包含匹配，不要求整个字符串匹配', fix: '整串校验改用 matches()，并确认正则有 ^ 与 $', variant: '只写前缀没有结束锚点', src: 'L2 · 教材第 4 章', ch: 4 },
    { pat: /Argument type mismatch|Positioned function call|named arguments/i, text: 'Argument type mismatch / Positioned function call found in the middle of named arguments', cause: '实参类型不符，或命名参数后又使用位置参数', fix: '核对形参类型；命名参数后继续使用命名参数，Lambda 可按尾随 Lambda 约定传递', variant: '函数需要 (String) -> Boolean 却传了 String', src: 'L2 · 教材第 5 章', ch: 5 },
    { pat: /NoSuchElementException|Empty collection.*reduced/i, text: 'NoSuchElementException: Empty collection can’t be reduced', cause: '对空集合执行 reduce/first 等要求非空的操作', fix: '先判空，或用 reduceOrNull/firstOrNull/getOrNull 并处理 null', variant: '数据筛选后忘记处理空结果', src: 'L2 · 教材第 5 章', ch: 5 },
    { pat: /StringBuilder.*expected|Initializer.*StringBuilder/i, text: "Initializer type mismatch: expected 'String', actual 'StringBuilder'", cause: '把 StringBuilder 对象直接赋给 String', fix: '在赋值末尾调用 toString()，或用 buildString { append(...) }', variant: '误把 buildString 的返回类型当作 Unit', src: 'L2 · 教材第 5 章', ch: 5 },
    { pat: /cannot inherit from final|cannot be overridden|final.*override/i, text: 'cannot inherit from final MemberBase', cause: 'Kotlin 类与成员默认 final', fix: '允许继承的类加 open；允许重写的成员加 open，子类用 override', variant: '只给类加 open，漏写方法 open', src: 'L2 · 教材第 7 章', ch: 7 },
    { pat: /abstract class.*instance|instance of an abstract|抽象类.*实例/i, text: 'Cannot create an instance of an abstract class', cause: '抽象类不能直接创建实例', fix: '定义子类实现抽象成员，再实例化子类', variant: '把抽象类当作有默认实现的普通类', src: 'L2 · 教材第 7 章', ch: 7 },
    { pat: /interface.*backing field|接口属性.*初始化/i, text: 'Property in interface cannot have a backing field', cause: '接口属性不能有初始化器或幕后字段', fix: '接口只声明属性；在实现类中初始化，或用自定义 getter 返回值', variant: '给接口属性写 = 初始值', src: 'L2 · 教材第 7 章', ch: 7 },
    { pat: /ClassCastException|cast.*Integer/i, text: 'java.lang.ClassCastException', cause: '把对象强转为不兼容类型', fix: '优先用 is 智能转换或 as? 安全转换，并处理转换失败', variant: '集合元素实际类型与声明假设不同', src: 'L2 · 教材第 7 章', ch: 7 },
    { pat: /Data class.*primary constructor|data class.*parameter/i, text: 'Data class must have at least one primary constructor parameter', cause: '数据类主构造器没有属性参数', fix: '至少添加一个 val/var 参数；如果不需要存数据，改用普通 class', variant: '参数漏写 val/var', src: 'L2 · 教材第 8 章', ch: 8 },
    { pat: /Const 'val'|const.*top-level|Extension property.*backing field/i, text: "Const 'val' can only be used on top-level or object properties / Extension property cannot be initialized", cause: 'const 或扩展属性的使用位置不符合语法约束', fix: 'const val 放在顶层或 object/companion object 且初始化值为 String 或基本类型；扩展属性用 getter，不写初始化器', variant: '把扩展函数当作能访问 private 成员的成员函数', src: 'L2 · 教材第 8 章', ch: 8 },
    { pat: /Null cannot be a value|non-null type/i, text: "Null cannot be a value of a non-null type 'String'", cause: '把 null 赋给非空类型', fix: '业务允许空值时声明 String? 并安全处理；否则提供非空默认值', variant: 'Java 返回值实际可能为 null', src: 'L2 · 教材第 9 章', ch: 9 },
    { pat: /reified type parameter|Cannot use 'T'/i, text: "Cannot use 'T' as reified type parameter", cause: 'reified 只能用于 inline 函数的类型参数', fix: '把函数声明为 inline fun <reified T>，并遵守 inline 限制；不能用 reified 绕过类型擦除检查普通泛型实例', variant: '普通泛型函数直接使用 T::class', src: 'L2 · 教材第 10 章', ch: 10 },
    { pat: /declared as 'in'.*'out'|in.*out position|型变/i, text: "Type parameter 'T' is declared as 'in' but occurs in 'out' position", cause: 'in/out 使用位置与声明不一致', fix: '只消费 T 用 in；只生产 T 用 out；两者都用则不加型变或拆分接口', variant: '协变类型仍作为函数参数', src: 'L2 · 教材第 10 章', ch: 10 },
    { pat: /Type mismatch.*Iterable|flatMap.*类型/i, text: 'Type mismatch: inferred type is Int but Iterable was expected', cause: 'flatMap 的 Lambda 需要返回 Iterable，而不是单个元素', fix: '返回 listOf(...) 等可迭代对象；只是映射单个值用 map', variant: 'flatMap 与 map 混淆', src: 'L2 · 教材第 10 章', ch: 10 },
    { pat: /Suspend function.*delay|delay.*coroutine/i, text: "Suspend function 'delay' should be called only from a coroutine or another suspend function", cause: '在普通函数中直接调用 suspend 函数', fix: '把调用方声明为 suspend，并在协程中调用；Android 页面可用 lifecycleScope.launch 或 viewModelScope.launch', variant: '把 Thread.sleep 当作 delay 使用', src: 'L2 · 教材第 10 章', ch: 10 },
    { pat: /ApiResult<Nothing>|sealed class.*out/i, text: 'ApiResult<Nothing> 不能当作 ApiResult<T>', cause: '密封类结果类型没有声明协变', fix: '成功与失败分支统一设计为 sealed class ApiResult<out T>，Error 分支继承 ApiResult<Nothing>', variant: '泛型结果类默认不变', src: 'L2 · 教材第 10 章', ch: 10 }
  ];
  var VERSION_DIFFS = [
    { topic: 'Kotlin 2.5.0 与 K2', text: '教材以 Kotlin 2.5.0 的 K2 编译器为验证基线。诊断文案可能随版本变化，排错应优先理解报错所指的语法与类型问题，不死记某一条提示。', fix: '先核对 settings.gradle.kts 与 build.gradle.kts 插件版本均为教材口径，再分析报错。', src: 'L2 · 教材第 1 章', ch: 1 },
    { topic: 'JDK 与 Gradle', text: '教材工程使用 JDK 17、AGP 9.5.3、Gradle 9.6.0。Android Studio 的 Gradle JDK 设置决定实际编译工具链。', fix: '在 Gradle 设置中选择 JDK 17，同步工程；不要随意升级插件或 Gradle 破坏配套关系。', src: 'L2 · 教材第 1 章', ch: 1 },
    { topic: 'SDK 版本', text: 'compileSdk 36 决定编译 API，minSdk 24 决定最低运行系统；compileSdk 不等于 minSdk。', fix: '编译使用 36；调用新 API 时检查最低版本约束，教材未展开的兼容方案应查 Android 官方指南。', src: 'L2 · 教材第 1 章', ch: 1 },
    { topic: '协程依赖', text: '协程能力由 kotlinx.coroutines 提供；Android 项目通常使用 kotlinx-coroutines-android。版本须与工程依赖配置一致。', fix: '按教材或当前官方指南添加依赖并 Sync；不要把 suspend 本身误解为自动切换线程。', src: 'L1 · Kotlin 协程基础知识 / Android 上的 Kotlin 协程', ch: 10 }
  ];
  var FOLLOWUPS = {
    concept: ['它能用最小代码演示一下吗？', '这和相邻概念有什么区别？', '这个知识点在教材哪一节？'],
    code: ['这段代码放在哪个文件？', '怎么在 Android Studio 里运行验证？', '输入为空时会怎样？'],
    error: ['完整报错和对应代码是什么？', '按第一步改还报错怎么办？', '这是语法问题还是类型问题？'],
    version: ['教材要求的是哪个版本？', '在哪里检查当前工程版本？', '升级前要改哪些配置？'],
    scope: ['教材是否覆盖这个功能？', '官方文档的关键词是什么？', '能先做一个最小实现吗？'],
    general: ['能落到具体代码吗？', '这属于第几章内容？', '下一步怎么验证？']
  };
  var REFUSAL = {
    outOfScope: '本教材未展开这一功能，不能照搬进课程工程。建议先查 Kotlin/Android 官方文档，确认 API 与版本要求，再用最小工程验证。',
    unknown: '无法仅凭现有教材与官方片段确认这个写法。请提供完整报错、相关代码和工程版本，并给出官方检索关键词。',
    l3only: '这条来自社区，尚未与官方文档交叉验证，暂不作为结论。',
    empty: '当前知识范围没有检索到可靠依据，我不能凭记忆编造。请把问题说具体，或切换知识范围后重试。'
  };
  var UNIT_LINKS = {
    1: { ch: 1, title: '走进 Kotlin 与 Android Studio 智能开发环境' },
    2: { ch: 2, title: 'Kotlin 基础语法与数据运算' }, 3: { ch: 3, title: '程序流程控制' },
    4: { ch: 4, title: '数组、集合与字符串处理' }, 5: { ch: 5, title: '函数与 Lambda 表达式' },
    6: { ch: 6, title: '类与对象' }, 7: { ch: 7, title: '继承、接口与多态' },
    8: { ch: 8, title: 'Kotlin 特色机制' }, 9: { ch: 9, title: '空安全与异常处理' },
    10: { ch: 10, title: '泛型、集合进阶与协程入门' }
  };
  var CODE_SNIPPETS = {
    '空安全示例': { file: 'app/src/main/java/.../Main.kt', api: 'Kotlin 2.5.0', code: 'fun normalize(input: String?): String {\n    val text = input?.trim() ?: return "未登记"\n    return if (text.isEmpty()) "未登记" else text\n}', config: '无需额外配置', src: 'L2 · 教材第 9 章' },
    '协程示例': { file: 'app/src/main/java/.../Main.kt', api: 'Kotlin 2.5.0 + kotlinx.coroutines', code: 'suspend fun loadName(): String {\n    delay(1_000) // 非阻塞挂起\n    return "青蓝社团助手"\n}\n\nfun main() = kotlinx.coroutines.runBlocking {\n    println(loadName())\n}', config: 'JVM 控制台需添加 kotlinx-coroutines-core；Android 页面使用 lifecycleScope.launch 进入协程', src: 'L2 · 教材第 10 章 / L1 · Kotlin 协程基础知识' },
    '泛型结果': { file: 'app/src/main/java/.../ApiResult.kt', api: 'Kotlin 2.5.0', code: 'sealed class ApiResult<out T> {\n    data class Success<out T>(val data: T) : ApiResult<T>()\n    data class Error(val message: String) : ApiResult<Nothing>()\n}', config: '无需额外配置', src: 'L2 · 教材第 10 章' }
  };
  var SYSTEM_PROMPT = [
    '# 角色', '你是《Kotlin 编程基础》课程网站 AI 加油站的助学智能体，服务高职零基础学生。目标是让学生理解教材、在 Android Studio 中把代码跑起来。', '',
    '# 不可变口径', '教材基线：' + CONSTANTS.baselineVersion + '；' + CONSTANTS.jdk + '；AGP ' + CONSTANTS.agp + '；Gradle ' + CONSTANTS.gradle + '；' + CONSTANTS.sdk + '。课程为 ' + CONSTANTS.structure + '，贯穿项目为「' + CONSTANTS.project + '」。', '',
    '# 三条铁律', 'P1 准确优先：不虚构 API、扩展函数、依赖或配置；不确定就明确说无法确认，并给官方检索关键词。', 'P2 每条回答落到下一步：改哪个文件、复制哪段代码、如何验证。', 'P3 与教材术语、版本、工程结构一致；不引入教材未教的高级框架。', '',
    '# 信源分级', 'L1 Kotlin 官方文档与 Android Developers：可作结论依据，标注文档标题与章节。', 'L2 教材正文、配套源码与附录：默认口径；与 L1 冲突时以 L1 为准并说明差异。', 'L3 社区：非官方，必须与 L1 交叉验证。', '',
    '# 输出结构', '1 一句话结论；2 可运行代码（文件路径、版本、关键中文注释）；3 三步以内操作；4 原理与依据（详细模式）；5 来源（L1/L2 + 名称）；6 一个相关追问。纯概念题可省略代码。', '',
    '# 分支规则', '报错：先确认完整报错原文、相关代码与版本，再给概率排序的原因和逐条验证步骤。', '版本问题：先对齐 Kotlin、K2、JDK、AGP、Gradle、SDK 口径，不随意建议升级。', '空安全：优先 ?.、?:、判空、getOrNull；只有确定非空时才用 !!。', '协程：suspend 不等于并发或切线程；delay 非阻塞；Android 页面用 lifecycleScope/viewModelScope，不要滥用 runBlocking。', '',
    '# 禁止事项', '不虚构 API；不把社区当官方；不整篇转载；不用空话拒绝；不输出伪代码、省略号占位或无法运行的示例；不声称本地模式联网检索。', '',
    '# 交互', '末尾给 2–3 个与当前上下文相关的追问；代码给文件路径和依赖提示；跨章节时说明属于第几章。'
  ].join('\n');
  window.AI_AGENT_RULES = { CONSTANTS, SOURCE_LEVELS, OUTPUT_TEMPLATE, ERRORS, VERSION_DIFFS, FOLLOWUPS, REFUSAL, UNIT_LINKS, CODE_SNIPPETS, SYSTEM_PROMPT };
})();
