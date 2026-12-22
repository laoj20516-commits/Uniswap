import {
  Kind,
  parse,
  print,
  visit,
  type ASTNode,
  type DefinitionNode,
  type DocumentNode,
  type FragmentDefinitionNode,
  type OperationDefinitionNode,
} from 'graphql'

function collectFragmentSpreadNames(node: ASTNode, names: Set<string>): void {
  visit(node, {
    FragmentSpread(fragmentSpread) {
      names.add(fragmentSpread.name.value)
    },
  })
}

/**
 * Build a minimal GraphQL document containing one named operation and its transitive fragment deps.
 * Upstream gateways validate the entire posted document; multi-operation mirror files must be sliced.
 */
export function extractGraphqlOperationDocument(source: string, operationName: string): string {
  if (!/^\w+$/.test(operationName)) {
    throw new Error(`extractGraphqlOperationDocument: invalid operationName ${operationName}`)
  }

  const doc: DocumentNode = parse(source)
  const fragments = new Map<string, FragmentDefinitionNode>()
  let operation: OperationDefinitionNode | undefined

  for (const def of doc.definitions) {
    if (def.kind === Kind.FRAGMENT_DEFINITION) {
      fragments.set(def.name.value, def)
    } else if (def.kind === Kind.OPERATION_DEFINITION && def.name?.value === operationName) {
      operation = def
    }
  }

  if (!operation) {
    throw new Error(`extractGraphqlOperationDocument: operation not found: ${operationName}`)
  }

  const needed = new Set<string>()
  const queue: string[] = []

  const enqueueSpreads = (root: ASTNode) => {
    const found = new Set<string>()
    collectFragmentSpreadNames(root, found)
    for (const name of found) {
      if (!needed.has(name) && fragments.has(name)) {
        needed.add(name)
        queue.push(name)
      }
    }
  }

  enqueueSpreads(operation)
  while (queue.length > 0) {
    const name = queue.shift()!
    const fragment = fragments.get(name)
    if (fragment) {
      enqueueSpreads(fragment)
    }
  }

  const definitions: DefinitionNode[] = []
  for (const def of doc.definitions) {
    if (def.kind === Kind.FRAGMENT_DEFINITION && needed.has(def.name.value)) {
      definitions.push(def)
    }
  }
  definitions.push(operation)

  return print({ kind: Kind.DOCUMENT, definitions })
}
