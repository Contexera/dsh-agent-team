import ts from 'typescript'

const STRIPPED_SPEC_PROPERTIES = new Set(['jsonSchema', 'description', 'sourceLocation'])

function propertyIdentifierName(name) {
  if (ts.isIdentifier(name)) return name.text
  if (ts.isStringLiteral(name)) return name.text
  return undefined
}

function isCreateTypertRemoteInfoCall(node) {
  return ts.isCallExpression(node)
    && ts.isIdentifier(node.expression)
    && node.expression.text === 'createTypertRemoteInfo'
    && node.arguments.length >= 1
}

function isZodDescribeCall(node) {
  return ts.isCallExpression(node)
    && ts.isPropertyAccessExpression(node.expression)
    && node.expression.name.text === 'describe'
    && node.arguments.length === 1
}

/**
 * Strip LLM-only JSON Schema projections, JSDoc descriptions, and source
 * locations from the browser copy of the generated Remote module while keeping
 * every normal, strict, and result Zod validator intact.
 */
export function slimBrowserRemoteSource(source, fileName = 'typert.remote-client.js') {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  let foundSpecCall = false

  const transformer = context => {
    const { factory } = context

    function stripSpecMetadata(node) {
      if (ts.isObjectLiteralExpression(node)) {
        const kept = []
        for (const prop of node.properties) {
          if (ts.isPropertyAssignment(prop)) {
            const key = propertyIdentifierName(prop.name)
            if (key !== undefined && STRIPPED_SPEC_PROPERTIES.has(key)) continue
          }
          kept.push(ts.visitNode(prop, stripSpecMetadata))
        }
        return factory.updateObjectLiteralExpression(node, kept)
      }
      return ts.visitEachChild(node, stripSpecMetadata, context)
    }

    function visit(node) {
      if (isZodDescribeCall(node)) {
        return ts.visitNode(node.expression.expression, visit)
      }
      if (isCreateTypertRemoteInfoCall(node)) {
        foundSpecCall = true
        const [specArg, ...restArgs] = node.arguments
        const nextSpec = ts.visitNode(specArg, stripSpecMetadata)
        const nextRest = restArgs.map(arg => ts.visitNode(arg, visit))
        return factory.updateCallExpression(node, node.expression, node.typeArguments, [nextSpec, ...nextRest])
      }
      if ((ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
        && /[\r\n]/.test(node.rawText ?? node.text)) {
        throw new Error(`slimBrowserRemoteSource: multiline template literal in ${fileName} cannot be stripped safely`)
      }
      return ts.visitEachChild(node, visit, context)
    }

    return root => ts.visitNode(root, visit)
  }

  const transformed = ts.transform(sourceFile, [transformer])
  try {
    if (!foundSpecCall) {
      throw new Error(`slimBrowserRemoteSource: expected createTypertRemoteInfo(...) call in ${fileName}`)
    }
    const printer = ts.createPrinter({ removeComments: true })
    return printer.printFile(transformed.transformed[0]).replace(/^[ ]+/gm, '')
  } finally {
    transformed.dispose()
  }
}
