# AGENTS.md - Coding Guidelines for Agentic AI

This document provides essential information for AI coding agents working with this NestJS-based casino games microservice. It outlines build commands, testing procedures, and code style guidelines to maintain consistency and quality.

## Build and Development Commands

### Installation

```bash
npm install          # Install all dependencies
```

### Development

```bash
npm run start        # Start the application in production mode
npm run start:dev    # Start the application in development mode with hot-reload
npm run start:debug  # Start in debug mode with inspector
npm run start:prod   # Start the built application (from dist folder)
```

### Building

```bash
npm run build        # Build the application using NestJS CLI
```

### Linting and Formatting

```bash
npm run lint         # Run ESLint with auto-fix
npm run format       # Format code with Prettier
```

### Testing

```bash
npm run test         # Run all unit tests once
npm run test:watch   # Run tests in watch mode
npm run test:cov     # Run tests with coverage report
npm run test:debug   # Run tests in debug mode
npm run test:e2e     # Run end-to-end tests
```

To run a single test file:

```bash
npx jest src/path/to/test-file.spec.ts
# or
npm test -- src/path/to/test-file.spec.ts
```

## Code Style Guidelines

### General Principles

1. Follow established NestJS patterns and conventions
2. Use dependency injection for all services and providers
3. Maintain clear separation of concerns between modules
4. Write self-documenting code with descriptive variable and function names
5. Keep functions small and focused on a single responsibility

### TypeScript and Typing

- Use TypeScript for all code with strict typing
- Define interfaces for all DTOs and complex data structures
- Use proper generic types where applicable
- Avoid using `any` type - prefer `unknown` when type is truly unknown
- Use `undefined` instead of `null` where possible (project is configured with strictNullChecks: false)

### Module Structure

All modules should follow this pattern:

```
src/
  module-name/
    module-name.controller.ts
    module-name.service.ts
    module-name.module.ts
    module-name.repository.ts (if data access is needed)
    dtos/
      *.dto.ts
    types/
      *.ts
```

### Import Organization

1. Standard Node.js modules (e.g., `path`, `fs`)
2. Third-party libraries (e.g., `@nestjs/*`, `rxjs`, `class-validator`)
3. Project imports in order of:
   - Aliased imports first: `@/*`, `@common/*`, `@modules/*`, `@db/*`
   - Relative path imports: `../`, `./`
4. Separate each group with a blank line
5. Within each group, sort alphabetically

Example:

```typescript
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GamesController } from './games.controller';
import { GamesService } from './games.service';
import { GamesRepository } from './games.repository';
import { Game } from './game.entity';
import { CreateGameDto } from './dto/create-game.dto';
```

### Controller Conventions

- Controllers should be RESTful where possible
- Use appropriate HTTP status codes
- Use NestJS validation with class-validator
- Implement proper error handling with try/catch or exception filters
- Use appropriate HTTP methods (GET, POST, PUT, PATCH, DELETE)
- Use proper response typing with `@ApiResponse()` decorators

### Service Conventions

- Services should encapsulate business logic
- Keep services stateless when possible
- Use repository pattern for data access
- Handle asynchronous operations with RxJS Observables or async/await
- Implement proper error handling and logging

### Naming Conventions

- Use PascalCase for classes, interfaces, and types
- Use camelCase for variables, functions, and methods
- Use UPPER_CASE for constants
- Use descriptive names that clearly indicate purpose
- Use verbs for functions (getUserById, calculateTotal)
- Use nouns for data containers (User, Game, Config)

### Documentation and Comments

- Use JSDoc/TypeDoc comments for all public methods and classes
- Export interfaces and types should be well-documented
- Complex business logic should have inline comments explaining "why" not "what"
- All DTOs should have `@ApiProperty()` decorators for Swagger documentation

### Error Handling

- Use NestJS exception filters and HttpException classes
- Log errors appropriately with context
- Don't expose internal error details to clients
- Use appropriate HTTP status codes in responses

### Dependency Injection

- Use constructor injection exclusively
- Services should be provided in appropriate modules
- Use `@Injectable()` decorator for all services
- Avoid circular dependencies between modules

### Configuration

- Use `@nestjs/config` for environment-based configuration
- Store configuration in `src/config.ts` with appropriate validation
- Use `@Inject(config.KEY) private env: ConfigType<typeof config>` pattern

### Testing

- Write unit tests for all services and utility functions
- Use Jest for testing framework
- Mock external dependencies
- Test both success and error cases
- Use test doubles (mocks, stubs, spies) appropriately
- Each feature should have corresponding unit tests

## Code Examples

### Controller Example

```typescript
import { Controller, Get, Param } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';

@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Get(':id')
  @ApiResponse({ status: 200, type: GameDto })
  @ApiResponse({ status: 404, description: 'Game not found' })
  async getGame(@Param('id') id: string) {
    return this.gamesService.findById(id);
  }
}
```

### Service Example

```typescript
import { Injectable } from '@nestjs/common';

@Injectable()
export class GamesService {
  constructor(private readonly gamesRepository: GamesRepository) {}

  async findById(id: string) {
    try {
      return await this.gamesRepository.findById(id);
    } catch (error) {
      throw new GameNotFoundException(id);
    }
  }
}
```

### Configuration Example

```typescript
// config.ts
import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  port: process.env.PORT || 3000,
  database: {
    host: process.env.DATABASE_HOST,
    port: parseInt(process.env.DATABASE_PORT, 10) || 5432,
  },
}));

// Usage in service
export class GamesService {
  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {}
}
```

### Environment Variables

The application uses the following environment variables:

- `PORT` - Server port (default: 3000)
- `DATABASE_HOST` - Database host
- `DATABASE_PORT` - Database port
- `DATABASE_USER` - Database user
- `DATABASE_PASSWORD` - Database password
- `DATABASE_NAME` - Database name

## Architecture Overview

This is a NestJS-based microservice for casino games management with the following key modules:

1. **Games Module** - Core game management
2. **Webhooks Module** - Integration with external providers
3. **Tenant Restrictions Module** - Multi-tenancy access controls
4. **Auth Module** - Authentication and authorization
5. **Prisma Module** - Database access layer

All database operations are handled through Prisma ORM with a centralized repository pattern.
