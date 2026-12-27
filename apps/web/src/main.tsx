// zod is configured first, before any schema module is evaluated (see zod-jitless.ts). The app is
// loaded after it by a dynamic import, so a failed load shows a message on #root (start-app.ts).
// Do not add static imports of the app to this file.
import './app/zod-jitless';
import { startApp } from './app/start-app';

void startApp(() => import('./app/render-app'));
