# Local development

Last updated: 2026-12-30

Less common ways to run the project, and the storage for company logos. Do the setup in the [README](../README.md#-getting-started) first: everything here needs a filled-in `apps/api/.env`.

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

## Company logo storage

`make infra`, `make dev` and `make up` also start [SeaweedFS](https://github.com/seaweedfs/seaweedfs), an S3-compatible file server that stands in for the hosted storage. It creates the `company-logos` bucket on start. Uploads need a key; anyone who can reach the port can read a file by its address, but cannot list the bucket.

- Address: `http://localhost:8333/company-logos`, reachable from this computer only.
- Files are kept in the `job-tracker_seaweedfs-data` Docker volume.

The storage settings of the API are optional, and logos are off while the two credentials are empty. To set them:

1. In `apps/api/.env`, set `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` to values you make up, for example from `openssl rand -hex 16`. If your file is older, copy the other `S3_*` lines from `apps/api/.env.example`; the API needs all six.
2. Run `make infra` again. The local server takes its key from the same two variables.
3. Restart the API.

> **Never put production keys in this file.** The local server would accept them as its own key, and with a production `S3_ENDPOINT` the API would write to the real bucket.

If port 8333 is already in use, `make infra` and every command that runs it fail, even with logos off. Set another `S3_PORT` in `apps/api/.env`, and use the same port in `S3_ENDPOINT` and `S3_PUBLIC_URL`.

To delete all stored files:

```sh
docker compose --env-file apps/api/.env rm --stop --force seaweedfs
docker volume rm job-tracker_seaweedfs-data
make infra   # starts with an empty bucket
```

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
