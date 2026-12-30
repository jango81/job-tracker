---
name: frontend-patterns
description: Frontend design patterns for Job Tracker (React, TypeScript, Vite, TanStack Query, axios, zod, react-hook-form, React Router, dnd kit, Radix UI, CSS Modules) - where code lives in the light Feature-Sliced Design, the API layer (axios instance, token refresh, zod parsing, Problem Details), server state with TanStack Query (query keys, queries, mutations, optimistic updates and rollback), forms with react-hook-form and zod (server error mapping), component and state design, styling and theming with tokens, drag and drop with dnd kit, routing and auth guards, dates, error handling UX and performance. Use whenever building or changing anything in apps/web - a page, component, hook, query, mutation, form, dialog, the board or drag and drop - when deciding where frontend code belongs, or when asked how to structure React code, even if the user does not say "pattern".
---

# Frontend patterns

How to build the Job Tracker web app (`apps/web`). The hard rules (scope, FSD layers, accessibility, security) are in `.claude/agents/frontend-developer.md`; this skill shows how to implement them well. The frontend MVP plan (`apps/web/docs/mvp-plan.md`) holds the routes, the query keys and the differences from the design.

Two ideas run through everything here:

- **The server owns the data.** The client caches it (TanStack Query), shows it, and asks the server to change it. It never keeps a second copy that can drift.
- **The API is the contract.** Types, limits and errors come from the API; the client checks responses against the contract at the boundary (zod) so a mismatch fails loudly in one place instead of as `undefined` deep in a component.

## When to use which section

| Task                                                 | Section                             |
| ---------------------------------------------------- | ----------------------------------- |
| "Where should this file go?"                         | 1. Where code lives                 |
| Calling the API, auth headers, refresh, error shapes | 2. API layer                        |
| Reading data, caching, refetching                    | 3. Queries                          |
| Changing data, the board move, rollback              | 4. Mutations and optimistic updates |
| Any form                                             | 5. Forms                            |
| Component boundaries, local state, props             | 6. Components and state             |
| Styles, dark theme, responsive layout                | 7. Styling and theming              |
| The kanban board                                     | 8. Drag and drop                    |
| Routes, protected pages, lazy loading                | 9. Routing and auth                 |
| Next-step dates and "overdue"                        | 10. Dates                           |
| Loading, empty and error states                      | 11. Error handling and states       |
| Slow board, re-renders                               | 12. Performance                     |

## 1. Where code lives

Follow the light FSD layers from the frontend agent. In practice:

| Code                                                     | Place                                              |
| -------------------------------------------------------- | -------------------------------------------------- |
| axios instance, interceptors, `ProblemDetails` schema    | `shared/api`                                       |
| `Button`, `FormField`, `DateChip`, Radix wrappers        | `shared/ui` (no domain words in props)             |
| Date formatting, `getNextStepTone`                       | `shared/lib` (pure, takes dates, not applications) |
| Response schemas, query keys, query hooks for a resource | `entities/<resource>/api`                          |
| Domain limits (`company` max 200, link rules)            | `entities/<resource>/config`                       |
| Display of one domain object (`ApplicationCard`)         | `entities/<resource>/ui`                           |
| One user action (move, reschedule, delete) and its hook  | `features/<action>/{ui,model,api}`                 |
| A composed block (the app shell)                         | `widgets/<block>`                                  |
| Route component: reads params, composes, handles states  | `pages/<route>`                                    |

Start inside the page; extract only when a second place needs it. A mutation hook used by one feature lives in that feature; a query hook used by many lives in the entity.

## 2. API layer

One axios instance, created once in `shared/api`, is the only way to talk to the server.

```ts
// shared/api/client.ts
export const api = axios.create({ baseURL: '/api/v1' });

api.interceptors.request.use((config) => {
  const token = tokenStore.get(); // in memory only
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

**Token refresh (single flight).** On a `401`, refresh once and retry the original request once. Parallel requests that fail together must wait for the same refresh, not start their own (the refresh token rotates, so a second refresh with the old cookie fails and logs the user out).

```ts
let refreshing: Promise<string> | null = null;

function refreshOnce(): Promise<string> {
  refreshing ??= api
    .post('/auth/refresh')
    .then((res) => accessTokenSchema.parse(res.data).accessToken)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

api.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error) || !error.config) throw toAppError(error);
  const original = error.config as typeof error.config & { _retried?: boolean };
  const isAuthCall = original.url?.startsWith('/auth/');
  if (error.response?.status === 401 && !original._retried && !isAuthCall) {
    original._retried = true;
    try {
      tokenStore.set(await refreshOnce());
      return api(original);
    } catch {
      sessionEvents.expired(); // clears the session; the router sends the user to /login
    }
  }
  throw toAppError(error);
});
```

**Errors.** `toAppError` turns every failure into one of a few typed errors so components never touch `AxiosError`:

- `ProblemDetailsError` - the body is `application/problem+json` and passes `problemDetailsSchema`. Branch on `type` (for example `validation-error`, `application-not-found`, `rate-limited`), never on `title` or `detail` text. `detail` is safe to show.
- `NetworkError` - no response (offline, timeout).
- `ContractError` - a response that does not match its zod schema.

**Parse every response.** Each request function parses `res.data` with the resource schema; types come from `z.infer`. Schemas are plain `z.object` (unknown keys are stripped), so a new field on the server does not break the client.

```ts
// entities/application/api/application.schema.ts
export const boardCardSchema = z.object({
  id: z.uuid(),
  company: z.string(),
  role: z.string(),
  nextStepAt: z.iso.datetime({ offset: true }).nullable(),
  nextStepLabel: z.string().nullable(),
  contactCount: z.number().int(),
});
export type BoardCard = z.infer<typeof boardCardSchema>;

// entities/application/api/application.requests.ts
export async function fetchBoard(signal?: AbortSignal): Promise<Board> {
  const res = await api.get('/board', { signal });
  return parseResponse(boardSchema, res.data, 'GET /board');
}
```

`parseResponse` throws a `ContractError` and logs the endpoint with the zod issues, never the response body (it holds recruiter contacts and notes; see the `logging` skill).

## 3. Queries

- **Query keys come from one factory per entity**, so invalidation can't miss a key through a typo:

  ```ts
  export const applicationKeys = {
    board: () => ['board'] as const,
    detail: (id: string) => ['application', id] as const,
    history: (id: string) => ['application', id, 'history'] as const,
  };
  ```

- **Wrap each query in a hook** in the entity's `api` segment (`useBoard`, `useApplication(id)`). Components never call `useQuery` with inline keys and functions.
- **Pass the `signal`**: `queryFn: ({ signal }) => fetchBoard(signal)`, so leaving a page aborts its requests.
- **Don't copy query data into `useState`.** Derive what you need during render (filtered cards, counts). Copying creates a second source of truth that goes stale after a refetch.
- **Filtering and search are derived state.** Board filters run over `useBoard().data` with `select` or `useMemo`; the cache keeps the full board.
- **Defaults** in the `QueryClient`: `staleTime` around 30 s for the board (it changes only through this user), `retry` only for network errors and `5xx` (never `4xx`), `refetchOnWindowFocus: true` so a second tab catches up.
- **States:** use `isPending` for the first load (skeleton), `isError` for a failed load (error state with retry), and `isFetching` only for a subtle refresh indicator. Do not show a skeleton on background refetches.

## 4. Mutations and optimistic updates

Every mutation hook ends by making the cache true again: `invalidateQueries` for the keys it affects.

**Optimistic updates** are for actions the user expects to be instant and that almost always succeed: moving a card, marking a step done. Forms that create things wait for the server.

```ts
export function useMoveApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['move-application'],
    mutationFn: (vars: MoveVars) => moveApplication(vars),
    scope: { id: 'move-application' }, // one request at a time, in the order of the drops
    onMutate: ({ id, ...target }) => {
      // No await before the write: the drop and the new order must be one commit.
      void queryClient.cancelQueries({ queryKey: applicationKeys.board() });
      const from = findPlace(queryClient, id);
      writeMove(queryClient, id, target); // setQueryData with moveCardLocally
      return { from };
    },
    onError: (_error, vars, context) => {
      if (context?.from) writeMove(queryClient, vars.id, context.from);
      notifyMoveFailed(vars); // toast with Retry; Retry calls mutate(vars) again
    },
    onSettled: () => {
      // Wait for the last running move, so an earlier refetch does not overwrite a later optimistic state.
      if (queryClient.isMutating({ mutationKey: ['move-application'] }) === 1) {
        void queryClient.invalidateQueries({
          queryKey: applicationKeys.board(),
        });
      }
    },
  });
}
```

- `cancelQueries` first: an in-flight refetch would otherwise land after the optimistic update and undo it. It stops the refetch without being awaited.
- A synchronous cache write is not enough for a drop: observers are notified later, so the hook also renders its caller, the component that calls `useBoard`. The full version, with the session and newer-move checks, is `features/move-application/model/use-move-application.ts`.
- `moveCardLocally` is a pure function in `model`, with the same renumbering rules as the API (`docs/position-algorithm.md`), and has its own unit tests.
- Rollback moves only the failed card back. A snapshot of the whole board would also undo other moves that are still being saved; the refetch after the last move corrects the rest.
- Pending state for the UI (the dimmed card) comes from `useMutationState` filtered by `mutationKey`, not from local flags. The short mark of a rolled-back card is local state of the move hook (`features/move-application/model/use-rolled-back-cards.ts`): a failed mutation stays in the cache, so it cannot tell when the mark ends.

## 5. Forms

Every form: react-hook-form + `zodResolver` + a zod schema built from the entity's limits.

```ts
// entities/application/config/limits.ts
export const APPLICATION_LIMITS = {
  companyMax: 200,
  roleMax: 200,
  vacancyUrlMax: 2048,
  notesMax: 10_000,
} as const;

// features or pages: the form schema
const applicationFormSchema = z.object({
  company: z
    .string()
    .trim()
    .min(1, 'Enter the company name.')
    .max(APPLICATION_LIMITS.companyMax),
  role: z
    .string()
    .trim()
    .min(1, 'Enter the role title.')
    .max(APPLICATION_LIMITS.roleMax),
  vacancyUrl: z.union([
    z.literal(''),
    z
      .url({
        protocol: /^https?$/,
        error: 'Enter a full link that starts with https://',
      })
      .max(APPLICATION_LIMITS.vacancyUrlMax),
  ]),
  notes: z.string().max(APPLICATION_LIMITS.notesMax),
});

const form = useForm({
  resolver: zodResolver(applicationFormSchema),
  mode: 'onSubmit',
  reValidateMode: 'onChange',
  shouldFocusError: true,
  defaultValues,
});
```

- **Form values are not API bodies.** Convert in one function before sending (`''` → `null` for optional fields, date + time → ISO string). Keep that conversion next to the form and test it.
- **Server validation errors go onto fields.** Map each `errors[].pointer` from the Problem Details body to a field path and call `setError`; anything without a matching field becomes a form-level alert:

  ```ts
  function pointerToPath(pointer: string): string {
    // "#/contacts/0/email" -> "contacts.0.email"
    return pointer.replace(/^#\//, '').split('/').join('.');
  }
  ```

- **Error summary** ("2 fields need attention") reads `formState.errors` after a submit; inline messages come from `FormField`, which wires `aria-invalid` and `aria-describedby`.
- **Submitting:** disable the submit button while `isSubmitting`, keep the entered values on error, and never clear the form on a failed save.
- One form component for create and edit; the difference is the default values, the title, the button label and the mutation.

## 6. Components and state

- **Props in, events out.** Components get data through props and report actions through callbacks (`onMove`, `onReschedule`). Only pages, widgets and features call hooks that fetch or mutate; `entities/*/ui` and `shared/ui` stay presentational and easy to test.
- **State lives as low as possible.** Dialog open/closed, an inline edit draft, a selected tab: local `useState` in the component that owns it. Lift it only when a sibling needs it. Server data is never component state (section 3).
- **Derive, don't sync.** If a value can be computed from props or query data, compute it during render. `useEffect` that sets state from other state is almost always a bug waiting to happen.
- **`useEffect` is for syncing with the outside world** (subscriptions, focus, document title), not for data fetching (that is TanStack Query) or for reacting to events (do it in the event handler).
- **URL state is state.** Filters and search on the board live in the URL search params, so a reload or a shared link keeps them.
- **Keys:** use stable ids (`application.id`), never array indexes, for cards and contacts; the board reorders lists all the time.
- **Composition over configuration.** Prefer `<Dialog><Dialog.Title/>…</Dialog>` style wrappers over components with many boolean props.

## 7. Styling and theming

- CSS Modules next to the component (`ApplicationCard.module.css`). Class names describe the role (`.card`, `.chip`), not the look (`.blueText`).
- Colors, radii, spacing and shadows come from CSS variables defined in `app/styles/tokens.css` on `:root` and `[data-theme='dark']`. A hard-coded color in a module is a bug: it breaks dark mode.
- The theme is a `data-theme` attribute on `<html>`, set before the first paint (a tiny inline script in `index.html` reads the saved choice), so dark mode does not flash.
- Responsive layout in CSS first (`@media (max-width: 767px)`, grid, flex-wrap). Switch components in JS (`useMediaQuery`) only when the structure differs, such as stage tabs on mobile versus columns on desktop.
- Variants through `data-*` attributes or one class per variant (`data-tone='overdue'`), not inline styles. Inline `style` only for truly dynamic values (a drag transform).
- Respect `prefers-reduced-motion` in the token file: transitions are defined with a duration variable that drops to `0ms`.

## 8. Drag and drop

- `DndContext` lives in `pages/board` (the board stays there until a second page needs it); each column is a `useDroppable` and a `SortableContext`; each card is a `useSortable`.
- Sensors: `MouseSensor` with a small `activationConstraint` (`distance: 5`) so a click still opens the card; `TouchSensor` with a `delay` (250 ms, `tolerance: 5`) so a swipe still scrolls. Do not use `PointerSensor`: `pointerdown` fires before `touchstart`, so it takes touches too and `TouchSensor` never runs.
- No `KeyboardSensor`: cards are not dragged from the keyboard. The `Move` button on each card, on desktop and mobile, is the way to move a card without a pointer. Enter on a card opens its link.
- Render the dragged card in a `DragOverlay`, not in place, so it can leave its column without layout jumps; the source card stays as a faded placeholder.
- Compute the target column and index in `onDragEnd` only; `onDragOver` updates a local preview at most. Call the move mutation once per drop, and do nothing when the card lands where it started.
- Pass `accessibility.announcements` with texts that use company names and column names ("Picked up Lumo Health. Moved to Interview, position 2 of 3."), not ids.
- The `Move` button calls the same mutation hook as drag and drop; the board must never have two code paths for moving.

## 9. Routing and auth

- React Router with a route object tree in `app/router`. Pages are lazy-loaded (`lazy: () => import('@/pages/board')`) so the login page does not download the board.
- A `RequireSession` layout route wraps every route except `/login`. It waits for the session bootstrap (refresh, then `/auth/me`) and shows one full-page loader; it never renders a protected page before the session is known.
- Redirect to `/login` with the original location in state, and back after sign-in.
- Logout: call the API, clear the token, `queryClient.clear()` so the next user never sees cached data, then navigate.
- Each route has an `errorElement` that shows a friendly error with a way back; `application-not-found` renders a not-found page, not a crash.

## 10. Dates

- The API sends ISO strings with an offset; parse them once (zod `z.iso.datetime`) and work with `Date` objects in the user's time zone.
- Format with `Intl.DateTimeFormat` (`en`), wrapped in small functions in `shared/lib` ("Wed, Nov 11", "Nov 18").
- Anything relative to today ("Overdue", "Tomorrow", "In 2 days") takes `now` as a parameter instead of calling `new Date()` inside, so it is pure and testable. Compare calendar days, not 24-hour spans: "tomorrow" at 23:00 is still tomorrow.
- The form's date and optional time are converted to one ISO string in the user's time zone right before sending.

## 11. Error handling and states

Every data-driven view handles four states, each designed in the mockups:

| State   | What the user sees                                                   |
| ------- | -------------------------------------------------------------------- |
| Loading | A skeleton in the shape of the content (first load only)             |
| Empty   | The designed empty state with the next action ("Add application")    |
| Error   | A short message and a Retry button; keep the rest of the page usable |
| Data    | The content                                                          |

- Query errors show inline where the data would be; mutation errors show as a toast (moves) or a form alert (forms).
- Messages come from the error type, not from raw server text: network errors say "Check your connection", `rate-limited` says "Too many attempts, try again in a minute", validation errors go onto fields. `detail` can be shown for known types.
- Unexpected errors are logged once (see the `logging` skill) and shown with a generic message.

## 12. Performance

- Measure before optimizing (React DevTools Profiler). The board is the only hot spot in the MVP.
- Wrap `ApplicationCard` in `memo` and keep its props stable (ids and primitives, callbacks from `useCallback` in the widget), so a drag does not re-render every card.
- Filter and group the board with `useMemo` keyed on the query data and filters.
- Lazy-load pages and heavy dialogs; import Lucide icons one by one (`import { Calendar } from 'lucide-react'`).
- Do not add a state library, virtualization or memoization everywhere "just in case" (YAGNI).

## Pre-merge checklist

1. Is each file in the right layer and slice, imported through public APIs?
2. Does every request go through the shared axios instance and parse its response with zod?
3. Do query hooks use the key factory and pass the `signal`? No server data copied into `useState`?
4. Do optimistic mutations cancel, write, roll back, notify and invalidate?
5. Is every form react-hook-form + zod, with limits from the entity config and server errors mapped to fields?
6. Are loading, empty and error states handled as designed?
7. Do styles use tokens only, work in dark mode and at 390 px?
8. Does the board keep one code path for moving, with announcements and a `Move` button that works from the keyboard?
9. Is date logic pure, with `now` passed in?
