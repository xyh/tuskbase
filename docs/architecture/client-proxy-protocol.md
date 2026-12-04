# Client–Proxy 协议草案

## 一、定位与范围

本文定义 tuskbase Client 与 PostgreSQL Proxy 之间的 HTTP 协议草案，供协议评审，不表示现有接口已经实现或兼容本协议。

Client 负责连接管理、界面和查询编辑；Proxy 负责身份认证、授权、访问数据库和审计。任何实现本协议的服务都可以作为 Proxy，不要求使用特定语言、部署方式或身份系统。Staff 是一种可能的认证来源，不属于通用协议。

本草案覆盖能力发现、实例管理、数据库与表结构浏览、单条 SQL 执行和错误处理。事务会话、查询取消、大结果集流式读取和批量执行尚未定义，不应据此实现。

## 二、基本约定

协议版本为 `2.0`，接口路径相对于用户配置的 Proxy 基础地址，例如 `https://proxy.example.com/tusk`。客户端应保留基础地址中的路径前缀，并在其后拼接 `/v2/...`。请求和响应使用 UTF-8 JSON，`Content-Type` 为 `application/json`。

线上连接使用 HTTPS。除非明确启用本机开发模式，Client 不应向 HTTP 地址发送凭证。Client 使用 `Authorization: Bearer <token>` 发送访问令牌；Token 的签发、吊销和验证由 Proxy 决定，协议不要求用户 UUID，也不规定 Staff 的实现。

所有操作接口统一使用POST，业务参数只放在顶层JSON请求体中，不使用路径参数或URL查询参数；无参数接口发送`{}`。`instanceId`是Proxy提供的不透明实例标识，`database`是PostgreSQL的实际数据库名；名称保留大小写及合法特殊字符，不做URL编码或自行规范化。Proxy校验必填字段及类型，拒绝未声明字段。普通接口不包含`readOnly`，仅SQL执行接口使用该字段。

2.0与1.x不兼容，Client和Proxy需同步升级，不提供旧REST接口兼容。实例标识不代表Client可推断数据库连接地址。带外认证、额外请求头和Token更新方式暂不规定。

请求可携带 `X-Request-Id`，供排障和审计关联；Proxy 应在响应中返回该请求头。Client 不提供时由 Proxy 生成。请求标识不是幂等键，不提供去重保证。

## 三、能力发现

### 3.1 获取 Proxy 信息

`POST /v2/info`

请求体为`{}`，需要认证。响应示例：

```json
{
  "protocolVersion": "2.0",
  "name": "Example Proxy",
  "capabilities": {
    "sql": true,
    "metadata": true,
    "instanceManagement": true,
    "databaseDeletion": true
  },
  "limits": {
    "maxRows": 500,
    "maxSqlBytes": 100000,
    "maxTimeoutMs": 15000
  }
}
```

`protocolVersion` 是协议版本，不是数据库或 Proxy 软件版本。当前草案要求主版本为 `2`；Client 遇到不支持的主版本应停止使用并提示。次版本可增加可忽略的字段；Client 应忽略未知字段。

`capabilities` 仅描述当前身份可用的协议功能，不承诺所有数据库对象都有操作权限。`limits` 是本身份在当前 Proxy 下的上限；Proxy 可以对具体实例或数据库设置更严格的限制。认证、授权及数据库账号权限仍由 Proxy 在每次操作时检查。

## 四、元数据

以下示例均为成功响应。列表仅包含当前身份可见的资源，不泄露数据库凭证。列表在本版中一次性返回；资源规模过大时的分页机制待后续定义。

### 4.1 可访问的 PostgreSQL 实例

`POST /v2/instances/list`

请求体为`{}`。

```json
{
  "instances": [
    { "id": "production", "name": "生产 PostgreSQL" }
  ]
}
```

每个实例代表 Proxy 对外提供的 PostgreSQL 服务入口。`id` 在该 Proxy 内稳定且唯一，用于后续请求；`name` 仅供展示，可以是部署方定义的名称，不是数据库名。Proxy 可以基于权限只返回部分实例，也可以只提供一个实例。

### 4.2 实例下的 Database 列表

`POST /v2/databases/list`

请求体为`{ "instanceId": "production" }`。

```json
{
  "databases": [
    { "name": "ABC" },
    { "name": "postgres" }
  ]
}
```

`name` 必须是 PostgreSQL 中实际的数据库名，保留原始大小写；Client 用它展示和发起后续请求。列表仅包含当前身份允许访问且 Proxy 可连接的数据库，不包含模板数据库。数据库是否可连接由 Proxy 的授权策略及 PostgreSQL 权限共同决定，不保证列出的数据库在稍后仍然可用。

### 4.3 Schema 列表

`POST /v2/schemas/list`

请求体为`{ "instanceId": "production", "database": "ABC" }`。

```json
{ "schemas": [{ "name": "public" }] }
```

### 4.4 表与视图列表

`POST /v2/tables/list`

请求体为`{ "instanceId": "production", "database": "ABC", "schema": "public" }`，三个字段均必填。

```json
{
  "tables": [
    { "schema": "public", "name": "users", "kind": "table", "estimatedRows": 1200 },
    { "schema": "public", "name": "active_users", "kind": "view", "estimatedRows": null }
  ]
}
```

`kind` 为 `table`、`partitioned_table`、`view` 或 `materialized_view`。`estimatedRows` 为非负整数或 `null`；`null` 表示未知，不等于零。它是估算值，不保证实时准确，也不用于权限或业务判断。超过 JSON 安全整数范围的估算值返回 `null`。

### 4.5 字段列表

`POST /v2/columns/list`

请求体为`{ "instanceId": "production", "database": "ABC", "schema": "public", "table": "users" }`，四个字段均必填。

```json
{
  "columns": [
    { "name": "id", "type": "bigint", "nullable": false, "primaryKey": true },
    { "name": "email", "type": "text", "nullable": false, "primaryKey": false }
  ]
}
```

按数据库字段顺序返回。`type` 为 PostgreSQL 展示类型，供展示而非作为解析协议；是否补充类型 OID、默认值、索引和约束等元数据留待后续设计。

### 4.6 实例管理信息

`POST /v2/instances/inspect`

请求体为`{ "instanceId": "production" }`。

`capabilities.instanceManagement`为`true`时支持本接口和4.7的建库接口；字段缺失或为`false`时，不得调用实例管理和建库接口。

```json
{
  "currentUser": "app_admin",
  "maintenanceDatabase": "postgres",
  "canCreateDatabase": true,
  "maxIdentifierLength": 63,
  "databases": [
    { "name": "ABC", "owner": "app_admin", "encoding": "UTF8", "canConnect": true, "canDelete": true }
  ]
}
```

`currentUser`是Proxy所用数据库账号的实际当前角色；`maintenanceDatabase`是该实例配置的维护连接实际使用的数据库，不由Client指定。`maxIdentifierLength`是服务器的标识符字节上限，Client以UTF-8字节数校验名称。`canCreateDatabase`同时受Proxy策略和当前数据库角色权限约束，只用于界面提示，不替代执行时授权。

数据库列表仅包含当前身份可访问、可连接的非模板数据库。所有者和编码来自数据库目录，不得推断或补造。`canDelete`表示当前角色具备数据库所有者权限或超级用户权限，且目标不是维护数据库；字段缺失时Client不得推断可删除。元数据由Proxy通过固定的只读目录查询取得，不应走接收任意SQL的查询接口。

### 4.7 创建数据库

`POST /v2/databases/create`

```json
{ "instanceId": "production", "database": "NewDatabase" }
```

请求体只接受`instanceId`和`database`，均为必填字符串。名称必须是非空白字符串，不含空字符，不超过服务器的标识符字节上限；保留原始大小写及合法特殊字符，不静默截断。Proxy必须完整引用标识符并转义双引号，不能把名称当作SQL片段。所有者、编码和排序规则使用PostgreSQL默认值，本版不接受自定义模板、所有者或原始SQL。

此操作沿用身份认证和实例授权，数据库账号必须具有`CREATEDB`或超级用户权限。Proxy使用实例已配置的维护连接，在事务之外执行单条`CREATE DATABASE`，不得允许Client借此关闭普通查询接口的事务边界，也不得接受Client提供的任意维护数据库或连接地址。操作受Proxy的查询超时约束，完成后必须释放连接，不留下修改后的会话设置。

成功返回HTTP `201`：

```json
{
  "database": { "name": "NewDatabase" },
  "execution": {
    "database": "postgres",
    "sql": "CREATE DATABASE \"NewDatabase\"",
    "elapsedMs": 120,
    "status": "success"
  }
}
```

`execution`只报告Proxy实际发往数据库的SQL及执行上下文，供Client的SQL记录使用，不包含凭据。失败沿用第六章格式；已经发出建库SQL时，失败响应可在顶层携带`execution`，其`status`为`error`或`unknown`。参数校验、授权等执行前拒绝不应伪造执行记录。名称冲突返回`409 CONFLICT`，权限不足返回`403 PERMISSION_DENIED`，无效名称返回`400 INVALID_ARGUMENT`。

该操作没有幂等或自动重试保证。断线、超时或结果未知时，Client和Proxy均不得自动重放创建请求，应通过数据库目录查询确认最终状态。

### 4.8 删除数据库

`POST /v2/databases/delete`

仅在`capabilities.databaseDeletion`为`true`时启用。请求体只接受必填字符串`instanceId`和`database`：

```json
{ "instanceId": "production", "database": "NewDatabase" }
```

Proxy在执行时重新校验实例授权、实际数据库名称、名称字节上限和所有者权限。维护数据库、模板数据库不可删除。使用已配置的维护连接，在事务外执行安全引用标识符的单条`DROP DATABASE`，不使用`FORCE`、`IF EXISTS`，不终止其他会话。Proxy可以释放自身持有的目标数据库连接池；其他会话仍在使用数据库时，以`409 CONFLICT`拒绝删除。没有所有者权限返回`403 PERMISSION_DENIED`，目标不存在返回`404 NOT_FOUND`。

成功返回HTTP `200`，格式与建库一致，`database.name`为已删除的数据库名，`execution`报告实际的`DROP DATABASE`、维护数据库、耗时及执行状态。失败的执行信息沿用4.7约定。该接口不提供幂等或自动重试保证；超时或断线不代表删除成功或失败。

## 五、SQL 执行

### 5.1 请求

`POST /v2/queries/execute`

```json
{
  "instanceId": "production",
  "database": "ABC",
  "sql": "SELECT id, email FROM public.users WHERE id = $1 LIMIT 50",
  "params": [{ "type": "int8", "value": "123" }],
  "readOnly": true,
  "timeoutMs": 10000
}
```

`instanceId`、`database`为必填字符串。`sql` 为必填的单条 PostgreSQL 语句；`params` 可省略，省略时为空数组；`readOnly` 可省略，默认为 `false`；`timeoutMs` 为可省略的正整数。Proxy 决定超时默认值，并拒绝超过自身限制的请求，不应静默放宽限制。

每个执行请求独立完成，事务由 Proxy 开启并提交或回滚。Client 不能通过 SQL 手动控制事务或修改其读写模式；此类命令返回 `400 INVALID_ARGUMENT`。

`readOnly` 为 `true` 时，Proxy 使用 `BEGIN READ ONLY` 开启事务。由 PostgreSQL 判断操作是否违反只读事务限制；违反时返回 `403 PERMISSION_DENIED`。协议不要求 Proxy 预先对 SQL 做只读分类。`readOnly` 为 `false` 也不授予额外权限。

查询需要限制行数时，由 Client 在 SQL 中使用 `LIMIT`。Proxy 不修改 SQL；能力发现中的 `limits.maxRows` 是 Proxy 的返回行数上限，不是查询请求参数，也不保证数据库提前停止执行。结果超出上限时，Proxy 截断响应并设置 `truncated`。

本草案的参数仅支持 `null`、`boolean`、`int2`、`int4`、`int8`、`numeric`、`float8`、`text`、`uuid`、`date`、`timestamptz` 和 `jsonb`。每个参数是 `{ "type": 类型, "value": 值 }`；`null` 的值必须为 JSON `null`，`boolean` 为布尔值，`int2`、`int4` 为合法范围内的 JSON 整数；`int8`、`numeric`、`float8`、`uuid`、`date`、`timestamptz` 和 `text` 为字符串，`jsonb` 为 JSON 值。`float8` 字符串采用 PostgreSQL 可接受的有限数值表示；`date` 用 `YYYY-MM-DD`，`timestamptz` 使用带时区的 ISO 8601 字符串。其他类型的参数编码暂未定义，Proxy 应明确拒绝，不得猜测。参数必须通过数据库参数绑定传递，不能拼接为 SQL 文本。

本协议不要求 Proxy 允许写入或 DDL。Proxy 必须根据身份、目标实例和数据库授权，不能仅凭 Client 声明的用途判断安全性；只读约束应由数据库权限及事务等可靠边界保证。执行写操作有副作用，Client 不得在超时、断线或收到不确定结果时自动重试。

### 5.2 响应

查询成功返回 HTTP `200`：

```json
{
  "columns": [
    { "name": "id", "typeOid": 20 },
    { "name": "email", "typeOid": 25 }
  ],
  "rows": [["123", "user@example.com"]],
  "rowCount": 1,
  "truncated": false,
  "command": "SELECT",
  "elapsedMs": 12
}
```

`columns` 按结果列顺序排列，`typeOid` 为 PostgreSQL 类型 OID，未知时为 `null`。`rows` 是二维数组，每行长度必须与 `columns` 一致；使用数组以保留同名列。`rowCount` 是数据库报告的受影响或返回行数，无法可靠取得时为 `null`；对于截断结果不得将已返回行数冒充完整结果总数。`truncated` 表示结果因行数或大小限制被截断；`command` 为数据库命令标签的命令部分，无法取得时为 `null`；`elapsedMs` 为非负整数。

单元格统一编码为 JSON 字符串或 `null`。字符串为 Proxy 从 PostgreSQL 获取的文本表示，Client 不得将大整数、精确小数无条件转换为 JavaScript 数字。日期、数组、JSON、二进制及自定义类型等的显示和解析需结合 OID 与后续类型规范；本版不保证复杂类型的无损往返。无返回结果集的语句返回空 `columns` 和 `rows`。

Client 可自行生成 Builder SQL；协议只接收 SQL 和绑定参数，不要求 Proxy 理解 Client 的 Builder 状态。

## 六、错误、安全与审计

失败响应使用非 `2xx` HTTP 状态和统一格式：

```json
{
  "error": {
    "code": "PERMISSION_DENIED",
    "message": "无权访问该连接",
    "requestId": "req-123"
  }
}
```

`code` 是稳定的机器可读标识，`message` 面向用户，`requestId` 与响应头一致。Client 不应解析 `message` 来判断错误类型。

| HTTP 状态 | 错误码 | 含义 |
| --- | --- | --- |
| 400 | `INVALID_ARGUMENT` | 请求格式或参数不合法 |
| 401 | `UNAUTHENTICATED` | 凭证缺失、无效或已失效 |
| 403 | `PERMISSION_DENIED` | 当前身份无权执行操作 |
| 404 | `NOT_FOUND` | 实例、数据库或资源不存在，或 Proxy 选择隐藏其存在性 |
| 409 | `CONFLICT` | 请求与当前资源状态冲突 |
| 413 | `REQUEST_TOO_LARGE` | 请求体超过限制 |
| 422 | `QUERY_FAILED` | SQL 或数据库执行失败 |
| 429 | `RATE_LIMITED` | 请求受到限流 |
| 500 | `INTERNAL_ERROR` | Proxy 内部错误 |
| 503 | `UNAVAILABLE` | Proxy 或数据库暂不可用 |
| 504 | `QUERY_TIMEOUT` | Proxy 确认查询超时 |

Proxy 不应在错误信息中暴露数据库连接密码、Token 或内部堆栈。对于 Client 超时或断线，Client 无法据此确认数据库操作是否执行；Proxy 返回超时也不应被理解为通用的自动重试许可。

Proxy 应执行身份验证和授权，并记录与访问、执行和结果相关的审计信息。具体审计内容及 SQL、参数中的敏感信息如何处理，由部署方制定；日志不得记录 Token 或数据库密码。权限变更和 Token 吊销的生效时限由具体认证实现规定，协议不假设即时生效。

## 七、待讨论事项

本草案还需要讨论：实例和数据库的授权粒度；支持的 SQL 类型及只读、写入和 DDL 边界；结果大小限制及复杂类型编码；事务、取消和大结果集；认证吊销时限与审计策略。以上事项未确定前，不应把本草案视为稳定的跨项目实现契约。
