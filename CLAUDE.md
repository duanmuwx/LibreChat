# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

LibreChat is an open-source AI chat platform that integrates multiple AI providers (OpenAI, Anthropic, Google, AWS Bedrock, Azure, etc.) with a ChatGPT-inspired UI. It's a full-stack monorepo built with React, Express, MongoDB, and TypeScript.

**Key Features:**
- Multi-provider AI integration with custom endpoints
- Agents & Tools with Model Context Protocol (MCP) support
- Code Interpreter API for sandboxed code execution
- Web search with content scraping and reranking
- Multimodal file handling and image generation
- Multi-user authentication (OAuth2, LDAP, SAML, OpenID)
- Real-time streaming via Server-Sent Events

## Monorepo Structure

LibreChat uses npm workspaces with the following architecture:

```
LibreChat/
├── api/                    # Backend Express server
├── client/                 # Frontend React application (Vite)
├── packages/
│   ├── data-provider/     # API client & React Query hooks
│   ├── data-schemas/      # Mongoose models & validation
│   ├── api/              # Core backend logic (endpoints, MCP, streaming)
│   └── client/           # Reusable React component library
├── config/               # User management & config scripts
└── e2e/                  # Playwright end-to-end tests
```

**Build Dependencies:** Packages must be built in order:
1. `data-provider` → `data-schemas` → `api` → `client` (package) → `client` (app)

## Common Development Commands

### Installation & Setup
```bash
# Initial install (from root)
npm install

# Update dependencies
npm run update

# Reinstall all dependencies
npm run reinstall
```

### Backend Development
```bash
# Development mode with hot reload
npm run backend:dev

# Production mode
npm run backend

# Debug mode with inspector
npm run backend:inspect
```

### Frontend Development
```bash
# Build packages first (required)
npm run build:packages

# Run dev server
npm run frontend:dev

# Production build
npm run frontend
```

### Testing

**Run All Tests:**
```bash
npm run test:all
```

**Client Tests:**
```bash
# Watch mode
cd client && npm run test

# CI mode (coverage)
npm run test:client
```

**API Tests:**
```bash
# Watch mode
cd api && npm run test

# CI mode
npm run test:api
```

**Package Tests:**
```bash
npm run test:packages:api
npm run test:packages:data-provider
npm run test:packages:data-schemas
```

**E2E Tests:**
```bash
# Local (headless)
npm run e2e

# Local (headed)
npm run e2e:headed

# Debug mode
npm run e2e:debug

# Generate test code
npm run e2e:codegen
```

### Linting & Formatting
```bash
# Check for lint errors
npm run lint

# Auto-fix lint errors
npm run lint:fix

# Format all files with Prettier
npm run format

# Type check (from client or package directory)
npm run typecheck
```

### User Management Scripts
```bash
npm run create-user        # Create new user
npm run list-users         # List all users
npm run reset-password     # Reset user password
npm run ban-user          # Ban a user
npm run delete-user       # Delete a user

# Token balance management
npm run add-balance       # Add tokens to user
npm run set-balance       # Set user balance
npm run list-balances     # List all balances
```

### Database Operations
```bash
npm run reset-meili-sync   # Reset MeiliSearch index sync
npm run flush-cache        # Clear Redis/file cache
npm run reset-terms        # Reset terms of service acceptance
```

### Agent/Prompt Migrations
```bash
# Dry run to preview changes
npm run migrate:agent-permissions:dry-run
npm run migrate:prompt-permissions:dry-run

# Run migrations
npm run migrate:agent-permissions
npm run migrate:prompt-permissions

# Batch migrations (with custom batch size)
npm run migrate:agent-permissions:batch
npm run migrate:prompt-permissions:batch
```

## Architecture Overview

### Client ↔ API Communication Flow

```
React Components
  ↓ (use hooks)
React Query Hooks (packages/data-provider/react-query)
  ↓ (call)
Data Service API (packages/data-provider/src/data-service.ts)
  ↓ (HTTP/SSE)
Express Routes (api/server/routes/)
  ↓ (call)
Controllers (api/server/controllers/)
  ↓ (use)
Business Logic (packages/api/src/) + Models (packages/data-schemas/)
```

**Communication Mechanisms:**
- REST API for CRUD operations
- Server-Sent Events (SSE) for AI response streaming
- React Query for caching, background refetching, optimistic updates

### Backend Server Flow (api/server/index.js)

1. Load environment variables (`.env`)
2. Connect to MongoDB
3. Seed database with initial data
4. Initialize file storage (local/S3/Azure/Firebase)
5. Configure Express middleware stack
6. Set up Passport authentication strategies
7. Register API routes
8. Start HTTP server
9. Initialize background services (MCP, OAuth, migrations)
10. Configure streaming services (Redis or in-memory)

### Key Middleware (api/server/middleware/)

Applied in order:
- Body parsing (`express.json()`, `express.urlencoded()`)
- NoSQL injection protection (`mongoSanitize`)
- CORS, cookies, compression
- Passport authentication
- Route-specific: `requireJwtAuth`, `validateMessageReq`, `checkBan`, rate limiting

### AI Provider Architecture (packages/api/src/endpoints/)

Each AI provider follows this pattern:

```
packages/api/src/endpoints/{provider}/
├── initialize.ts    # Provider setup & configuration
├── llm.ts          # LLM client implementation
├── config.ts       # Model configurations
└── helpers.ts      # Utility functions
```

**Initialization Flow:**
1. `getProviderConfig()` determines which provider to use
2. Calls provider-specific `initialize()` function
3. Returns configured LLM client with options
4. Client handles streaming, tool calling, response formatting

**Supported Providers:**
- `anthropic/` - Claude via Anthropic API or Vertex AI
- `openai/` - GPT models via OpenAI API
- `google/` - Gemini via Google AI Studio or Vertex AI
- `bedrock/` - AWS Bedrock models
- `custom/` - Generic OpenAI-compatible endpoints

### Package Responsibilities

**packages/data-provider:**
- API endpoint functions (CRUD operations)
- React Query hooks for state management
- Type definitions for API requests/responses
- Schema parsers and validators

**packages/api:**
- AI endpoint implementations (Anthropic, OpenAI, Google, etc.)
- MCP server management (`mcp/registry/`, `mcp/MCPManager`)
- Stream processing and SSE handling (`stream/`)
- File handling and CDN integration
- Agent system and tools
- Authentication utilities

**packages/data-schemas:**
- Mongoose model creators (`createModels()`)
- Winston logger configuration
- Database validation schemas
- Key models: User, Conversation, Message, Agent, Preset, File, Transaction

**packages/client:**
- Reusable React UI components
- Theme system (dark/light mode)
- Custom hooks
- SVG icons and localization

### Database (MongoDB via Mongoose)

**Key Models:**
- User, Conversation, Message
- Agent, Preset, Prompt
- File, Transaction
- Session, SharedLink

**Indexing:** Background sync to MeiliSearch for full-text search

**Connection:** Configured via `MONGO_URI` in `.env`

### Authentication

**Strategies (via Passport.js):**
- JWT (`jwtLogin`) - Token-based authentication
- Local (`passportLogin`) - Email/password
- LDAP (`ldapLogin`) - Enterprise directory
- Social OAuth - Google, GitHub, Discord, Facebook, Apple
- SAML/OpenID - Enterprise SSO

**Session Management:**
- Express sessions with Redis or Memorystore
- JWT refresh tokens for persistent login
- Role-Based Access Control (RBAC)

### File Handling

**Storage Backends:**
- Local filesystem
- AWS S3
- Azure Blob Storage
- Firebase Storage

**Processing:**
- Upload via Multer middleware
- Image manipulation via Sharp
- Serving via signed URLs or direct access

### Streaming (Server-Sent Events)

**Client:** `client/src/hooks/SSE/useSSE.ts` - Adaptive SSE with resumption

**Server:** `packages/api/src/stream/` - Stream service with Redis pub/sub or in-memory

**Job Management:** `GenerationJobManager` for long-running AI generations

### Caching

**Layer:** `packages/api/src/cache/`

**Backends:** Redis (via ioredis) or file-based (via keyv-file)

**Use Cases:** Rate limiting, session storage, MCP server caching

### Model Context Protocol (MCP)

**Registry:** `packages/api/src/mcp/registry/MCPServersRegistry`

**Manager:** `packages/api/src/mcp/MCPManager` - Server lifecycle management

**Integration:** Connects external tools and resources to AI agents

## Development Patterns

### Adding a New API Route

1. Create route handler in `api/server/routes/`
2. Add controller logic in `api/server/controllers/`
3. Use existing middleware from `api/server/middleware/`
4. Export route in `api/server/routes/index.js`
5. Register in `api/server/index.js`

### Adding a Client Feature

1. Create React Query hooks in `packages/data-provider/react-query/`
2. Add API service methods in `packages/data-provider/src/data-service.ts`
3. Build UI components using `packages/client` components
4. Manage state with Jotai atoms in `client/src/store/`
5. Integrate in main app via `client/src/components/`

### Adding a New AI Provider

1. Create provider folder in `packages/api/src/endpoints/{provider}/`
2. Implement `initialize.ts` with provider configuration
3. Implement `llm.ts` with chat completion logic
4. Register in `packages/api/src/endpoints/config.ts`
5. Add UI configuration in `librechat.yaml` or environment variables

## Key Conventions

**Module Aliases:**
- `~/*` maps to `api/` root (configured via `module-alias`)
- TypeScript path mapping in each workspace's `tsconfig.json`

**State Management:**
- React Query for server state
- Recoil + Jotai for client state
- Shared types in `packages/data-provider/src/types/`

**Styling:**
- TailwindCSS with custom configuration
- Radix UI for headless components
- Component variants via `class-variance-authority`

**Environment Configuration:**
- `.env` for all configuration (see `.env.example`)
- `librechat.yaml` for AI endpoint configuration
- Feature flags via environment variables

**Code Style:**
- ESLint + Prettier with Tailwind plugin
- Strict TypeScript mode
- Husky pre-commit hooks for linting

## Configuration Files

**`.env`**: Environment variables for server configuration, API keys, database connections, authentication settings

**`librechat.yaml`**: AI endpoint configuration, custom endpoints, model settings (optional, see docs)

**`docker-compose.yml`**: Container orchestration for local development

## Testing Strategy

**Unit Tests:** Jest in each workspace (`api/`, `client/`, `packages/*`)

**Integration Tests:** API routes and database operations in `api/test/`

**E2E Tests:** Playwright tests in `e2e/` directory

**Coverage:** Cobertura and LCOV reports generated during CI

## Important Notes

- Always build `packages/` before building `client/`
- When modifying shared types, rebuild affected packages
- MongoDB and MeiliSearch must be running for full functionality
- Redis is optional but recommended for production (session storage, streaming, caching)
- The system uses both REST and SSE, ensure both are working when testing
- MCP servers run as separate processes managed by the backend
- File uploads require proper storage backend configuration
