# Backend Structure

## Scope

This document defines business-neutral backend layering and dependency rules.

It applies to backend applications with different persistence technologies. It does not decide which database a product should use, where an application should be deployed, or which domain models belong to a specific application.

## Module Boundaries

Business modules are divided by cohesive responsibilities and the rules they own. This applies to every existing and future module. Application, repository, deployment, and directory boundaries do not replace business boundaries; several modules may run in the same process.

- Each module owns its business rules, workflow, domain data, acceptance conditions, and regression tests. Organize its implementation and supporting resources around that responsibility, following the layers below. A module may have a different internal structure when its responsibilities require it.
- Expose explicit operations with defined input, result, and failure contracts. Callers depend on those contracts, not on private functions, internal workflow stages, or another module's persistence implementation. Integration must not silently change the called module's rules.
- Keep dependencies directional and avoid cycles. When a workflow coordinates multiple modules, put that coordination in an explicit business service or adapter; each participating module remains responsible for its own decisions and invariants. The coordinator must not copy or override those rules.
- Shared infrastructure contains business-neutral capabilities. Do not move unrelated domain policies into a generic shared module merely because several callers need them, or route unrelated responsibilities through one large service.
- A change to a module's public contract must identify affected callers and verify compatibility. Test the module's own behavior separately from cross-module interactions; an integration test does not replace its existing regression tests.
- Mixed-responsibility files are existing coupling to manage, not permission to modify every responsibility they contain. Keep changes within the requested scope. When separation is necessary, preserve behavior and make the refactoring scope explicit before changing unrelated structure.

These are requirements for new and changed code, not a claim that every existing file already satisfies them. Architectural cleanup must follow the requested scope rather than triggering a repository-wide rewrite. Agent task authorization and change review rules are defined in [AGENTS.md](../../AGENTS.md#任务范围与系统边界).

## Common Layers

Backend code is organized around four common layers: command, service, infrastructure, and model.

A persistence-specific layer may be added according to the database mode described later in this document.

### Command Layer

The command layer contains executable entry points and caller-facing adapters. An HTTP API, background command, scheduled command, or migration command belongs to this layer.

The command layer is responsible for:

- Receiving external input.
- Parsing and validating protocol-level data.
- Resolving caller identity and request context.
- Calling one or more services.
- Composing protocol responses.
- Applying shared response and error formats.
- Wiring configuration, infrastructure, middleware, and endpoint registration.

Command code may reflect concrete caller needs. It must not contain persistence queries or stable business rules.

### Service Layer

The service layer owns business capabilities. Service APIs should describe meaningful actions instead of exposing database operations.

There are two service roles.

#### Base Service

A persistent domain model should have one corresponding `BaseService` when the selected persistence mode assigns data access to the service layer.

A `BaseService`:

- Owns the basic operations of one persistent domain model.
- Is the only service allowed to access that model's persistence implementation directly.
- Exposes explicit model-oriented or domain-oriented methods.
- May enforce invariants that belong to the model itself.
- Must not depend on another model's `BaseService`.
- Must not accept HTTP requests or other command-layer objects.

A non-persistent domain does not need a `BaseService`.

#### Business Service

A business service expresses a business action, workflow, or policy. It may call one or more `BaseService` classes or other business services when the domain dependency direction permits it.

A business service:

- Owns orchestration across operations.
- Defines the transaction boundary for the workflow it coordinates.
- Uses business-specific method names.
- Must not become a generic container for unrelated cross-domain operations.
- Must not execute persistence queries unless the selected persistence mode explicitly assigns that model's persistence to the same `BaseService`.

A simple endpoint may call a `BaseService` directly when no separate business workflow exists. Do not create an empty business service only to add another layer.

#### Service Input Boundary

Command code owns protocol input extraction, caller authentication, and protocol-level type and format validation. A service should receive business parameters that have already been normalized enough for its contract.

A service must not accept an HTTP `Request`, `req.body`, or another command-layer object. Do not use `unknown` merely to move protocol validation from an Endpoint into a service. A service may still validate business invariants that depend on domain data or current persistence state.

Codes, identifiers, timestamps, and selections should use explicit parameter types after the Command layer has completed protocol validation.

#### Service Result Contract

A service result distinguishes business data from execution errors.

When the service executes normally and the domain decides not to perform an action, that decision is normal business data. It is not an execution error. Prefer the smallest domain-specific result that the caller actually needs:

```ts
{ redeemable: false }
{ redeemed: false }
```

Return `err?: string` only when the service cannot complete its process because an operation failed, such as a repository, database, external dependency, or required internal state failure:

```ts
{ err: "redemption code query failed" }
```

Service results must follow these rules:

- A result has only one error-message channel: `err?: string`.
- Do not return a second error-message field such as `failure`, `errorMessage`, or `reason`.
- Do not expose intermediate decision details such as `expired`, `notFound`, or `disabled` unless a real caller needs to distinguish them.
- Do not return command-layer protocol fields such as `invalid_request`, `internal_error`, HTTP status, or `{ code, message }` error objects.
- Do not add result fields only because the service knows the information. The caller's actual needs define the public contract.

The Command layer converts domain results and `err` into the caller-facing response protocol.

### Infrastructure Layer

The infrastructure layer wraps low-level technical capabilities, including:

- Database connections and clients.
- SQL transaction primitives.
- Schema initialization and migrations.
- External SDKs and HTTP clients.
- File-system adapters.
- Process and operating-system integrations.

Infrastructure code must not express domain meaning. It provides technical capabilities to repositories or services according to the selected persistence mode.

### Model Layer

The model layer contains stable domain data structures.

Each primary model should normally live in its own file. Small supporting types that exist only for one model may stay with that model.

Types used only by one command, service, or implementation detail should stay local instead of becoming global models.

Models must not depend on command code, repositories, services, or infrastructure.

## MongoDB Persistence Mode

MongoDB-backed applications use a repository layer between services and database infrastructure.

```text
Command -> Service -> Repository -> MongoDB Infrastructure
```

### Repository Layer

A repository owns persistence access for one domain model. Services must not build MongoDB queries directly.

A repository is responsible for:

- Selecting the MongoDB collection.
- Executing queries and updates.
- Hiding MongoDB driver details.
- Converting stored documents when conversion is required.
- Returning domain models or explicit persistence errors.

MongoDB repositories may expose a consistent operation shape when the document model genuinely supports it. Shared query flexibility is acceptable inside the repository boundary, but MongoDB query documents must not leak into command code.

Business-specific queries may be added to a repository when a generic operation would make callers construct persistence details themselves.

### MongoDB Dependency Rules

Allowed directions:

- Command code may depend on services.
- Services may depend on repositories and infrastructure clients unrelated to persistence.
- Repositories may depend on MongoDB infrastructure and models.
- MongoDB infrastructure must not depend on repositories or services.

Prohibited directions:

- Command code must not depend on repositories.
- Services must not access MongoDB collections directly.
- Repositories must not depend on services.
- One repository must not orchestrate another repository.

## SQL Persistence Mode

SQL-backed applications do not require a repository layer when a repository would only duplicate model-specific SQL methods already owned by a `BaseService`.

```text
Command -> Business Service -> Base Service -> SQL Infrastructure
```

For a simple operation:

```text
Command -> Base Service -> SQL Infrastructure
```

### Base Service as Persistence Boundary

In SQL persistence mode, the corresponding model's `BaseService` is the only domain-level component allowed to execute SQL for that model.

SQL methods should be explicit. Do not reproduce document-database APIs such as generic query objects, projections, update documents, or universal CRUD signatures.

Prefer methods such as:

```text
get(uuid)
listByOwner(ownerUuid)
findByWorkingDirectory(ownerUuid, workingDirectory)
updateTitle(uuid, title)
archive(uuid)
```

Avoid APIs such as:

```text
find(query, projection, sorts, page)
update(query, updateDocument)
```

A `BaseService` may use shared SQL infrastructure for connections, statements, transactions, row mapping primitives, and migration state. Shared infrastructure must not own model-specific SQL or domain rules.

### SQL Dependency Rules

Allowed directions:

- Command code may depend on business services or `BaseService` classes.
- Business services may depend on one or more `BaseService` classes according to valid domain knowledge direction.
- A `BaseService` may depend on SQL infrastructure and its own model.
- SQL infrastructure must not depend on services or models with business meaning.

Prohibited directions:

- Command code and ordinary business services must not execute SQL directly.
- One model's `BaseService` must not call another model's `BaseService`.
- SQL infrastructure must not contain model-specific queries.
- Generic SQL helpers must not become a hidden repository layer containing domain operations.

## Domain Knowledge and Cross-Model Workflows

Cross-model collaboration must follow domain knowledge direction. Transaction convenience is not a reason to create circular dependencies.

### Choosing the Owning Domain

Choose a business service's domain from the stable business capability and the domain rules it owns. Do not derive the service scope from a page name, marketing name, route, or temporary product entry.

A service class belongs under the domain or top-level business scope whose policy determines the workflow. For example, redeeming a code entered on a learning-card page coordinates `RedemptionCode`, `Product`, `Order`, and `UserEntitlement`, so the workflow belongs to the top-level `CommerceService` rather than to the page or one participating model.

For a cross-model workflow, first identify whether one model's creation, state transition, or invariant is the actual purpose of the operation. If several participating domains must know each other to complete the workflow, move the orchestration to their stable top-level business scope. Other models created or read during a single-domain process remain dependencies; they do not automatically own the service.

### Upstream Domain Knows Downstream Domain

If domain A is allowed to know domain B, but domain B should not know domain A, place the workflow in a business service owned by domain A.

```text
AXxxService
  -> ABaseService
  -> BBaseService
```

Domain B remains independent from domain A.

### Domains Must Not Know Each Other

If domain A and domain B should not know each other, create a third domain scope with a real business meaning.

```text
CService
  -> ABaseService
  -> BBaseService
```

The third scope does not need a persistent model. It exists because the combined workflow has its own business meaning.

Do not create a vague common service, transaction service, or utility service only to bypass domain boundaries.

## Transactions

The business service that owns a workflow owns its transaction boundary.

Database infrastructure provides the transaction mechanism. The coordinating business service starts the transaction and passes the transaction context to the participating `BaseService` or repository operations.

Transaction ownership must not change domain dependency direction:

- A `BaseService` does not orchestrate another `BaseService`.
- A repository does not orchestrate another repository.
- Infrastructure does not decide which business operations belong in one transaction.

## Package Boundaries

Directories should represent cohesive package boundaries, not file categories created in advance.

A package should expose a stable public entry point. Callers should depend on that entry point instead of internal implementation files.

When a package grows, split files inside the existing package first. Create a new global package only after a real independent responsibility appears.

Do not extract shared backend code merely because two implementations currently look similar. Shared code is justified only when the shared responsibility and lifecycle are genuinely the same.
