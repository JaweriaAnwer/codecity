# CodeCity Studio

**An interactive 3D repository intelligence explorer.** Turn a public GitHub repository into a city: buildings are source files, districts are directories, height represents non-blank lines of code, and roads represent resolved local dependencies.

## Quick start

Requires Node.js 20+; no external npm dependencies.

```bash
npm install
npm test
npm start
```

Open http://localhost:3000. Try the fictional orbit-notes demo, or paste a public GitHub repository URL. For the browser-only static edition, use `npm run start:static` (Python 3 required) and visit port 8000.

To increase GitHub's request allowance for the Node backend, set `GITHUB_TOKEN` in the server environment to your own GitHub token with only the permissions you need. Do not put tokens in browser code, URLs, source control or this ZIP. Use a public-repository-only token; the analyzer rejects repositories marked private.

## Architecture

```text
                       ┌──────────────────┐
                       │ Browser dashboard │
                       └────────┬─────────┘
                                │ POST /api/analyze
                   ┌────────────▼────────────┐
                   │ Node HTTP API (local)   │
                   │ Validation • TTL cache  │
                   │ Concurrency • timeout   │
                   └────────────┬────────────┘
                                │
                     ┌──────────▼──────────┐
                     │ GitHub REST API      │
                     │ Repo → tree → blobs  │
                     └──────────┬──────────┘
                                │
                     ┌──────────▼──────────┐
                     │ Analyzer             │
                     │ LOC • branch score   │
                     │ local import graph   │
                     └──────────┬──────────┘
                                │ JSON graph
                   ┌────────────▼────────────┐
                   │ Interactive city renderer│
                   │ Projection • depth sort │
                   │ Hit testing • color map │
                   └─────────────────────────┘
```

The hosted static edition runs the same analyzer in the browser and directly requests public GitHub API endpoints. The standalone Node edition serves the application and performs analysis on the server using a same-origin JSON API. It uses a bounded in-memory cache, request coalescing, a global concurrent-analysis cap, input validation, and a 45-second timeout. No repository code is executed.

## Engineering details

- Spatial grouping: files are organized by parent directory into a deterministic rectangular district layout.
- Rendering: custom Canvas 2D renderer projects three-dimensional world coordinates onto the screen, performs depth ordering, draws visible facades, and performs polygon hit testing. Orbit, zoom, and map views are supported.
- Static source analysis: counts non-blank lines (comments included) and approximates branch-heavy code using lexical rules; it does not build a full AST.
- Dependency graph: extracts common JS/TS import/export/require syntax, CSS imports, relative HTML script/stylesheet references, and relative Python imports. Resolved edges and reverse edges enable coupling analysis.
- Coverage: up to 30 supported source files ≤100 KB are sampled across directories. Excludes common generated directories and minified JS/CSS. API failures and partial coverage are represented explicitly.
- Safety: validates GitHub URLs; requests only fixed GitHub API endpoints. The backend has a 2 KB JSON request limit, timeouts, no remote code execution, and a bounded cache. Optional tokens remain server-side.
- Export: JSON report includes file metrics, graph links, coverage and methodology. It excludes original source text.
- Accessibility: alternative directory and file lists for selection, keyboard search shortcut, labeled controls, semantic forms and a responsive layout.

## API

`GET /api/health` → JSON service status

`POST /api/analyze` with `Content-Type: application/json`:

```json
{"url":"https://github.com/owner/repository"}
```

Returns repository metadata, sampled files with metrics and code previews, resolved dependencies, coverage and analysis failures. 400 for invalid input, 415 for incorrect content type, 429 for an upstream limit, 503 for server load, 502 for other upstream failures.

## Tests

`npm test` runs Node's built-in test runner. Covers URL validation, line counts and branch scores, dependency resolution in TypeScript and Python, fixture consistency, mocked GitHub partial failures, and backend API safety/health. The tests do not make live GitHub API requests.

## Limitations and next milestones

The city is a visual exploration tool, not an authoritative code-quality assessment. Branch score is a heuristic; dependency resolution is incomplete (aliases, dynamically constructed imports, unsupported syntax, external packages and unsampled files). Public API rate limits can restrict analysis. Demo data is fictional source generated for this project. The current static hosted preview doesn't run the Node server; deploy the standalone edition separately for a backend-hosted version. The current in-memory cache is lost on restart.

Possible enhancements:
1. AST-based analyzers (Tree-sitter or language-specific parsers), unit-tested against actual repositories.
2. Git history overlays, change hotspots, and version-to-version comparison.
3. A queued worker service, persistent reports, server-side OAuth for authorized repositories, and authentication/rate limiting before public backend deployment.
4. Instanced WebGL rendering and spatial indexing for thousands of files.
5. CI pipeline, screenshot demo, and reproducible benchmark on public repositories.

## Portfolio-ready summary

Built a repository explorer that maps public GitHub source files to an interactive 3D city, supports sampled static analysis, local dependency extraction, metric overlays, file-level inspection and report exports. Implemented a custom projection renderer and an optional Node.js API with validation, bounded concurrency, TTL caching and automated tests.

Do not claim use of Three.js, full AST analysis, production-scale performance, or a hosted backend until those features are implemented.
