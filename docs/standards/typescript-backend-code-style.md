# Backend Code Style

## Scope

This document covers backend business code structure and shared Endpoint code conventions.

It does not define frontend code style, database design, product-specific API contracts, or product models.

## File-Level Comments

Do not add a file-level comment by default. Add one only when the file needs contextual information that cannot be expressed clearly by its name and code structure.

A file-level comment must:

- Appear before all imports.
- Use a formal `/** ... */` comment block instead of a temporary single-line comment.
- State the file responsibility in the first paragraph.
- Place background information in a separate paragraph with a clear label when needed.
- Use the `YYYY-MM-DD` format for dates.
- Use complete, factual sentences. Avoid temporary wording such as “keep for now” or “review later”.

Example:

```ts
/**
 * User创建Endpoint。
 *
 * 依赖状态：
 * 2026-08-19完成项目内依赖检查，未发现调用方。基于兼容性考虑继续保留。
 */
```

## Main Flow

Backend service methods should make the main flow easy to scan.

A reader should be able to read the top-level method and understand the business steps before opening helper methods.

Prefer a main method shaped like a short procedure:

```ts
// 校验输入
if (!cwd) return { err: "missing cwd" };

// 准备模型运行时
const { runtime, err } = await AgentService.createRuntime(config);
if (err) return { err };

// 创建session
const session = await AgentService.createSession(runtime);

// 执行任务
const result = await AgentService.runPrompt(session, prompt);

// 返回
return result;
```

Avoid making the main method hide every meaningful decision behind one vague helper.

## Function Formatting

Function signatures should keep parameter wrapping and return type wrapping consistent.

When a function's parameters are split across multiple lines, and the return type is an object inside `Promise`, split the return object's fields across multiple lines as well:

```ts
public static async consume(
  projectUuid: string,
  userUuid: string,
  sessionUuid: string,
): Promise<{
  err?: string;
}> {
```

When the parameter list stays on one line, a short return object may also stay on one line.

## Function Logic Expression

Service主干函数应该用“函数逻辑表达法”来写。

它表达的是这个函数在业务上一步一步调用了哪些能力，而不是把每一步内部细节都摊开。

例如Agent会话启动函数可以写成：

```text
1. 校验参数
2. 根据projectUuid获取Project
3. 使用SessionBaseService创建一个新的Session
4. 使用Session信息创建SessionManager
5. 使用runConfig创建模型运行环境
6. 使用SessionManager和模型运行环境创建AgentSession
7. 把用户消息发送给AgentSession执行
8. 返回sessionUuid和执行结果
```

主干函数里的每一步应该尽量对应一个清晰的业务动作或Service能力。不要把它写成“处理数据”“准备上下文”这种过宽的说法，也不要把底层字段、路径拼接、SDK细节塞进主干描述。

## Helper Methods

Extract a helper method when a block has a clear business meaning or when keeping it inline would make the main flow hard to read.

A helper method should represent one understandable step. Its name should explain the step, not the implementation detail.

Prefer:

```ts
// 准备模型运行时
const { runtime, err } = await AgentService.createModelRuntime(runConfig);
```

Avoid:

```ts
// 处理
const result = await AgentService.handle(runConfig);
```

## Abstraction Depth

Avoid single-line deep abstraction chains.

If a main method calls `A`, and `A` only calls `B`, and `B` only calls `C`, the code becomes hard to follow. This usually means the extraction is hiding logic instead of clarifying it.

Prefer shallow helper structure:

```text
run
  -> createModelRuntime
  -> createSession
  -> runPrompt
```

Avoid unnecessary vertical depth:

```text
run
  -> createModelRuntime
      -> createModelRegistry
          -> registerProvider
```

Depth is acceptable only when each level introduces a real domain boundary.

## Parallel Steps

If a helper method is still complex, split it into several sibling steps instead of building a long chain of nested helpers.

Prefer:

```text
createModelRuntime
  -> loadModelProvider
  -> createAuthStorage
  -> createRegistry
  -> resolveModel
```

Avoid:

```text
createModelRuntime
  -> createRegistry
      -> loadProvider
          -> resolveModel
```

The reader should not need to keep opening one more function to understand the same logical step.

## Service Boundaries

When helper logic becomes independently meaningful, consider promoting it to a separate service instead of adding more private methods.

For example, model-provider-to-runtime conversion may start inside an agent service. If it grows to include provider validation, credential resolution, model metadata, and multiple engine formats, it should become its own service.

Do not create a new service only because a block is long. Create it when the concept has its own responsibility and stable callers.

## Service Code Shape

A service package must expose business capabilities through a clearly named service class. Service methods should use the project's static service style.

```ts
export class CommerceService {
  public static async redeemRedemptionCode(...) {
    // ...
  }
}
```

Do not export a naked business function from a service package:

```ts
export async function redeemRedemptionCode(...) {
  // ...
}
```

Helper logic that only implements one service should be a named and commented private static method on that service class. An independently reusable pure utility belongs in an appropriate utility package, not as an unrelated function beside a service class.

## Service Naming

A service class name must begin with its owning domain name and end with `Service`.

Prefer:

```text
CommerceService
RedemptionCodeBatchService
EntitlementProductConfigService
```

Avoid reversing the domain and qualifier or naming a service after a page or temporary product entry:

```text
EntitlementProductService
LearningCardService
```

Domain ownership is defined by `Backend Structure`; naming must reflect that decision rather than compensate for an incorrect package location.

A method name must state the business action and any important side effect that is not obvious from the class name. Avoid generic names such as `handle`, `process`, or an ambiguous `create`.

Prefer:

```ts
RedemptionCodeBatchService.batchGenerate(...)
EntitlementProductConfigService.createWithNewProduct(...)
CommerceService.redeemRedemptionCode(...)
```

## Service Method Comments

Every public service method and every important private service method must have a comment that states what the method does.

The comment should begin with the method name so readers can connect the description to the implementation quickly:

```ts
// batchGenerate为指定Product批量创建RedemptionCode。
public static async batchGenerate(...) {
```

Explain a parameter when its meaning is not obvious from its type or name. This includes raw versus normalized input, timestamps with a specific unit, parameters that only apply under one business rule, and parameters whose use has an important side effect.

```ts
// batchGenerate为指定Product批量创建RedemptionCode。
// expiresAt是可选的毫秒时间戳；不传时RedemptionCode不设置独立过期时间。
```

Do not repeat parameter names mechanically when their meaning is already obvious. Comments should explain responsibility and exceptional semantics, not restate the TypeScript signature.

## Repository Access

Services should not use repositories directly by default.

Only the matching base service for a domain may directly use that domain's repository. For example, `ProjectBaseService` may use `ProjectRepository`, and `SessionBaseService` may use `SessionRepository`.

Other services should call the matching domain service instead of reaching into the repository layer. For example, `AgentSessionService` should call `ProjectBaseService` and `SessionBaseService`, not `ProjectRepository` or `SessionRepository`.

Exceptions are allowed only when unavoidable, and they require explicit maintainer approval before implementation.

## SQL Result Naming

SQL schema identifiers may use `snake_case`. TypeScript identifiers and object properties must use `camelCase`.

When a query returns a `snake_case` column, alias it to `camelCase` in the SQL statement:

```sql
SELECT
  user_uuid AS userUuid,
  working_directory AS workingDirectory,
  created_at AS createdAt
FROM project
```

TypeScript code should then use normal property access:

```ts
row.userUuid
row.workingDirectory
row.createdAt
```

Do not use non-camel-case TypeScript property access:

```ts
row.working_directory
```

Do not use bracket access merely to hide a non-camel-case result key:

```ts
row["working_directory"]
```

SQL statements may continue to reference physical table and column names in `snake_case`. The naming conversion belongs at the SQL result boundary.

## Service Types

Service files should not casually define new object types.

Before adding an `interface` or `type` inside a service file, first decide whether the shape is really needed.

If the data shape is simple and only used locally, prefer plain objects, `any`, or inline return shapes instead of creating a named type.

If the data shape is part of the service's public contract, or is important enough to be reused and named, define it under that service package's `types` directory.

Avoid temporary service-local structures that look like formal domain objects but only exist to satisfy one small implementation detail.

## Optional Results and Null Checks

Use loose optional-result contracts when missing data is a normal outcome. A normal absence must not enter the `err` channel, and it does not require a named result type or discriminated union solely to satisfy null checking.

Prefer:

```ts
async function getFreeQuestion(): Promise<{ freeQuestion?: CodingProblem; err?: string }> {
  const { codingProblems, err } = await CodingProblemBaseService.list(...);
  if (err) return { err };
  if (!codingProblems.length) return {};
  return { freeQuestion: codingProblems[0] };
}
```

Avoid turning normal absence into an execution error or adding a one-off result structure:

```ts
type GetFreeQuestionResult =
  | { freeQuestion: CodingProblem }
  | { err: string };
```

When taking one item from a query result, check the collection length explicitly before reading the first item. The `err` field remains reserved for failures while executing the query or business flow.

## Endpoint Code

When an Endpoint accepts JSON input, the first code block in `handle` should get every planned input field from `req.body` and assign it to a local variable with the same name. This makes the complete input contract visible before caller lookup, validation, or business calls.

```ts
async handle(req, res) {
  // 获取入参
  const { projectUuid, sessionUuid } = req.body as any;

  // 获取caller
  const { user, err } = await UserAuthService.getCaller(req);
}
```

All later validation and usage should reference these local variables. Do not keep accessing `body.projectUuid` or pass the original `req.body` object into a service. Endpoints without JSON input should not add an empty input block.

Resource endpoint file names should follow `resource entity` + `action`. Exported Endpoint entities should use PascalCase and end with `Endpoint`.

For example, this endpoint path:

```text
/resource/modelProvider/import
```

Should map to this file name and exported entity:

```text
modelProviderImport.ts
ModelProviderImportEndpoint
```

File names and route paths remain camelCase. Do not rename files to match the PascalCase exported entity. Do not name endpoint files only by action, such as `import.ts` or `list.ts`. Editor tabs should make the endpoint owner obvious.

The last segment of an endpoint path should be verb-like and describe the action. For example, use:

```text
/resource/agentSession/getContext
```

Avoid ending a path with a plain noun when it represents an action.

The endpoint layer organizes resource endpoints by resource package. Resource packages should contain endpoint files only. Use one file per endpoint, and do not split one endpoint into small helper files inside the resource package.

If an endpoint needs request or response types that only belong to the endpoint layer, do not define them inside the endpoint file. Put them under the current endpoint layer's `types` directory, not inside the resource endpoint directory.

Backend and Frontend must not share source definitions of `type` or `interface`.

Backend-owned endpoint types should live in an appropriate backend location, such as the current endpoint layer's `types` directory. Even when the fields are identical to the frontend shape, define the backend type separately. Frontend and backend should stay aligned by API contract, not by shared source types.

Backend code must not import `type` or `interface` definitions from frontend source code.

## Endpoint Error Responses

All API business responses use HTTP 200. Endpoint code must not select an HTTP status from error semantics.

Use the shared error composer without a status argument:

```ts
sendError(res, "invalid_request", "Missing code");
sendError(res, "internal_error", "Judge submit failed");
sendError(res, "forbidden", "Current course requires access", { title: course.title });
```

`sendError`的最后一个`data`参数可选。绝大多数错误不应返回数据；只有调用方需要在错误状态下渲染最小必要信息时才传入，并且不得借此返回受限内容或完整领域模型。

The error key is a strict protocol field:

- Use `invalid_request` when caller input, caller state, authentication state, or business validation prevents the request from continuing.
- Use `forbidden` when the requested resource exists but the caller lacks the required access right. A `forbidden` response may carry minimal display data such as a title when the frontend must render a locked state.
- Use `internal_error` when a Service, Repository, database, external dependency, or unexpected server condition fails.
- Do not create endpoint-specific error keys such as `bad_request`, `not_found`, `authentication_required`, or `xxx_failed`.

Error messages are comparatively flexible. They should normally be concise natural-language messages, begin with a capital letter when written in English, and omit a trailing period. Message wording is not a protocol-level classification and must not replace the standard error key.
