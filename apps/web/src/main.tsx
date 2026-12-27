// The only static import: it configures zod. The app is loaded below with a dynamic import, so
// it starts after zod is configured. A static import of the app here would let the bundler
// evaluate the schema modules first, and zod would probe `eval` when they are created.
// See zod-jitless.ts. Do not add static imports of the app to this file.
import './app/zod-jitless';

void import('./app/render-app').then(({ renderApp }) => {
  renderApp();
});
