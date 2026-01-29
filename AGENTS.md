# AGENTS.md - Coding Guidelines for ms-casino-games

This document outlines build commands, testing procedures, and code style guidelines for AI coding agents working with this NestJS-based casino games microservice.

## Build and Development Commands

### Installation & Execution

```bash
npm install          # Install dependencies
npm run start:dev    # Start in development mode with hot-reload
npm run build        # Build the application
```

### Prisma Operations

- **Split Schema:** Models are in `prisma/schema/*.prisma`.
- **Generation:** `npx prisma generate` after schema changes.
- **Studio:** `npx prisma studio` to view data.

### Testing & Quality

- **Unit Tests:** `npm run test`
- **Single Test:** `npx jest src/path/to/test-file.spec.ts`
- **Lint & Format:** `npm run lint` / `npm run format`

## Code Style Guidelines

### General Principles

- **NestJS Architecture:** Follow Modules > Controllers > Services > Repositories.
- **Dependency Injection:** Use constructor-based DI exclusively.
- **Typing:** Use strict TypeScript. Avoid `any`. Define interfaces for DTOs and models.
- **Environment:** Use `src/config.ts` and `src/env-schema.ts`. Inject config with `@Inject(config.KEY)`.

### Module Structure

Each feature module in `src/` should follow:

```
src/module-name/
  module-name.controller.ts
  module-name.service.ts
  module-name.repository.ts
  dtos/             # Input validation with class-validator
  types/            # Internal interfaces and types
```

### Import Organization

1. Node.js built-ins.
2. NestJS and third-party libraries.
3. Aliased internal imports:
   - `@/*` -> `src/`
   - `@common/*` -> `src/common/`
   - `@db/*` -> `src/database/`
4. Relative imports (`./`, `../`) for files within the same module.
   _Sort alphabetically within groups and separate groups with a blank line._

### Conventions

- **Naming:** PascalCase (Classes/Interfaces), camelCase (Variables/Methods), UPPER_CASE (Constants).
- **Error Handling:** Use `HttpException` and its subclasses (e.g., `NotFoundException`, `BadRequestException`).
  ```typescript
  throw new HttpException('Message', HttpStatus.BAD_REQUEST);
  ```
- **Logging:** Use `@nestjs/common` `Logger` with a context name.
- **Swagger:** Decorate DTOs with `@ApiProperty()` and controllers with `@ApiResponse()`. Access docs at `/api/docs`.
- **Database:** All DB operations MUST go through the Repository pattern using `PrismaService`.
- **Async:** Use `async/await` for asynchronous operations. Prefer `lastValueFrom` when working with RxJS Observables from `HttpService`.
- **Validation:** Use `ValidationPipe` with `transform: true` and `forbidNonWhitelisted: true`.

### Global Configuration & Standards

- **Timezone:** Forced to UTC via `process.env.TZ = 'UTC'` in `main.ts` for regulatory compliance (GLI).
- **API Versioning:** Global prefix is `api/v1`.
- **Error Filtering:** `GlobalErrorHandler` is applied globally to catch and format exceptions.
- **Raw Body:** Available on the request object as `req.rawBody` (useful for webhook signature verification).

### Configuration

Environment variables are managed through a validated configuration object:

- Define schema in `src/env-schema.ts`.
- Register in `src/config.ts`.
- Usage:

  ```typescript
  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {}
  // Access: this.env.softswiss.CASINO_ID
  ```

- **Logging:** Use `@nestjs/common` `Logger` with a context name.
- **Swagger:** Decorate DTOs with `@ApiProperty()` and controllers with `@ApiResponse()`.
- **Database:** All DB operations MUST go through the Repository pattern using `PrismaService`.
- **Async:** Use `async/await` for asynchronous operations. Prefer `lastValueFrom` when working with RxJS Observables from `HttpService`.

### Configuration

Environment variables are managed through a validated configuration object:

- Define schema in `src/env-schema.ts`.
- Register in `src/config.ts`.
- Usage:
  ```typescript
  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {}
  // Access: this.env.softswiss.CASINO_ID
  ```

### Testing Guidelines

- **Unit Tests:** Place next to the file being tested (e.g., `module.service.spec.ts`).
- **Mocks:** Use `@nestjs/testing` `Test.createTestingModule` and `.overrideProvider()`.
- **Coverage:** Aim for high coverage on business logic in services.

## Architecture Overview

Key modules include:

- **Games:** Core catalog, sessions, and management.
- **Softswiss:** Primary provider integration (Launcher, Demo, Real).
- **Webhooks:** Handler for external provider callbacks (Softswiss, etc.).
- **Freespins:** Promotion and bonus management.
- **Tenant-Restrictions:** Multi-tenancy access control.
- **Common:** Shared services (Players, Geolocation, HTTP clients, Game Restrictions).
- **Sync:** Game data synchronization logic from external APIs.
- **GLI Reports:** Regulatory reporting for different jurisdictions.
- **Database:** Prisma integration and repositories.

## Example Controller

```typescript
@ApiTags('Games')
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get game by ID' })
  @ApiResponse({ status: 200, type: GameDto })
  findOne(@Param('id') id: string) {
    return this.gamesService.findById(id);
  }
}
```
