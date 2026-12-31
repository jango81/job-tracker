# Local development

Last updated: 2026-12-31

The local logo storage, and two less common ways to run the project. Do the setup in the [README](../README.md#-getting-started) first: both need a filled-in `apps/api/.env`.

## Logo storage

`make infra` (so also `make dev`) and `make up` start a `storage` service: SeaweedFS, an S3-compatible store for company logos, defined in [`docker-compose.yml`](../docker-compose.yml). The first start pulls about 300 MB, and a start can take up to about 40 s.

| Setting    | Value                      |
| ---------- | -------------------------- |
| Address    | `http://127.0.0.1:8333`    |
| Region     | `us-east-1`                |
| Bucket     | `company-logos`            |
| Access key | `job-tracker-local`        |
| Secret key | `job-tracker-local-secret` |

- The bucket is created automatically. The key and secret are throwaway values for local use only, kept in [`docker/seaweedfs/s3.json`](../docker/seaweedfs/s3.json).
- The port is fixed and published on `127.0.0.1` only.
- Anyone who can reach the port can read an object by its key, but cannot list, write or delete. The access key can only read and write objects in this bucket.
- The files are in the Docker volume `job-tracker_storage-data`. They survive restarts and `make down`, and `make db-reset` does not touch them.
- To save logos with `make dev`, copy the values above into the `S3_*` variables of `apps/api/.env`. They are blank in `.env.example`, which keeps logos off. New logos are found only by [autofill](../apps/api/docs/vacancy-extraction.md), which needs the `LLM_*` variables too.
- The Vite dev server proxies `/logos/<key>` to this storage; `LOGO_PROXY_TARGET` points it elsewhere ([`vite.config.ts`](../apps/web/vite.config.ts)).
- The API in Docker (`make up`) keeps logos off: `localhost` there is the container itself, and the API refuses plain HTTP to other hosts. Use `make dev` for logos.

## Run the API in Docker

`make up` builds the production image of the API and starts it with PostgreSQL, Redis and the logo storage. The web app is not included, so run it on the host:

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
2. Run `make infra` to start PostgreSQL, Redis and the logo storage.
3. Start each app in its own terminal:

   ```sh
   pnpm dev:api                             # terminal 1
   pnpm --filter @job-tracker/web dev:lan   # terminal 2
   ```

4. On a phone on the same Wi-Fi, open the `Network` URL that Vite prints (`http://<LAN IP>:5173`).

If the page does not open, allow Node.js or TCP port 5173 through the computer's firewall.
