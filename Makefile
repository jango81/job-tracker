# Developer shortcuts. Run `make` or `make help` to list the targets.
#
# Needs GNU make. On Windows use Git Bash or WSL, or install it with `choco install make`.
# The recipes need a POSIX shell, so do not run make from cmd.exe or plain PowerShell.

COMPOSE := docker compose --env-file apps/api/.env
# PostgreSQL and Redis of the web e2e suite: test-only values, no env file needed.
E2E_COMPOSE := docker compose -f docker-compose.e2e.yml
API     := pnpm --filter @job-tracker/api
E2E     := pnpm --filter @job-tracker/e2e
ENV_FILE := apps/api/.env
# Named volume of the postgres service ("name: job-tracker" in docker-compose.yml).
POSTGRES_VOLUME := job-tracker_postgres-data

.DEFAULT_GOAL := help

# Checked while the file is parsed, so a missing name fails before infra is started.
ifneq ($(filter migration-generate,$(MAKECMDGOALS)),)
ifndef name
$(error name is required, for example: make migration-generate name=CreateUsers)
endif
endif

.PHONY: help up down logs db infra dev build lint typecheck format test test-e2e \
        e2e e2e-ui e2e-up e2e-down migrate migration-generate migrate-revert db-reset

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*## "} {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

# Compose reads secrets from apps/api/.env; fail early with a clear message.
$(ENV_FILE):
	@echo "Missing $(ENV_FILE). Run: cp apps/api/.env.example $(ENV_FILE) and fill in the empty secrets." >&2
	@exit 1

up: $(ENV_FILE) ## Build and start the full stack (api, postgres, redis, storage) in the background
	$(COMPOSE) up --build -d --wait

down: $(ENV_FILE) ## Stop the stack (data volumes are kept)
	$(COMPOSE) down

logs: $(ENV_FILE) ## Follow the stack logs (limit to one service: make logs s=api)
	$(COMPOSE) logs -f $(s)

db: $(ENV_FILE) ## Start only postgres and redis
	$(COMPOSE) up -d --wait postgres redis

infra: $(ENV_FILE) ## Start only postgres, redis and storage (the api runs on the host)
	$(COMPOSE) up -d --wait postgres redis storage

dev: infra ## Start postgres, redis and storage, then run the api and the web app on the host with hot reload
	pnpm dev

build: ## Build all workspaces
	pnpm build

lint: ## Run the linters (oxlint, and Steiger for the web app)
	pnpm lint

typecheck: ## Type check all workspaces
	pnpm typecheck

format: ## Format the code with Prettier
	pnpm format

test: ## Run the unit tests of all workspaces
	pnpm test

test-e2e: db ## Start postgres and redis, then run the api e2e tests
	$(API) test:e2e

# Turbo builds the api and the web app first (see "@job-tracker/e2e#test:e2e" in turbo.json).
e2e: e2e-up ## Start the e2e postgres and redis, build, then run the web e2e tests (Playwright)
	pnpm exec turbo run test:e2e --filter=@job-tracker/e2e

e2e-ui: e2e-up ## Start the e2e postgres and redis, build, then open the web e2e tests in the Playwright UI
	pnpm exec turbo run build --filter=@job-tracker/web --filter=@job-tracker/api
	$(E2E) test:e2e:ui

e2e-up: ## Start the test-only PostgreSQL and Redis of the web e2e suite (data in memory)
	$(E2E_COMPOSE) up -d --wait

e2e-down: ## Stop and remove the web e2e PostgreSQL and Redis (their data is deleted)
	$(E2E_COMPOSE) down

migrate: db ## Apply pending migrations
	$(API) migration:run

migration-generate: db ## Generate a migration from entity changes: make migration-generate name=CreateUsers
	$(API) migration:generate src/database/migrations/$(name)

migrate-revert: db ## Revert the last applied migration
	$(API) migration:revert

db-reset: $(ENV_FILE) ## Delete ALL postgres data and re-apply the migrations (asks first)
	@printf "This deletes the local postgres volume and all its data. Continue? [y/N] " && \
		read answer && [ "$$answer" = "y" ]
	$(COMPOSE) rm --stop --force postgres
	docker volume rm $(POSTGRES_VOLUME)
	$(MAKE) migrate
