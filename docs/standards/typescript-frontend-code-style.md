# TypeScript Frontend Code Style

## Scope

This document describes frontend code writing and naming style.

It does not define frontend layering, package boundaries, product interaction details, visual design rules, backend contracts, business architecture, or the language used for comments. Comment language follows other applicable project rules; English comments in this document are examples of structure, not a language requirement.

## File Naming

Non-component TypeScript files use camelCase:

```text
createLocalMessage.ts
webSocket.ts
themeTokens.css
```

## Component Files

Component files should normally contain exactly one exported component.

The component name and file name must match. Component file names use PascalCase and start with an uppercase letter:

```text
Button.tsx
ProjectListPage.tsx
CreateSessionPanel.tsx
```

Avoid component files like:

```text
button.tsx
createSessionPanel.tsx
sessionChat.tsx
```

Small helper functions, local types, and private subparts that only exist to implement the exported component may stay in the same file. If a file needs to export more than one real component, confirm that exception with the maintainer first.

## File Layout

Place a file's primary content near the top so readers can understand the file's main responsibility immediately without scrolling past secondary definitions.

- In a component file, place the exported component near the top. Its public `Props` interface is part of the component's contract and may sit directly above the component.
- Place private helper functions below the primary component rather than ahead of it.
- Short, simple local constants or types (such as a single `PAGE_SIZE` constant or a brief helper type) may stay near the top of the file; do not extract them into separate files just to be ceremonial.
- When local types, static configurations, or data tables grow large enough to push the primary component down and hurt readability, extract them into local files within the same package (such as `types.ts` or `constants.ts`). Always judge the split by overall readability.

## JSX Code Blocks

When a JavaScript expression embedded in JSX spans multiple lines, place its opening and closing braces on separate lines. Indent the expression inside the braces as one code block.

```tsx
{
  isVisible && (
    <Panel>
      ...
    </Panel>
  )
}
```

This applies to conditional rendering with `&&`, ternary expressions, nullish coalescing with `??`, function calls, and other multiline expressions embedded in JSX. A simple single-line expression may keep both braces on the same line.

JSX structure should also be divided into meaningful code blocks. Add a JSX comment before an independent rendering region to explain its purpose.

```tsx
{/* Show the scroll-to-bottom button */}
{
  !isPinnedToBottom && (
    <Button>
      ...
    </Button>
  )
}
```

Comments should describe meaningful rendering regions such as scrollable content, conditional controls, floating actions, and input areas. Do not add comments for every element when it does not form an independent semantic block.

## Conditional Rendering

Although general code style prefers early returns in imperative logic, React components should keep a single `return` statement in most cases so the full rendering structure can be read in one place.

Inside JSX, express conditional branches with independent binary `&&` expressions rather than ternary `? :` operators. Ternary expressions behave like inline `if/else` blocks and make JSX structure harder to scan as branches grow.

Prefer:

```tsx
return (
  <div>
    {/* Render the expanded view */}
    {
      isExpanded && (
        <ExpandedView />
      )
    }

    {/* Render the collapsed view */}
    {
      !isExpanded && (
        <CollapsedView />
      )
    }
  </div>
);
```

Avoid:

```tsx
if (isExpanded) {
  return <ExpandedView />;
}

return <CollapsedView />;
```

```tsx
return (
  <div>
    {
      isExpanded ? (
        <ExpandedView />
      ) : (
        <CollapsedView />
      )
    }
  </div>
);
```

## JSX Elements

Frontend business code should use project components, Base UI components, and `div` elements to organize interfaces. Do not use native semantic elements by default.

- Use the project `Button` component or a Base UI component with explicit interaction semantics for buttons. Do not use a native `button` directly.
- Express heading hierarchy with `div` elements and typography styles. Do not use native `h1`, `h2`, or `h3` elements directly.
- Organize page structure with `div` elements. Do not use native structural elements such as `main`, `header`, `nav`, `section`, `article`, `aside`, or `footer` directly.
- Native `input` and `textarea` elements are allowed for form input. Prefer an existing project component when one already satisfies the requirement.
- Other native elements are allowed only when the feature genuinely depends on browser behavior that project components and Base UI cannot provide. Confirm the exception with the maintainer first.
- Do not introduce native elements solely for HTML semantics. Express business structure and interaction semantics through component naming, code organization, properties, and styles.
- Native elements may introduce browser-default borders, focus states, highlights, spacing, and other styles that conflict with the application. Interaction states should be controlled by the project component system.

## Button Usage

Use `Button` only for actions that visually and behaviorally belong to the standard button system, such as submit, save, cancel, create, delete, and standalone icon actions.

- Clickable does not automatically mean button. Do not use `Button` or a native `button` only because an element handles clicks.
- List items, navigation items, group headings, expandable regions, selectable rows, and whole-content regions should use ordinary containers such as `div` by default.
- Do not force an element into `Button` when its visual size, shape, or state does not match the project button system, even if its interaction resembles a button.
- Do not misuse `Button` only to obtain built-in hover, active, focus, or keyboard styles. Implement those states on the actual container for the current interaction.
- When modifying a component that contains lists or navigation, inspect equivalent elements in the same file and directly related components so the change remains consistent.

## Font Weight

Use bold text sparingly. Do not apply heavy weight across logos, headings, buttons, list items, and supporting text merely to create hierarchy.

- Use `font-semibold` or a heavier weight only for the information that needs the strongest emphasis in the current region.
- Regular buttons, list items, and supporting headings should use regular or medium weight by default.
- Prefer size, color, spacing, and position for hierarchy instead of relying only on font weight.

## Tailwind Size Scale

Layout spacing and conventional component dimensions should use Tailwind's standard size scale whenever possible.

Prefer:

```tsx
<div className="gap-3 px-5 py-2" />
<X className="size-4" />
```

Avoid converting pixel values into arbitrary `rem` values:

```tsx
<div className="px-[1.4286rem] py-[0.8571rem]" />
<X className="size-[1rem]" />
```

Use an arbitrary value only when the design system has no suitable standard size and the exact constraint has clear layout meaning. Do not use arbitrary values merely to reproduce a familiar pixel value more precisely.

## Class Name Composition

Use the `cn` utility for className composition. It filters falsey values and resolves conflicting Tailwind classes in argument order. When Tailwind classes conflict, the later argument wins.

Use this implementation directly when the utility is needed:

```ts
import { cn as mergeClassNames } from "cn";

// cn merges className values in argument order and lets later Tailwind classes win
export function cn(...values: (string | false | null | undefined)[]) {
  // Return the merged className
  return mergeClassNames(...values);
}
```

Although the underlying library supports objects and nested arrays, project code must only pass plain strings, conditional strings, and optional className values. Keep class composition flat and explicit:

```tsx
<div className={cn("w-full", active && "bg-blue-500", className)} />
```

When an element has many Tailwind classes, use `cn` to group them by responsibility. Each group should be one string preceded by a short comment. Typical groups include layout and size, spacing, border and background, typography, state, and descendant selectors.

Within a className grouping block, do not place blank lines between groups. This is an explicit local formatting exception to the general code-block spacing rule. It applies only inside a `cn(...)` call used to organize className groups; it does not change blank-line requirements for normal implementation steps or other code blocks. Comments provide the separation between adjacent groups while keeping the className definition compact.

Choose a grouping level that improves reading and diff clarity. Each group should contain classes with a shared responsibility. Avoid groups containing only one or two trivial classes, and avoid combining unrelated responsibilities into one long string.

```tsx
<table
  className={cn(
    // Set table layout
    "w-full border-separate border-spacing-0",
    // Set body typography
    "bg-transparent text-[length:var(--font-size-md)] text-[var(--app-text)]",
    // Style body cells
    "[&_td]:border-b [&_td]:border-r [&_td]:px-3 [&_td]:py-2.5",
    // Style header cells
    "[&_th]:bg-[var(--app-chat-soft)] [&_th]:font-medium",
    // Append caller styles
    className,
  )}
/>
```

## Component Style Overrides

Component style overrides should use the component root `className` together with Tailwind descendant selectors. Standard components must pass the caller's `className` as the final `cn` argument so that caller Tailwind classes override conflicting defaults. Do not use Tailwind's important modifier for ordinary component style overrides. Do not add a separate `xxxClassName` prop for each internal element only to support visual overrides.

When an internal element genuinely needs to be styled by callers, give it a stable, component-scoped class name that acts as a public style hook. The name should identify both the component and the part, such as `scroll-area-thumb`. Avoid generic hook names such as `thumb`, `content`, or `item` that can match unrelated descendants.

```tsx
// ScrollArea exposes a stable style hook for its thumb
<BaseScrollArea.Thumb
  className="scroll-area-thumb my-1 w-1.5 rounded-full bg-[var(--app-text-soft)]"
/>

// The caller overrides the part through the root className
<ScrollArea className="[&_.scroll-area-thumb]:opacity-70" />
```

A stable component-part class is part of the component's public styling interface. Callers may depend on it, so do not rename or remove it casually. Tailwind utility classes that implement the component's default appearance remain private implementation details and must not be used as downstream selectors.

Do not expose every internal element preemptively. Add a stable component-part class only when a real caller needs to override that part. Keep the component's public styling surface as small as practical.

Use `className` only for visual differences. Behavior, interaction rules, state, accessibility semantics, and product meaning must continue to use explicit props. For example, a prop such as `showScrollbarOnHover` is appropriate because it controls interaction behavior, while `scrollbarThumbClassName` is not appropriate when it only changes the thumb's visual style.

Prefer:

```tsx
<ScrollArea
  showScrollbarOnHover={false}
  className="[&_.scroll-area-thumb]:opacity-70"
/>
```

Avoid:

```tsx
<ScrollArea
  showScrollbarOnHover={false}
  scrollbarThumbClassName="opacity-70"
/>
```

Do not use custom `data-*` attributes only as styling hooks. Reserve data attributes for state or data that belongs to the element, such as a library-provided `data-scrolling` state. Use stable component-part class names for public visual override points.

## Type Ownership

Frontend and Backend must not share source definitions of `type` or `interface`.

Frontend-owned API response shapes, page data shapes, and UI data shapes should be defined in the frontend `types` package. Even when the fields are identical to the backend response, define the frontend type separately. Frontend and backend should stay aligned by API contract, not by shared source types.

Frontend code must not import `type` or `interface` definitions from backend source code.

## Api Package

The frontend `api` package should stay close to transport. It owns endpoint paths, HTTP method selection, request dispatch, response envelope handling, SSE parsing, and WebSocket connection setup.

Do not put product data transformation inside the `api` package. The caller should convert UI state into request data and interpret response data or server events.
