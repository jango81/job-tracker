import { z } from 'zod';

// zod 4 probes `new Function` (eval) when it creates a schema. The production CSP has no
// 'unsafe-eval', so the browser blocks the probe and reports it. `jitless` makes zod skip the
// probe and use its non-eval code paths.
//
// The setting must run before any schema is created. Schemas are created while their modules
// are evaluated, and a module that the entry imports statically is evaluated before the entry's
// own code. So main.tsx imports this module statically, and loads the app with a dynamic import
// after it. A unit test checks that main.tsx keeps that shape.
z.config({ jitless: true });
