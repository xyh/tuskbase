# TypeScript Frontend Structure

## Scope

This document describes how frontend code should be organized.

It does not define product interaction details, visual design rules, backend contracts, or code writing style.

## Layers

Frontend code is organized around five conceptual layers: app, page, global, api, and types.

### App Layer

The app layer owns application startup and global runtime flow. It should stay thin. It decides whether the user can enter the authenticated app, runs global sync, and selects the top-level page.

The app layer may know about global state such as the current caller. It should not contain page-specific UI or backend request details.

### Page Layer

The page layer owns screens. A page should describe one user-facing surface and may compose local components that only belong to that surface.

Page code may call api methods directly when the flow is simple. If one page grows large, split local components inside the same page package before creating global abstractions.

Page-specific services live inside the corresponding page package. They own important state and business logic that only has meaning within that page.

### Page Services

A page service is the page-owned business logic package. It consists of state and processes: state stores the page's business state, while processes read or change that state and coordinate page behavior. Processes may be provided through React hooks or stateless utility functions. A service is not a synonym for a helper directory, a class, or a collection of unrelated functions.

Service structure should grow with actual complexity. When the service is small, keep `state.ts`, `hook.ts`, and a small number of utilities directly in the `service` package. When one kind of process becomes substantial, it may use a `hooks` or `utilities` subpackage. When several files implement one cohesive business concept, organize them by that concept, such as `service/message`. Do not create subpackages before they have a clear responsibility.

### Complex Page Packages

A complex page may add a `pages` subpackage when it contains several independently understandable page-level regions. The root page remains the package entry point and owns module-level layout, routing, state, and orchestration. Child pages own the concrete regions they render.

```text
projectSessions/
  ProjectSessionsPage.tsx
  pages/
    projectSessionsSidePanel/
      ProjectSessionsSidePanel.tsx
      components/
    projectSessionContent/
      ProjectSessionContent.tsx
      components/
  service/
```

Child page names must state both their business scope and interface responsibility. Prefer names such as `ProjectSessionsSidePanel` and `ProjectSessionContent`. Avoid ambiguous names such as `ProjectSessionPage` when the component only owns one region inside a larger page.

A child page may add its own `components` or `service` subpackage after it develops real local complexity. Code shared by several child pages should remain at the owning root page package instead of being moved into one child page.

Component ownership follows business responsibility, not the region where the component currently renders. A module-level capability that changes shared state, routing, or several child pages remains in the root page package even when its interface appears inside one side of the layout. For example, a session creation panel belongs to the sessions page module rather than the current-session content page because creation changes the session collection and module route.

### Global Layer

Global services are normally not allowed. Reuse across several pages does not by itself justify moving logic into a global service; keep logic with its owning page or component unless it represents an absolute application-wide concern.

A global service is acceptable only in exceptional cases where the state and processes are inherently shared by the whole application and do not belong to any page or component instance, such as window-level runtime behavior or internationalization. Creating such a service requires explicit maintainer approval. General stateless functions should remain with their owning package or live in an appropriate utility package rather than being presented as a global service.

### Api Layer

The api layer wraps backend HTTP, SSE, and WebSocket calls. It owns request formatting, response envelope handling, endpoint paths, and server push connection setup.

Pages should call named api methods instead of building requests inline. Api code should not own UI state or product flow.

### Types Layer

The frontend should not have a global `model` package.

Global frontend-owned data shapes should live under the frontend `types` package. If the frontend needs a backend response shape, define the simple local interface it consumes under `types`.

Local structures that only belong to one component, page, or small implementation detail may stay local.

Each primary global type should live in its own file. Small API wrapper types may live in an API type file.

## Dependency Direction

Dependencies should move from app and pages toward reusable frontend capabilities.

Allowed directions:

- App code may depend on pages, api methods, and global types.
- Page code may depend on approved global services, api methods, and global types.
- Approved global services may depend on api methods and global types.
- Api code may depend on global types.
- Global types should not depend on app, page, or api code.

Avoid reverse dependencies. Api code should not import pages, and global types should not import runtime code.

## Package Boundaries

Directories should represent cohesive packages. Avoid creating a directory that only exists to hold an index file.

Keep packages small, but do not split a page until there is real local complexity. The first split should usually be inside the current page package, not into a global component library.

## Component Packages

Frontend component files should follow the package principle: one component per package, or one primary component per package.

The package name should be the component name with a lowercase first letter.

A component's instance state should be built from local React state and props. Ordinary components should not own independent service state because components are reusable and may have many instances. When a component file becomes too large, private hooks may extract cohesive processes while continuing to use the component's local state and props. Small stateless functions may also remain private to the component package; neither case creates a component service.

If a primary component has private child components, place them under the primary component package's `components` directory. Child components still follow the same package principle: one component per package.

Example:

```text
sessionChat/
  SessionChat.tsx
  components/
    messageBubble/
      MessageBubble.tsx
    messageList/
      MessageList.tsx
```
