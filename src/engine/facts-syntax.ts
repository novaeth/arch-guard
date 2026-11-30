/**
 * facts 提取用的**纯语法小工具**（从 `facts.ts` 拆出来：那一份同时顶到了 500 行文件上限
 * 与 300 行函数上限）。只依赖 TS AST，不碰事实模型。
 */
import ts from 'typescript'

import type { CommentFact } from './types.js'

/** 行列换算（提取与报告都用它） */
export const lineOf = (sf: ts.SourceFile, pos: number): number =>
  sf.getLineAndCharacterOfPosition(pos).line + 1

/** 行 + 列（都从 1 起）：事实带上列号，报告与 CI 注解才能精确定位 */
export const positionOf = (sf: ts.SourceFile, pos: number): { line: number; column: number } => {
  const at = sf.getLineAndCharacterOfPosition(pos)
  return { line: at.line + 1, column: at.character + 1 }
}

/**
 * 注释采集：用 TS scanner 走**全部**注释 trivia。
 *
 * 不用 `getLeading/TrailingCommentRanges` 逐节点采集 —— 那会漏掉空块里的注释
 * （`catch { /* 忽略 *\/ }`），而「空 catch 是否写明理由」（H05）正好依赖它。
 * scanner 不认识 JSX 文本，所以 JSX 文本里出现 `//` 会被误当注释：这是已知边界。
 */
export function collectComments(
  sf: ts.SourceFile,
  text: string,
  variant: ts.LanguageVariant,
): CommentFact[] {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, /* skipTrivia */ false, variant, text)
  const out: CommentFact[] = []
  /**
   * 模板字面量的**替换深度栈**（每个未闭合的 `${…}` 一项，值是当前花括号深度）。
   *
   * 为什么要手工跟踪：裸 `scan()` 在模板替换里扫到 `}` 只返回 CloseBrace，**不会**自动回到模板文本 ——
   * 之后 `/*` 就被当成块注释（实测：整份 .mjs 从 `@/modules/${unit}/*` 那行起被吃成一条注释）。
   * 要回到模板必须显式 `reScanTemplateToken`，而它只允许在 TemplateHead / TemplateMiddle / CloseBrace 上调。
   */
  const templates: number[] = []
  /** 上一个非 trivia token 能否结束表达式：决定 `/` 是除号还是正则开头 */
  let endsExpression = false
  const comment = (token: ts.SyntaxKind): void => {
    if (
      token !== ts.SyntaxKind.SingleLineCommentTrivia &&
      token !== ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      return
    }
    const pos = scanner.getTokenPos()
    const end = scanner.getTextPos()
    out.push({
      pos,
      end,
      line: lineOf(sf, pos),
      text: text.slice(pos, end),
      kind: token === ts.SyntaxKind.SingleLineCommentTrivia ? 'line' : 'block',
    })
  }
  let token = scanner.scan()
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.OpenBraceToken && templates.length > 0) {
      templates[templates.length - 1] = (templates[templates.length - 1] ?? 0) + 1
    } else if (token === ts.SyntaxKind.CloseBraceToken && templates.length > 0) {
      const top = templates.length - 1
      templates[top] = (templates[top] ?? 0) - 1
      if (templates[top] === 0) {
        token = scanner.reScanTemplateToken(/* isTaggedTemplate */ false)
        templates.pop()
        if (token === ts.SyntaxKind.TemplateMiddle) templates.push(1)
      }
    } else if (token === ts.SyntaxKind.TemplateHead) {
      templates.push(1)
    } else if (
      (token === ts.SyntaxKind.SlashToken || token === ts.SyntaxKind.SlashEqualsToken) &&
      !endsExpression
    ) {
      token = scanner.reScanSlashToken()
    }
    comment(token)
    if (token !== ts.SyntaxKind.WhitespaceTrivia && token !== ts.SyntaxKind.NewLineTrivia) {
      endsExpression = endsExpressionToken(token)
    }
    token = scanner.scan()
  }
  return out
}

/** 这些 token 之后 `/` 只能是除号：正则只可能出现在"表达式还没结束"的位置 */
function endsExpressionToken(token: ts.SyntaxKind): boolean {
  switch (token) {
    case ts.SyntaxKind.Identifier:
    case ts.SyntaxKind.PrivateIdentifier:
    case ts.SyntaxKind.NumericLiteral:
    case ts.SyntaxKind.BigIntLiteral:
    case ts.SyntaxKind.StringLiteral:
    case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
    case ts.SyntaxKind.TemplateTail:
    case ts.SyntaxKind.RegularExpressionLiteral:
    case ts.SyntaxKind.CloseParenToken:
    case ts.SyntaxKind.CloseBracketToken:
    case ts.SyntaxKind.CloseBraceToken:
    case ts.SyntaxKind.PlusPlusToken:
    case ts.SyntaxKind.MinusMinusToken:
    case ts.SyntaxKind.ThisKeyword:
    case ts.SyntaxKind.SuperKeyword:
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
    case ts.SyntaxKind.NullKeyword:
      return true
    default:
      return false
  }
}

/**
 * **代码行计数**（S16 的判据，R-164）：去掉空行与**整行注释**后的行数。
 *
 * 为什么不用 `text.split('\n').length`：那样注释与空行和代码一样吃体积预算，等于惩罚写文档 ——
 * 引擎 / 库代码的契约说明恰恰是最该留的部分。注释区间来自 `collectComments`（TS scanner，
 * 字符串里的 `//` 不会被误判）；行尾注释所在行仍算代码行（该行有代码）。
 */
export function countCodeLines(
  text: string,
  comments: ReadonlyArray<{ pos: number; end: number }>,
): number {
  // 注释区间替换成空格（保留换行）→ 纯注释行变成空行，再数非空行
  const parts: string[] = []
  let at = 0
  for (const { pos, end } of comments) {
    parts.push(text.slice(at, pos), text.slice(pos, end).replace(/[^\n]/g, ' '))
    at = end
  }
  parts.push(text.slice(at))
  return parts
    .join('')
    .split('\n')
    .filter((line) => line.trim() !== '').length
}

/**
 * 「最近属性名」的**透传容器**：数组 / 对象 / 括号 / 断言 / 展开 / 三元不改变它。
 *
 * 为什么要穿透：`useQuery({ queryKey: ['crews', id] })` 里那个字面量的直接父节点是**数组**，
 * 名字在爷爷那一层 —— 只看直接父节点的话 `StringFact.prop` 永远是 null，
 * 「缓存键唯一出处」（D22）这类规则就没法判。函数体 / 语句 / 调用实参都会**断开**透传
 * （`getKey(['a'])` 里的 `['a']` 不是 `queryKey` 的值）。
 */
export function carriesProp(node: ts.Node): boolean {
  return (
    ts.isArrayLiteralExpression(node) ||
    ts.isObjectLiteralExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isSpreadElement(node) ||
    ts.isConditionalExpression(node)
  )
}

/** 本级是属性 / JSX 属性时，它带给子树的属性名 */
export function declaredPropOf(node: ts.Node, sf: ts.SourceFile): string | null {
  if (ts.isPropertyAssignment(node)) return node.name.getText(sf)
  if (ts.isJsxAttribute(node)) return node.name.getText(sf)
  return null
}

export function stringContext(parent: ts.Node | undefined): string {
  if (!parent) return 'other'
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return 'module'
  if (ts.isCallExpression(parent)) return 'call-arg'
  if (ts.isJsxAttribute(parent)) return 'jsx-attr'
  if (ts.isPropertyAssignment(parent)) return 'property-value'
  if (ts.isElementAccessExpression(parent)) return 'element-access'
  return 'other'
}

export function containsJsx(node: ts.Node): boolean {
  let found = false
  const visit = (n: ts.Node): void => {
    if (found) return
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) {
      found = true
      return
    }
    ts.forEachChild(n, visit)
  }
  visit(node)
  return found
}
