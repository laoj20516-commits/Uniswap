# GraphQL AST（抽象语法树）解析说明

## 什么是 AST？

**AST（Abstract Syntax Tree，抽象语法树）** 是源代码的树状结构表示。它将代码解析成由节点（Node）组成的树，每个节点代表代码中的一个语法元素。

## GraphQL AST 示例

### 示例 1：简单的 GraphQL 查询

```graphql
query {
  token {
    id
    symbol
    name
  }
}
```

这个查询被解析成 AST 后，结构如下：

```
Document (根节点)
└── OperationDefinition (查询操作)
    └── SelectionSet (选择集)
        └── Field (字段: token)
            └── SelectionSet (选择集)
                ├── Field (字段: id)
                ├── Field (字段: symbol)
                └── Field (字段: name)
```

### 示例 2：带参数的查询

```graphql
query V3Pool($chain: Chain!, $address: String!) {
  v3Pool(chain: $chain, address: $address) {
    id
    token0 {
      symbol
    }
  }
}
```

AST 结构：

```
Document
└── OperationDefinition
    ├── Name: "V3Pool"
    ├── VariableDefinitions (变量定义)
    │   ├── Variable: $chain (类型: Chain!)
    │   └── Variable: $address (类型: String!)
    └── SelectionSet
        └── Field: v3Pool
            ├── Arguments (参数)
            │   ├── Argument: chain = $chain
            │   └── Argument: address = $address
            └── SelectionSet
                ├── Field: id
                └── Field: token0
                    └── SelectionSet
                        └── Field: symbol
```

## AST 节点类型

在 GraphQL 中，常见的 AST 节点类型包括：

### 1. DocumentNode（文档节点）

- **作用**：表示整个 GraphQL 文档的根节点
- **包含**：一个或多个 OperationDefinition 或 FragmentDefinition

```typescript
interface DocumentNode {
  kind: 'Document'
  definitions: Array<OperationDefinitionNode | FragmentDefinitionNode>
}
```

### 2. OperationDefinitionNode（操作定义节点）

- **作用**：表示查询（query）、变更（mutation）或订阅（subscription）
- **包含**：操作名称、变量定义、选择集

```typescript
interface OperationDefinitionNode {
  kind: 'OperationDefinition'
  operation: 'query' | 'mutation' | 'subscription'
  name?: NameNode
  variableDefinitions?: VariableDefinitionNode[]
  selectionSet: SelectionSetNode
}
```

### 3. FieldNode（字段节点）

- **作用**：表示查询中的一个字段
- **包含**：字段名、别名、参数、选择集（如果是对象类型）

```typescript
interface FieldNode {
  kind: 'Field'
  name: NameNode              // 字段名，如 "token"
  alias?: NameNode            // 别名，如 "volume24H: volume(...)"
  arguments?: ArgumentNode[]  // 参数，如 "chain: ETHEREUM"
  selectionSet?: SelectionSetNode  // 嵌套字段的选择集
}
```

### 4. SelectionSetNode（选择集节点）

- **作用**：表示一组字段选择
- **包含**：一个或多个 SelectionNode（Field、FragmentSpread、InlineFragment）

```typescript
interface SelectionSetNode {
  kind: 'SelectionSet'
  selections: SelectionNode[]
}
```

### 5. FragmentDefinitionNode（片段定义节点）

- **作用**：定义可重用的字段集合
- **包含**：片段名、类型条件、选择集

```typescript
interface FragmentDefinitionNode {
  kind: 'FragmentDefinition'
  name: NameNode
  typeCondition: NamedTypeNode  // 如 "on Token"
  selectionSet: SelectionSetNode
}
```

## 在代码中的使用

### 1. 解析 GraphQL 文件为 AST

```typescript
import { parse } from 'graphql'

// 读取 GraphQL 文件内容
const content = fs.readFileSync('query.graphql', 'utf-8')

// 解析为 AST
const document: DocumentNode = parse(content)
// document 现在是一个 DocumentNode，包含整个查询的树状结构
```

### 2. 遍历 AST 节点

```typescript
import { visit } from 'graphql'

visit(document, {
  // 访问每个操作定义（query、mutation）
  OperationDefinition(node) {
    console.log('操作类型:', node.operation)  // 'query'
    console.log('操作名称:', node.name?.value)  // 'V3Pool'
    
    // node.selectionSet 是 SelectionSetNode
    // node.selectionSet.selections 是 SelectionNode[]
  },
  
  // 访问每个字段
  Field(node) {
    console.log('字段名:', node.name.value)  // 'v3Pool', 'id', 'token0'
    console.log('别名:', node.alias?.value)  // 如果有别名
    
    // 如果有嵌套字段
    if (node.selectionSet) {
      // node.selectionSet.selections 包含嵌套的字段
    }
  },
  
  // 访问片段定义
  FragmentDefinition(node) {
    console.log('片段名:', node.name.value)
    console.log('类型条件:', node.typeCondition.name.value)  // 'Token'
  }
})
```

### 3. 从 AST 提取字段（我们的代码）

```typescript
function extractFieldsFromSelectionSet(
  selectionSet: SelectionSetNode,  // AST 节点
  parentPath: string[] = [],
  fragments: Map<string, FragmentDefinition> = new Map(),
  schemaMap: SchemaFieldMap = new Map(),
  parentTypeName: string = 'Token'
): FieldPath[] {
  const fields: FieldPath[] = []

  // selectionSet.selections 是 SelectionNode[] 数组
  for (const selection of selectionSet.selections) {
    if (selection.kind === 'Field') {
      // selection 是 FieldNode
      const fieldNode = selection as FieldNode
      
      // 获取字段名
      const fieldName = fieldNode.name.value  // 如 "token"
      const alias = fieldNode.alias?.value    // 如 "volume24H"
      
      // 构建字段路径
      const fieldPath = [...parentPath, alias || fieldName]
      
      // 如果有嵌套字段，递归处理
      if (fieldNode.selectionSet) {
        // fieldNode.selectionSet 是 SelectionSetNode
        const nestedFields = extractFieldsFromSelectionSet(
          fieldNode.selectionSet,  // 嵌套的选择集
          fieldPath,
          fragments,
          schemaMap,
          nestedTypeName
        )
        fields.push(...nestedFields)
      }
    }
  }

  return fields
}
```

## 实际例子：解析查询

### 输入（GraphQL 查询）

```graphql
query TokenWeb($chain: Chain!, $address: String!) {
  token(chain: $chain, address: $address) {
    id
    symbol
    market(currency: USD) {
      price {
        value
      }
    }
  }
}
```

### AST 结构（简化表示）

```
Document
└── OperationDefinition
    ├── operation: "query"
    ├── name: "TokenWeb"
    ├── variableDefinitions: [
    │     { name: "chain", type: "Chain!" },
    │     { name: "address", type: "String!" }
    │   ]
    └── selectionSet: {
        selections: [
          Field {
            name: "token"
            arguments: [
              { name: "chain", value: Variable("chain") },
              { name: "address", value: Variable("address") }
            ]
            selectionSet: {
              selections: [
                Field { name: "id" },
                Field { name: "symbol" },
                Field {
                  name: "market"
                  arguments: [
                    { name: "currency", value: Enum("USD") }
                  ]
                  selectionSet: {
                    selections: [
                      Field {
                        name: "price"
                        selectionSet: {
                          selections: [
                            Field { name: "value" }
                          ]
                        }
                      }
                    ]
                  }
                }
              ]
            }
          }
        ]
      }
```

### 提取的字段路径

```typescript
[
  { path: ['token', 'id'], type: 'ID!', isRequired: true },
  { path: ['token', 'symbol'], type: 'String', isRequired: false },
  { path: ['token', 'market', 'price', 'value'], type: 'Float', isRequired: false }
]
```

## 为什么使用 AST？

### 1. **结构化表示**

- 将文本查询转换为结构化的树，便于程序处理
- 每个节点都有明确的类型和属性

### 2. **易于遍历**

- 可以递归遍历树结构
- 可以访问任意深度的嵌套字段

### 3. **提取信息**

- 可以提取字段名、参数、别名等信息
- 可以处理 Fragment、变量等复杂结构

### 4. **验证和转换**

- 可以验证查询结构是否正确
- 可以转换查询格式（如添加字段、修改参数）

## 在我们的项目中的应用

### 验证脚本中的使用

```typescript
// 1. 解析 GraphQL 文件为 AST
const document = parse(content)  // DocumentNode

// 2. 遍历 AST，提取查询和片段
visit(document, {
  OperationDefinition(node) {
    // node.selectionSet 是 SelectionSetNode
    // 提取字段
    const fields = extractFieldsFromSelectionSet(
      node.selectionSet,  // AST 节点
      [],
      fragments,
      schemaMap,
      returnTypeName
    )
  }
})
```

### Resolver 中的使用（通过 GraphQLResolveInfo）

```typescript
// GraphQLResolveInfo 内部包含 AST 信息
market: async (
  parent: TokenParent,
  args: MarketArgs,
  context: GraphQLContext,
  info: GraphQLResolveInfo  // 包含 AST 信息
) => {
  // info.fieldNodes[0] 是 FieldNode（AST 节点）
  // info.fieldNodes[0].selectionSet 是 SelectionSetNode
  // 可以提取请求的字段
  const fields = extractFieldsFromInfo(info)
}
```

## 总结

- **AST** = 将代码解析成树状结构
- **AST 节点** = 树中的每个元素（如 Field、SelectionSet）
- **AST 解析** = 将文本代码转换为 AST 的过程
- **遍历 AST** = 访问和处理树中的每个节点

在我们的项目中：

- **验证脚本**：解析 GraphQL 文件 → AST → 提取字段 → 验证数据源
- **Resolver**：接收查询 → GraphQLResolveInfo（包含 AST）→ 提取字段 → 优化查询
