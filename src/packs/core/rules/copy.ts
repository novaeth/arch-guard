import type { Finding, Rule, RuleContext } from '../../../engine/types.js'
import { finding } from './finding.js'

/* ---------------- C03 多语言键一致 ---------------- */

export const languageParity: Rule = {
  id: 'C03',
  domain: 'copy',
  level: 'L3',
  severity: 'error',
  title: '多语言键必须一致',
  requires: ['i18n.resourceDir'],
  hint: '缺键的那门语言会直接显示键名；两边一起改',
  run: (ctx) => {
    const index = ctx.i18n
    if (!index || index.languages.length < 2) return []
    // 按**基键**对账：`count_one` / `count_other` 是同一件事的两门语言形态
    const union = new Set(
      index.files.flatMap((file) => file.keys.map((key) => baseKeyOf(key.path))),
    )
    const out: Finding[] = []
    for (const language of index.languages) {
      const keys = new Set(
        index.files
          .filter((file) => file.language === language)
          .flatMap((file) => file.keys.map((key) => baseKeyOf(key.path))),
      )
      const entry = index.files.find((file) => file.language === language && file.isEntry)?.rel
      const anchor = entry ?? `${index.resourceDir}/${language}/index.ts`
      for (const key of union) {
        if (!keys.has(key)) out.push(finding('C03', anchor, 1, `${language} 缺少文案键：${key}`))
      }
    }
    return out
  },
}

/* ---------------- C04 一个文件一个命名空间 ---------------- */

export const oneNamespacePerFile: Rule = {
  id: 'C04',
  domain: 'copy',
  level: 'L2',
  severity: 'error',
  title: '一个文件一个命名空间',
  requires: ['i18n.resourceDir'],
  hint: '分片按命名空间切；同一份文案出现在两个命名空间里，改一处漏一处',
  run: (ctx) => {
    const index = ctx.i18n
    if (!index) return []
    /** 某语言某命名空间下的叶子键名 */
    const leavesOf = (language: string, namespace: string): Set<string> =>
      new Set(
        index.files
          .filter((item) => item.language === language && item.namespace === namespace)
          .flatMap((item) => item.keys.map((key) => key.path.split('.').pop() as string)),
      )
    const out: Finding[] = []
    for (const language of index.languages) {
      const namespaces = new Set(
        index.files
          .filter((file) => file.language === language && !file.isEntry)
          .map((file) => file.namespace),
      )
      for (const file of index.files) {
        if (file.language !== language || file.isEntry) continue
        for (const key of file.keys) {
          // 键路径已带本文件命名空间前缀：`mixed.nav.crews` 的第二段才是「是不是另一套命名空间」。
          // 只有叶子键真的重名才算混入 —— 只是分组重名（`crew.space.*`）是正常嵌套。
          const parts = key.path.split('.')
          const head = parts[1]
          const leaf = parts[parts.length - 1] as string
          if (!head || !namespaces.has(head)) continue
          if (!leavesOf(language, head).has(leaf)) continue
          out.push(
            finding(
              'C04',
              file.rel,
              key,
              `${file.namespace}.ts 里重复了 ${head} 命名空间：${key.path}`,
            ),
          )
        }
      }
    }
    return out
  },
}

/* ---------------- C05 分片必须被聚合入口引用 ---------------- */

export const shardsAggregated: Rule = {
  id: 'C05',
  domain: 'copy',
  level: 'L3',
  severity: 'error',
  title: '文案分片必须被聚合入口引用',
  requires: ['i18n.resourceDir'],
  hint: '没被 index.ts 引用的分片不会进 i18next 的 resources，界面上就是一堆键名',
  run: (ctx) => {
    const index = ctx.i18n
    if (!index) return []
    const out: Finding[] = []
    for (const file of index.files) {
      if (file.isEntry) continue
      const entry = `${index.resourceDir}/${file.language}/index.ts`
      const imported = ctx.graph.edges.get(entry)?.has(file.rel) ?? false
      if (!imported) out.push(finding('C05', file.rel, 1, `分片未被 ${entry} 引用`))
    }
    return out
  },
}

/* ---------------- 共用：翻译调用的判定与「键被引用」的证据 ---------------- */

interface I18nAdapterData {
  fn?: string
  hook?: string
  /** 项目**声明**要支持的语言。语言集合本身是从磁盘扫出来的，这里只用于"声明⇄事实"对账（C07） */
  languages?: string[]
}

/** i18n 适配器里登记的函数名 / hook 名（适配器是数据，规则只读它） */
function i18nAdapterData(ctx: RuleContext): I18nAdapterData {
  return (Object.values(ctx.config.adapters).find((item) => item.facet === 'i18n') ??
    {}) as I18nAdapterData
}

/** 是不是翻译调用：`t(…)` / `i18n.t(…)`（适配器只登记一个函数名，允许带对象前缀） */
const isTranslationCallee = (callee: string, fn: string): boolean =>
  callee === fn || callee.endsWith(`.${fn}`)

/**
 * 文件级命名空间提示：`const { t } = useTranslation('nav')` 之后 `t('crews')` 指的是 `nav.crews`。
 * 不做作用域分析（那要绑定解析），按**文件**取第一个 hook 调用的字面量参数 —— 一个文件里
 * 换命名空间的写法在正常代码里几乎不存在，误判风险远小于"整片键被当成不存在"。
 */
function namespaceHints(ctx: RuleContext, hook: string): Map<string, string> {
  const hints = new Map<string, string>()
  for (const record of ctx.records) {
    const facts = ctx.facts.get(record.rel)
    if (!facts) continue
    for (const call of facts.calls) {
      if (call.callee !== hook && !call.callee.endsWith(`.${hook}`)) continue
      if (call.stringArg) hints.set(record.rel, call.stringArg)
    }
  }
  return hints
}

/** 一个调用点上的键候选：`ns:key`（i18next 显式命名空间）与命名空间式调用都要能对上 */
function keyCandidates(raw: string, namespaceHint: string | undefined): string[] {
  const out: string[] = []
  const colon = raw.indexOf(':')
  if (colon > 0) out.push(`${raw.slice(0, colon)}.${raw.slice(colon + 1)}`)
  out.push(raw)
  // i18next 的默认命名空间叫 translation；它不是分片文件名，不参与拼接
  if (namespaceHint && namespaceHint !== 'translation') out.push(`${namespaceHint}.${raw}`)
  return out
}

/**
 * i18next 的**复数后缀**（v21 的 CLDR 分类 + v3 的 `_plural`）。
 *
 * 为什么三条规则都要认它：i18next 查的是 `count_one` / `count_other` 这类键，而代码里写的是
 * **基键** `t('orders.count', { count })`。不认的话：C02 会说"键不存在"，C03 会说"两门语言键不一致"
 * （英文有 `_one`、中文只有 `_other` —— 这**本来就该**不一样），C06 会把每个复数变体都当死键。
 * 于是"写不出复数"成了这套规则逼出来的结果（R-104）。
 */
const PLURAL_SUFFIXES = ['_zero', '_one', '_two', '_few', '_many', '_other', '_plural'] as const

/** 去掉复数后缀得到**基键**：`orders.count_one` → `orders.count` */
const baseKeyOf = (key: string): string => {
  for (const suffix of PLURAL_SUFFIXES) {
    if (key.endsWith(suffix)) return key.slice(0, -suffix.length)
  }
  return key
}

/** 键"存在"的复数感知判定：本身在，或它的某个复数变体在（C02 用） */
const knownWithPlurals = (known: Set<string>, key: string): boolean =>
  known.has(key) || PLURAL_SUFFIXES.some((suffix) => known.has(`${key}${suffix}`))

/* ---------------- C02 每个 t() 的键必须存在 ---------------- */

export const keysExist: Rule = {
  id: 'C02',
  domain: 'copy',
  level: 'L3',
  severity: 'error',
  title: 't() 的键必须存在',
  requires: ['i18n.resourceDir'],
  hint: '键拼错时界面直接把键名显示给用户；补进 locales，或改回正确的键',
  run: (ctx) => {
    const index = ctx.i18n
    if (!index || index.files.length === 0) return []
    const adapter = i18nAdapterData(ctx)
    const fn = adapter.fn ?? 't'
    const hints = namespaceHints(ctx, adapter.hook ?? 'useTranslation')
    // 键集合取**全部语言的并集**：只缺某一门语言是 C03 的活（它按并集逐语言比对），两个域不重复报同一件事
    const known = new Set(index.files.flatMap((file) => file.keys.map((key) => key.path)))
    const out: Finding[] = []
    for (const record of ctx.records) {
      // locales 自己不是调用点：资源文件里的字面量是**值**，不是对键的引用
      if (record.rel.startsWith(`${index.resourceDir}/`)) continue
      const facts = ctx.facts.get(record.rel)
      if (!facts) continue
      for (const call of facts.calls) {
        if (!isTranslationCallee(call.callee, fn)) continue
        // 动态键（`t(`ns.${x}`)`）不做求值，只按前缀放行；没有字面量参数的调用无法判定
        if (!call.stringArg) continue
        const hit = keyCandidates(call.stringArg, hints.get(record.rel)).some((key) =>
          knownWithPlurals(known, key),
        )
        if (hit) continue
        out.push(finding('C02', record.rel, call, `文案键不存在：${call.stringArg}`))
      }
    }
    return out
  },
}

/* ---------------- C06 无死键 ---------------- */

export const noDeadKeys: Rule = {
  id: 'C06',
  domain: 'copy',
  level: 'L3',
  severity: 'warn',
  title: '无死键',
  requires: ['i18n.resourceDir'],
  hint: '没人引用的键会一直沉在资源里，改文案时也看不出来它已经下线；确认不用就删掉，别留在"以后可能用"',
  run: (ctx) => {
    const index = ctx.i18n
    if (!index || index.files.length === 0) return []
    const adapter = i18nAdapterData(ctx)
    const fn = adapter.fn ?? 't'
    const hints = namespaceHints(ctx, adapter.hook ?? 'useTranslation')
    const used = new Set<string>()
    const prefixes: string[] = []
    for (const record of ctx.records) {
      if (record.rel.startsWith(`${index.resourceDir}/`)) continue
      const facts = ctx.facts.get(record.rel)
      if (!facts) continue
      // 1) 与键同值的**任何**字面量都算引用：`labelKey: 'common.theme.dark'` 这类常量表是现实写法，
      //    只认 t() 的直接参数会把它们全判成死键（这也是不做绑定解析的代价，靠这条兜住）
      for (const item of facts.strings) used.add(item.value)
      for (const call of facts.calls) {
        if (!isTranslationCallee(call.callee, fn)) continue
        if (call.stringArg) {
          for (const key of keyCandidates(call.stringArg, hints.get(record.rel))) used.add(key)
        }
        // 2) 动态键（模板串 / 字符串拼接）按静态前缀放行：`t(`nav.${x}`)` 之后 nav.* 不算死
        if (call.keyPrefix) prefixes.push(call.keyPrefix)
      }
    }
    /**
     * 3) 项目声明的**运行时拼键前缀**（R-178）：`refusalKeys(CODES, 'account.refusal')`
     *    这类 helper 在运行时拼出完整键，静态扫不到。前缀由 `copy({ keyPrefixes })`
     *    （或手写在 `params.keyPrefixes`）声明；自动补 `.`，非字符串忽略。
     */
    const configuredPrefixes = ctx.config.params?.keyPrefixes
    if (Array.isArray(configuredPrefixes)) {
      for (const entry of configuredPrefixes) {
        if (typeof entry !== 'string') continue
        const prefix = entry.trim()
        if (prefix === '') continue
        prefixes.push(/[.:]$/.test(prefix) ? prefix : `${prefix}.`)
      }
    }
    const out: Finding[] = []
    for (const file of index.files) {
      if (file.isEntry) continue // 聚合入口自己的键没有意义（见 i18n.ts 的说明）
      for (const key of file.keys) {
        // 复数变体由**基键**的使用点亮：`t('orders.count')` 用到了 `count_one` / `count_other`
        if (used.has(key.path) || used.has(baseKeyOf(key.path))) continue
        if (prefixes.some((prefix) => key.path.startsWith(prefix))) continue
        out.push(finding('C06', file.rel, key, `死键：${key.path}`))
      }
    }
    return out
  },
}

/* ---------------- C07 声明了 i18n：资源与声明都要属实 ---------------- */

/**
 * 声明了 i18n 能力（`copy()`），但 `resourceDir` 下一个文案文件都没有 → 整片 C 域等于没跑。
 *
 * 为什么必须报：能力协商只保证「**没声明**就不注册」；声明了却没有任何对应事实时，
 * C02–C06 会安静地遍历空集合，门禁显示"通过" —— 这正是「以为在跑、其实没跑」。
 * 同族的设计是 P08（登记库必须真的被用），但它按 docs/DESIGN.md §4.9 委派给了 knip，
 * 所以 i18n 这一面由 C 域自己把洞补上。
 */
export const i18nResourcesExist: Rule = {
  id: 'C07',
  domain: 'copy',
  level: 'L1',
  severity: 'warn',
  title: '声明了 i18n 就必须真有文案资源',
  requires: ['i18n.resourceDir'],
  hint: '确认 copy() 里的 resourceDir 与 languages 写对了；项目确实不用 i18n 就把 copy() 预设去掉（去掉后 C 域会进 skipped 明列）',
  run: (ctx) => {
    const index = ctx.i18n
    if (!index) return []
    // ① 一条资源都没有：C 域这几条规则等于没跑（最容易发生的假绿）
    if (index.files.length === 0) {
      return [
        finding(
          'C07',
          index.resourceDir,
          1,
          `声明了 i18n（resourceDir=${index.resourceDir}），但一个文案文件都没有：C 域这几条规则等于没跑`,
        ),
      ]
    }
    /**
     * ② **声明的语言必须有资源**（声明 ⇄ 事实，与 D21 / P11 同一个形状）。
     *
     * `copy({ languages })` 以前没人读：语言集合是从磁盘扫出来的，所以"声明了 en 却没有 en/ 目录"
     * 完全无声 —— 而缺的那门语言在界面上会直接显示键名。这条把它变成后果。
     * 只报"零资源"的语言：部分缺键由 C03（多语言同构）在扫描到的语言之间判，避免同一件事报两遍。
     */
    const declared = i18nAdapterData(ctx).languages
    if (!Array.isArray(declared)) return []
    const discovered = new Set(index.languages)
    return declared
      .filter((language) => !discovered.has(language))
      .map((language) =>
        finding(
          'C07',
          index.resourceDir,
          1,
          `声明了语言 ${language}，但 ${index.resourceDir} 下没有任何它的文案文件（那门语言会直接显示键名）`,
        ),
      )
  },
}

/* ---------------- C01 裸文案（JSX 里写死） ---------------- */

/** 面向用户的属性名：写死在这些属性上的字符串就是文案 */
const USER_FACING_PROPS = new Set(['title', 'placeholder', 'alt', 'aria-label', 'label'])

/** 看起来像"人话"：含中文、或含空格的多个词；URL / 类名 / 单 token / 纯数字都不算 */
const looksLikeCopy = (value: string): boolean => {
  const text = value.trim()
  if (text === '') return false
  if (/^(?:https?:\/\/|\/|#|\.)/.test(text)) return false
  if (/^[\w.:@/-]+$/.test(text)) return false
  if (/[\u4e00-\u9fa5]/.test(text)) return true
  return /\s/.test(text) && /[A-Za-z]/.test(text)
}

/**
 * 判据（**声明了 i18n 才判**）：JSX 文本与面向用户的属性上出现"人话"，而它不在 `t(...)` 调用里。
 *
 * 为什么收回本体（原委派给 `eslint-plugin-i18next` 的 `no-literal-string`）：
 * 插件要装 + 要逐条维护 `ignore` 白名单，而"这句文案有没有走 `t()`"我们**本来就知道**
 * —— `facts.calls[].stringArg` 就是 `t('…')` 里的键。所以判定更准、也不用宿主维护第二份清单。
 *
 * 误伤控制在四处：① 只认 JSX 文本节点与那五个面向用户的属性；② 组件库调用里的字符串实参与对象实参
 * 里的文案（如 `message.success('保存')` / `notification.open({ message: '保存' })`）—— 名单来自
 * **项目声明的 `copy({ messageApis, messageProps })`**，没声明就用**组件库适配器**给的默认
 * （`uiKit(antdKit())` 自带 antd 的那份）；③ 只认"人话"（中文 / 多词）；
 * ④ `t(...)` 里的键与 URL / 类名 / 单 token 全部放过。命中给 **warn**（不是"必须改"）。
 */
/**
 * 文案位名单：**项目声明优先**，否则用组件库适配器给的默认。
 *
 * 分工：`message.success` / `notification.open` 是**库的事实**（antd 自己的 API）→ 放 `antdKit()`，
 * 换库只换适配器；**项目自己的封装**（`appToast.success`、自家 `notify()`）是项目事实 → 由
 * `copy({ messageApis })` 声明。`params` 里**有**这个键（哪怕空数组）就是"项目说了算"，空数组 = 关掉这一半。
 */
function messageListsOf(ctx: RuleContext): { apis: string[]; props: string[] } {
  const adapter = Object.values(ctx.config.adapters ?? {}).find(
    (item) => item.facet === 'ui-kit',
  ) as { messageApis?: string[]; messageProps?: string[] } | undefined
  const projectApis = ctx.config.params.messageApis as string[] | undefined
  const projectProps = ctx.config.params.messageProps as string[] | undefined
  return {
    apis: projectApis ?? adapter?.messageApis ?? [],
    props: projectProps ?? adapter?.messageProps ?? [],
  }
}

export const bareCopy: Rule = {
  id: 'C01',
  domain: 'copy',
  requires: ['i18n.resourceDir'],
  level: 'L2',
  severity: 'warn',
  title: '裸文案',
  hint: '界面文案走 t() 并登记进资源；写死在 JSX 里这句永远翻译不了',
  run: (ctx) => {
    const out: Finding[] = []
    for (const record of ctx.records) {
      if (record.role === 'test' || /\.(test|spec)\./.test(record.rel)) continue
      // 资源目录本身放的就是文案（键值对）—— 那不是"裸文案"，是文案的家
      if (record.rel.startsWith(`${ctx.i18n?.resourceDir ?? ''}/`)) continue
      const facts = ctx.facts.get(record.rel)
      if (!facts) continue
      // `t('key')` 里已经登记过的键：同一行出现同值的调用实参就放过
      const translated = new Set(facts.calls.map((call) => `${call.line}:${call.stringArg ?? ''}`))
      // 另一半：组件库调用里的文案（`message.success('保存')`）—— 只要项目声明了这些 API
      const { apis: messageApis, props: messageProps } = messageListsOf(ctx)
      if (messageApis.length > 0) {
        for (const call of facts.calls) {
          const hit = messageApis.find(
            (api) => call.callee === api || call.callee.endsWith(`.${api}`),
          )
          if (!hit || call.stringArg === undefined || !looksLikeCopy(call.stringArg)) continue
          out.push(
            finding(
              'C01',
              record.rel,
              call,
              `裸文案：${call.callee}(${JSON.stringify(call.stringArg)})`,
              '改成 t(...) 并登记进资源；确实不该翻译就用 overrides.exceptions 写一条窄例外（rule: C01）',
            ),
          )
        }
      }

      // 第三种形态：**对象实参里的文案**（`notification.open({ message: '保存' })`）——
      // 字符串靠 `prop`（对象键）与 `inCall`（外层调用名）两条事实认出来
      if (messageApis.length > 0 && messageProps.length > 0) {
        for (const text of facts.strings) {
          if (text.prop === null || text.inCall === undefined) continue
          if (!messageProps.includes(text.prop)) continue
          if (!messageApis.some((api) => text.inCall === api || text.inCall?.endsWith(`.${api}`))) {
            continue
          }
          if (!looksLikeCopy(text.value)) continue
          out.push(
            finding(
              'C01',
              record.rel,
              text,
              `裸文案：${text.inCall}({ ${text.prop}: ${JSON.stringify(text.value)} })`,
              '改成 t(...) 并登记进资源；确实不该翻译就用 overrides.exceptions 写一条窄例外（rule: C01）',
            ),
          )
        }
      }
      for (const text of facts.strings) {
        if (translated.has(`${text.line}:${text.value}`)) continue
        // JSX 文本节点：事实模型已收（`context === 'jsx'`），`looksLikeCopy` 再筛掉类名 / 单 token
        const inJsxText = text.prop === null && text.context === 'jsx'
        // R-179：只有 **JSX 属性** 是文案位；对象字面量里的 `title:` 是数据，不是界面文案
        const inUserFacingProp =
          text.context === 'jsx-attr' && text.prop !== null && USER_FACING_PROPS.has(text.prop)
        if (!inJsxText && !inUserFacingProp) continue
        if (!looksLikeCopy(text.value)) continue
        out.push(
          finding(
            'C01',
            record.rel,
            text,
            `裸文案：${inUserFacingProp ? `${text.prop}="${text.value}"` : text.value}`,
            '改成 t(...) 并登记进资源；确实不该翻译（品牌名 / 代码片段）就用 overrides.exceptions 写一条窄例外（rule: C01）',
          ),
        )
      }
    }
    return out
  },
}

export const copyRules: Rule[] = [
  // C01 裸文案：0.4.0 收回本体（原先委派 eslint-plugin-i18next —— 要装插件 + 维护 ignore 白名单，
  // 而"这句走没走 t()"我们本来就从 facts.calls[].stringArg 知道）
  bareCopy,
  keysExist,
  languageParity,
  oneNamespacePerFile,
  shardsAggregated,
  noDeadKeys,
  i18nResourcesExist,
]
