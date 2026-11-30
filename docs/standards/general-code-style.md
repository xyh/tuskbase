# General Code Style

## Scope

This document covers code writing style and comment style only.

These guidelines apply to all code, across programming languages and frameworks. Examples use TypeScript to illustrate the principles, which apply equally to other languages.

## Code Blocks and Comments

A code block is one logical step in the implementation. A step may contain one line or multiple lines of code.

Code inside the same block should not contain blank lines. Different code blocks should be separated by one blank line.

Each code block should start with a comment. The comment should be the first line of the block and should briefly describe what that block does.

Entering a control structure creates a new local flow. Inside a `for`, `while`, `if`, `try`, or similar body, the first meaningful code block should still start with its own comment. Do not rely on the outer statement or the comment before it to explain the steps inside the body.

Preferred:

```ts
for (const entry of entries) {
  // 准备当前子项路径
  const entryPath = path.join(currentDirectory, entry.name);

  // 处理普通文件或目录
  if (!entry.isSymbolicLink()) {
    items.push(entry.name);
    continue;
  }
}
```

Do not force a code block comment onto a trivial statement whose behavior is already fully expressed by that statement. A simple function body may keep braces and an explicit return without adding a comment for that single line.

Preferred:

```ts
const enabledState = atomFamily<string, PrimitiveAtom<boolean>>(() => {
  return atom<boolean>(false);
});
```

Avoid adding a code block comment that does not provide useful meaning:

```ts
const enabledState = atomFamily<string, PrimitiveAtom<boolean>>(() => {
  // 返回
  return atom<boolean>(false);
});
```

Once a function contains meaningful steps, branches, error handling, or intermediate values, use explicit code blocks and comments to explain its flow.

Do not judge complexity only by physical line count. A single expression should still be expanded when it combines multiple meaningful steps, nested calls, or consecutive data transformations.

Preferred:

```ts
return atom((get) => {
  // 获取原始消息
  const messages = get(sessionMessages(sessionUuid));

  // 转换为渲染项
  const viewItems = createSessionMessageViewItems(messages);

  // 返回
  return viewItems;
});
```

Avoid compressing the same multi-step logic into one physical line:

```ts
return atom((get) => createSessionMessageViewItems(get(sessionMessages(sessionUuid))));
```

Code block comments should be short and plain. They should describe the step in everyday language, not restate variable names, type names, or implementation details.

The reader should be able to scan the comments from top to bottom and understand the flow before reading the code.

Prefer simple action comments:

```ts
// 获取collection
const collection = mongoDatabase().collection<User>(UserRepository.collectionName);

// 查询users
const users = await UserRepository.collection().find(query, options).toArray();

// 返回
return users;
```

Avoid formal or over-specified comments:

```ts
// 使用当前Repository维护的collectionName获取collection
const collection = mongoDatabase().collection<User>(UserRepository.collectionName);

// 查询匹配到的User列表
const users = await UserRepository.collection().find(query, options).toArray();
```

Code block comments should not end with punctuation.

Classes, interfaces, and functions should also have comments immediately before their declarations. These comments should briefly state what the entity represents or what the function does.

Entity comments should follow the Go-style convention: start with the exact entity name, then add one space, then describe the entity.

## Main Flow and Helper Functions

The main function should make the overall flow easy to scan. A reader should be able to understand its steps before opening helper functions.

Each step should represent a clear business action or capability. Keep implementation details inside the relevant step rather than letting them obscure the main flow. Avoid hiding every meaningful decision behind one vaguely named helper.

Extract a helper function when a block has a clear meaning or when keeping it inline would make the main flow hard to read. Its name should explain what the step accomplishes. Do not extract functions merely to reduce line count.

Prefer shallow helper structures. If the main function calls A, A only calls B, and B only calls C, the reader must keep opening another function to understand the same step. Keep additional layers only when each introduces a meaningful responsibility or domain boundary.

If a helper is still complex, consider splitting it into several sibling steps instead of building a deeper chain. Sibling steps describe code organization, not concurrent execution.

## Function Order

In a file organized around a main entry function, place that function before its helpers so readers encounter the overall flow before the details.

Keep required imports and declarations in the positions required by the language. Arrange functions for top-down reading without changing initialization or execution behavior.

## Early Returns

Prefer early returns and avoid `else` by default. Handle invalid input, exceptional cases, and cases requiring no further work first, then continue with the normal flow at the outer level.

When a branch returns or otherwise exits, continue directly without an `else`. This lets readers finish considering that case and move on without carrying it through the rest of the function.

Use `else` only when it makes mutually exclusive branches clearly easier to understand.

When several `if` branches return early in sequence, it is usually clearer to treat each condition and its return as a separate code block, with a short comment and one blank line between neighboring blocks.

## Large Conditional Blocks

Avoid large `if` blocks that perform substantial work and then continue into the rest of the function. Consider moving that work into a helper with a clear business name, leaving the condition and the action visible in the main flow. Preserve any work that must run after the branch.

Use judgment rather than a fixed line limit. A short, clear branch may be easier to read inline. Extract a helper only when it improves readability; unnecessary abstraction can make the flow harder to follow.

## Return Statements

Return statements should stay simple.

A return statement may return a variable, a literal value, or a simple object assembled at the return point.

For meaningful business calls, do not return the result of a function call directly. Store the result in a clearly named variable first, then return that variable.

Trivial initializer and wrapper functions may return a simple function call directly when introducing a variable would not add meaning. This does not require using a concise arrow function body.

Preferred:

```ts
// 查询匹配到的User
const user = await UserRepository.collection().findOne(query, options);

// 返回
return user;
```

Avoid:

```ts
// 返回
return await UserRepository.collection().findOne(query, options);
```

Simple object composition is allowed when it improves readability:

```ts
// 返回
return {
  ok: true,
  data,
};
```

