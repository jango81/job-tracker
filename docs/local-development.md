# Local development

Last updated: 2026-12-28

Two less common ways to run the project. Do the setup in the [README](../README.md#-getting-started) first: both need a filled-in `apps/api/.env`.

## Run the API in Docker

`make up` builds the production image of the API and starts it with PostgreSQL and Redis. The web app is not included, so run it on the host:

```sh
make up
make migrate   # the API does not run migrations on start
pnpm dev:web   # http://localhost:5173
```

- The health check is `GET http://localhost:3000/api/v1/health`.
- The container always runs in production mode, so it has no Swagger UI.
- `make logs` follows the logs of all containers, `make logs s=api` only those of the API.
- `make up` and `make dev` both use port 3000. Run `make down` before you switch to `make dev`.

## Open the app on a phone

> **Use this only on a trusted network.** The traffic is unencrypted HTTP, and anyone on the network can reach the dev server. The dev proxy also removes the `Secure` attribute from the refresh cookie, because phones drop `Secure` cookies over plain HTTP by IP.

`make dev` serves the web app on localhost only. To reach it from another device:

1. Stop `make dev`, because it uses the same port.
2. Run `make infra` to start PostgreSQL and Redis.
3. Start each app in its own terminal:

   ```sh
   pnpm dev:api                             # terminal 1
   pnpm --filter @job-tracker/web dev:lan   # terminal 2
   ```

4. On a phone on the same Wi-Fi, open the `Network` URL that Vite prints (`http://<LAN IP>:5173`).

If the page does not open, allow Node.js or TCP port 5173 through the computer's firewall.
