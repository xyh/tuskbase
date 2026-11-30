# TypeScript General Code Style

## Scope

This document covers TypeScript-specific code writing style.

It builds on `general-code-style.md` and does not repeat language-agnostic rules such as code blocks, comments, main flow, early returns, or return statements. It does not define frontend component styling, product interaction, or runtime configuration.

## Naming

Use camelCase for JavaScript and TypeScript values.

Variables and functions use lower camelCase:

```ts
const workspaceId = "";
function createWorkspace() {}
```

Types, interfaces, and classes use PascalCase:

```ts
type User = {};
interface Workspace {}
class WorkspaceService {}
```

Constants that represent fixed global values may use upper snake case:

```ts
const DEFAULT_PORT = 3000;
```

## Files and Directories

Use camelCase for non-component file names:

```text
workspacePath.ts
apiEnvelope.ts
requestClient.ts
```

Use short lowercase names or camelCase for directories:

```text
user
workspace
apiClient
```

Directory names should stay short and clear. Avoid putting implementation details into directory names.

## Imports

Use project path aliases for cross-package imports.

Relative imports are fine inside the same package.

Avoid deep relative imports across package boundaries:

```ts
import { x } from "../../../somePackage";
```

## Types

Keep types close to the code they serve.

Stable models reused across modules can live in a shared types package. Types used only inside one package should stay inside that package instead of being promoted to a global location too early.

Prefer `interface` for object shapes.

Keep type definitions simple. Avoid type gymnastics. If a type becomes hard to read or requires advanced TypeScript tricks, simplify the code or use a narrow local `any` instead.

Use as few type constraints and language features as practical. Prefer contracts expressed through documentation and comments, with callers responsible for following them. Type gymnastics are prohibited; do not compose utilities such as `Required` and `Pick` merely to enforce required fields. When an existing model describes the input, reuse it directly or use `Partial<Model>` instead of duplicating its fields in another input type. Document required fields, null semantics, and automatically generated fields in method comments.

Do not write explicit nullish unions such as `string | undefined` or `string | null` by default. A plain type like `string` is allowed to represent a missing, omitted, or null value when the surrounding code may produce one.

Only spell out nullish values when the distinction is important to the business logic or API contract.

## Formatting

Keep function signatures and simple expressions on one line when they remain readable.

Only split parameters or chained expressions across lines when the line is clearly too long or the structure becomes hard to scan on one line.

## Error Strings

非接口场景中，以字符串表达的错误信息通常使用句子式大小写，仅首字母及专有名称按需大写，末尾不加句号，例如`Invalid code`。该约定不规定接口错误对象的结构或字段格式；已有协议或明确业务约定需要特殊格式时，可以例外。

## Result Handling

When a function returns data with `err`, destructure the result at the call site and handle `err` immediately.

Prefer destructuring because it removes the extra concept of a result wrapper, leaving fewer concepts for the reader to understand. If destructuring makes an expression too long or visually harder to read, choose the form that is easier to understand instead.

The call and its error handling belong to the same logical step. Do not store the whole result object unless the object itself is the business value being passed around.

Prefer:

```ts
// 查询user
const { user, err } = await getUserByUsername(username);
if (err) {
  return { err };
}
```

Avoid:

```ts
// 查询user
const userResult = await getUserByUsername(username);

// 处理错误
if (userResult.err) {
  return { err: userResult.err };
}
```
