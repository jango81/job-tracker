---
name: programming-principles
description: General software design principles for Job Tracker, backend and frontend - DRY, KISS, YAGNI, SOLID, separation of concerns, composition over inheritance, Law of Demeter, fail fast, least surprise, boy scout rule and when they conflict. Use whenever designing a feature, choosing between approaches, refactoring, reviewing code, or when asked about "best practices", clean code or design principles, even if the user does not name a specific principle.
---

# Programming principles

Principles are tools for making code easy to change and easy to understand, not rules to apply mechanically. When two principles pull in different directions, pick the one that keeps the code simpler for the next reader. Overapplying a principle (abstracting everything for DRY, splitting everything for SRP) is as harmful as ignoring it.

This skill is language-agnostic and applies to `api/` and `web/`.

## Core principles

### KISS: Keep It Simple

Choose the simplest solution that solves the actual problem. Plain code beats clever code; a loop and an early return beat a dense one-liner.

- Bad: a generic `StrategyFactory` to pick between two status transitions.
- Good: a `switch` on the `Status` enum.

### DRY: Don't Repeat Yourself

Every piece of knowledge (a business rule, a constant, a validation) has one authoritative place. DRY is about duplicated _knowledge_, not duplicated _characters_: two blocks that look alike but change for different reasons should stay separate.

- Extract on the third occurrence (rule of three), when the shape of the abstraction is clear.
- Examples of one source of truth: the `Status` enum shared by validation and logic, a single error response format, one place that checks application ownership.
- A wrong abstraction costs more than a little duplication. If an extracted helper grows boolean flags to handle special cases, inline it back.

### YAGNI: You Aren't Gonna Need It

Build what is needed now. No speculative parameters, layers, config options or extension points for imagined features.

### Separation of concerns

Each part of the system handles one aspect: transport, business logic, persistence, presentation.

- Backend: controllers are thin, logic lives in services, entities stay behind DTOs.
- Frontend: components render, hooks hold state and data fetching, API functions talk HTTP. Business rules do not live inside JSX.

### Single Responsibility (SRP)

A class, function or component has one reason to change. If describing it needs "and", split it. Cohesion matters more than size: a 40-line function with one job is better than four tiny ones that must be read together.

### Law of Demeter (least knowledge)

Talk to your direct collaborators, not to their internals. `application.getUser().getProfile().getEmail()` couples the caller to three classes; ask for what you need through one method or pass the value in.

### Fail fast

Detect invalid state as early as possible and fail loudly: validate at the boundary (Bean Validation on DTOs, schema validation on the frontend), throw specific errors, never swallow exceptions, do not pass `null` around as a signal.

### Principle of least surprise

Code does what its name and signature say. `getX` does not mutate, `isX` returns a boolean, a function does not secretly do I/O. Follow the conventions of the surrounding code rather than introducing a second way of doing the same thing.

### Composition over inheritance

Build behaviour by combining small parts. Inherit only for a real "is-a" relationship. On the frontend this means hooks and composed components instead of component hierarchies.

### Make illegal states unrepresentable

Use the type system to rule out bad data: enums instead of strings (`Status`), records and immutable objects, TypeScript union types and strict mode, `NOT NULL` and foreign keys in the schema. A state that cannot exist needs no check and no bug report.

### Boy Scout rule

Leave the code a little better than you found it, but keep the diff focused. Unrelated refactoring goes in its own commit.

## SOLID

| Letter                      | Meaning                                         | In this project                                                                                                                 |
| --------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **S** Single Responsibility | One reason to change                            | `ApplicationService` moves cards; it does not send email or format HTTP responses                                               |
| **O** Open/Closed           | Extend behaviour without editing stable code    | New behaviour per status goes into new code, not into a growing `if/else` chain. Apply only when a second variant really exists |
| **L** Liskov Substitution   | A subtype works wherever its parent is expected | Do not override a method to throw `UnsupportedOperationException`; if you need to, the inheritance is wrong                     |
| **I** Interface Segregation | Small, focused interfaces                       | Do not force a consumer to depend on methods it does not use; split fat interfaces and props types                              |
| **D** Dependency Inversion  | Depend on abstractions, inject dependencies     | Constructor injection in Spring; pass dependencies as props or hook arguments on the frontend instead of importing globals      |

Do not create an interface for every class "because of D". Add an abstraction when there is a second implementation, a real seam for testing, or a module boundary.

## Other useful rules

- **Tell, don't ask.** Put behaviour next to the data it works on instead of pulling data out to decide elsewhere.
- **Command-query separation.** A method either changes state or returns a value, rarely both.
- **Prefer immutability.** Less shared mutable state means fewer bugs; mutate only when there is a reason.
- **Pure logic at the core, I/O at the edges.** Calculations and mapping are easy to test; side effects live in thin outer layers.
- **Explicit over implicit.** Prefer clear dependencies and named parameters to hidden global state and magic.
- **Optimize last.** Make it correct and readable first, measure, then optimize the proven bottleneck. Premature optimization is a form of YAGNI violation.
- **Don't reinvent the wheel.** Use the standard library, the framework and existing project utilities before writing or adding something new.

## When principles conflict

| Conflict                   | Resolution                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------- |
| DRY vs KISS                | Prefer a little duplication over a complicated shared abstraction                  |
| DRY vs SRP                 | If two similar blocks change for different reasons, keep them separate             |
| YAGNI vs Open/Closed       | Add the extension point when the second case appears, not before                   |
| SRP vs KISS                | Do not split a simple method into many one-line pieces that must be read together  |
| Performance vs readability | Readable by default; optimize only with a measurement and a comment explaining why |

When in doubt, ask: _which choice makes the next change cheaper and the next reader's job easier?_

## Common smells these principles catch

- Copy-pasted blocks with small edits (DRY).
- Classes or functions with "Manager", "Helper", "Util" in the name and many unrelated methods (SRP).
- Parameters, flags or layers nobody uses yet (YAGNI).
- Deep chains like `a.getB().getC().getD()` (Demeter).
- Long `if/else` or `switch` on a type repeated in several places (Open/Closed, missing polymorphism or enum behaviour).
- Strings or ints standing in for a closed set of values (illegal states).
- Business rules inside controllers or React components (separation of concerns).

## Checklist

1. Is this the simplest solution that works (KISS)? Could a newcomer follow it?
2. Is each rule or constant defined in exactly one place, without a premature abstraction (DRY)?
3. Is everything here needed now (YAGNI)?
4. Does each unit have one responsibility and live in the right layer?
5. Does it depend on direct collaborators only, with dependencies injected?
6. Does invalid input fail early and explicitly, and do types rule out bad states?
7. Does the code behave as its names promise, and match the surrounding conventions?
8. Is the change focused, with unrelated cleanup kept out of the diff?
