## Chapel Hymnbook — Product Requirements Document

### 1. Product Overview

**App:** `chapel-hymnbook` — offline-first React Native mobile app for accessing, searching, and engaging with a chapel/church hymn collection.

**Platform:** iOS + Android (Expo managed workflow / Continuous Native Generation). Web is not currently built (see Decision 2).

**Current state:** Phases 1–4 and print/PDF export (#27) implemented, with a few original-brief items deferred (see 4.1 and 4.8). The data layer, browsing/search, favorites/history, settings, sharing, print/PDF export, accessibility, animations, error boundaries, and tests are implemented in `apps/native`. CI and EAS release configuration are in place. The remaining Phase 5 backlog is tracked in GitHub issues (see Roadmap).

---

### 2. Tech Stack (locked)

| Layer        | Choice                                   |
| ------------ | ---------------------------------------- |
| Framework    | React Native 0.81 + Expo 54              |
| Navigation   | expo-router (Drawer → Tabs)              |
| UI           | HeroUI Native + Uniwind (TailwindCSS v4) |
| State/cache  | Drizzle `useLiveQuery` subscriptions + repository Promises (no TanStack Query) |
| Effects/FP   | Effect.TS 3.x                            |
| Local DB     | expo-sqlite v16                          |
| Animations   | React Native Reanimated 4 + Worklets     |
| Haptics      | expo-haptics                             |
| Testing      | Jest (`jest-expo`) + `fast-check`        |
| Validation   | Zod                                      |
| Monorepo     | Turborepo + pnpm                         |

---

### 3. Core Data Model (already defined)

```ts
Hymn { id, title, number, language, content, verses[], chorus?, createdAt, updatedAt }
SearchCriteria { query, searchType: "title"|"number"|"content"|"language" }
```

SQLite tables live in `src/data/database/schema.ts` with migrations in `apps/native/drizzle/` (initial schema, `hymns_fts` FTS5 virtual table, and favorites/history tables).

---

### 4. Feature Requirements

#### 4.1 — Hymn Browsing (P0)

**Goal:** User opens app, sees all hymns, taps to read.

- Hymn list screen — flat list sorted by hymn number
- Each row shows: hymn number (bold), title
- Pull-to-refresh gesture
- Section headers grouped by number range (1–50, 51–100, etc.)
- Hymn detail screen — renders title, each verse numbered, chorus clearly delineated, scroll to end
- Smooth scroll-to-verse navigation anchors
- **Status:** Partial — SQLite repository + seeder, browsable hymn list, and detail screen with numbered verses, chorus, and deep-link route. Grouped section headers, pull-to-refresh, and scroll-to-verse anchors from the original brief are not implemented.

#### 4.2 — Search (P0)

**Goal:** Find hymns instantly by number, title, or lyric content.

- Persistent search bar in header or dedicated Search tab
- Live search with 300ms debounce (Effect.TS program already specced)
- Three modes: by number (exact), by title (prefix/fuzzy), by content (full-text via SQLite FTS5)
- Empty state with helpful prompt
- Highlight matching text in results
- Keyboard dismiss on scroll
- **Status:** Complete — in-list search bar using React `useDeferredValue` prioritization instead of a 300ms Effect debounce; exact number routing, FTS5 title/content search with BM25 title boost, LIKE fallback for non-ASCII input, match highlighting, empty/loading/error states, and keyboard dismiss on drag.

#### 4.3 — Favorites / Bookmarks (P1)

**Goal:** Mark hymns to access quickly without searching.

- Heart/bookmark icon on detail screen header
- Favorites tab or drawer section showing saved hymns
- Persisted in a `favorites` SQLite table (`hymn_id`, `created_at`)
- Badge count on Favorites nav item
- **Status:** Complete — `favorites` table, detail-header toggle, Favorites drawer screen, reactive drawer badge count.

#### 4.4 — Recently Viewed History (P1)

**Goal:** Resume where you left off.

- Last 10 hymns auto-recorded on open
- History section in Drawer or a History tab
- "Continue reading" card on Home screen (last opened hymn)
- Persisted in `history` SQLite table with timestamp
- **Status:** Complete — `history` table with repeat-view UPSERT, auto-record on detail open, History drawer screen, and Continue Reading card on Home.

#### 4.5 — Font Size & Display Settings (P1)

**Goal:** Accessibility for all congregation members.

- Font size slider: Small / Medium / Large / XL
- Font family option: serif vs sans-serif (hymnal feel)
- Line spacing toggle: compact / comfortable
- Settings persisted via `expo-secure-store` (or AsyncStorage)
- Settings screen accessible from Drawer
- **Status:** Complete — Settings drawer screen with font size, font family, and line spacing controls, live preview, and persistence via `expo-secure-store`.

#### 4.6 — Offline-First (P0 — architectural)

**Goal:** App works with zero network on first open.

- Hymn data bundled as JSON asset (`assets/data/hymns.json`) seeded on first launch
- `initializeApp` Effect.TS program runs on boot, seeds DB if empty
- Network-independent — no remote fetch needed
- **Status:** Complete — bundled `hymns.json`, boot migrations + seed, and fully offline operation.

#### 4.7 — Share Hymn (P2)

**Goal:** Share hymn text with others.

- Share sheet via `expo-sharing` or React Native Share API
- Formats: plain text (title + verses) and deep link (`chapel-hymnbook://hymn/42`)
- Deep link scheme already configured in `app.json` (`scheme: "chapel-hymnbook"`)
- **Status:** Complete — native Share sheet with text + deep link (iOS passes the link via `url`; Android includes it in `message`) and the `/hymn/[number]` deep-link route.

#### 4.8 — Home Screen Dashboard (P1)

**Goal:** Meaningful landing page instead of current placeholder.

- "Hymn of the Day" — deterministic daily pick (seeded by date)
- Quick-access: last viewed hymn
- Quick-access: top 3 favorites
- Search entry point
- **Status:** Partial — Home dashboard with UTC-deterministic Hymn of the Day, Continue Reading card, Search entry point, and quick actions. Top-3 favorites quick-access from the original brief is not implemented.

#### 4.9 — Print / Export (P3)

- Export hymn as formatted PDF via `expo-print`
- Useful for printing service sheets
- **Status:** Complete — detail header offers Print (system dialog) and Share / Save PDF; self-contained escaped HTML sheet with chorus and numbered verses, cached as `Hymn-<number>-<title>.pdf` for the system share sheet. Tracked in #27.

---

### 5. Navigation Redesign

Implemented structure:

```
(drawer)
├── Home          → dashboard: Hymn of the Day, Continue Reading, quick actions
├── (tabs)
│   └── Hymns     → full list with in-list search bar
├── Favorites     → saved hymns
├── History       → recently viewed
└── Settings      → font size, font family, line spacing

(stack / modal)
├── hymn/[number] → hymn detail viewer
└── modal         → About (version, library language/count info)
```

---

### 6. Architecture Gaps (resolved)

All gaps from the original Phase 1 plan are resolved:

| Gap                   | File(s)                                        | Resolution                                      |
| --------------------- | ---------------------------------------------- | ----------------------------------------------- |
| No QueryProvider      | `app/_layout.tsx`                              | Replaced by Drizzle `useLiveQuery` subscriptions; no TanStack Query dependency needed |
| HymnRepository stub   | `src/data/repositories/hymn-repository-sqlite.ts` | Implemented with expo-sqlite + Drizzle, including FTS5 search and LIKE fallback |
| HymnPrograms stub     | `src/effects/index.ts`                         | One-shot `initializeDatabaseEffect` in the repository layer; reactive reads moved to live queries |
| No hymn data          | `assets/data/hymns.json`                       | 642 hymns parsed from `hymn.docx`, seeded on first launch |
| FTS5 missing          | `src/data/database/schema.ts`, `drizzle/0001_search_fts.sql` | `hymns_fts` virtual table + sync triggers provisioned |
| Feature modules empty | `app/(drawer)`, `src/components`, `src/utils`  | Screens and shared helpers implemented directly (feature barrels remain placeholders) |
| No favorites table    | `src/data/database/schema.ts`, `drizzle/0002_personalization.sql` | `favorites` table implemented                  |
| No history table      | `src/data/database/schema.ts`, `drizzle/0002_personalization.sql` | `history` table implemented with per-hymn UPSERT |

---

### 7. Roadmap

#### Phase 1 — Foundation (Week 1–2) — ✅ Complete

_Goal: data flows end-to-end, first real screen works_

1. **Hymn dataset** — source/create `assets/data/hymns.json` (standard hymnals are public domain)
2. **DB initialization** — implement `initializeApp` Effect program: create tables + seed hymns
3. **HymnRepository** — concrete SQLite impl: `getAllHymns`, `getHymnById`, `searchHymns`
4. **QueryClient wiring** — add `QueryClientProvider` to root `_layout.tsx`
5. **Hymn list screen** — replace Tab One placeholder with real list using TanStack Query
6. **Hymn detail screen** — route `hymn/[id]`, render verses + chorus

#### Phase 2 — Search & Discovery (Week 3) — ✅ Complete

_Goal: find any hymn in under 3 taps_

7. **FTS5 schema** — add virtual table, populate on seed
8. **Search screen** — replace Tab Two with live search, debounced via Effect.TS
9. **Deep links** — handle `chapel-hymnbook://hymn/:id`
10. **Home dashboard** — hymn of day, last viewed, quick-access favorites card

#### Phase 3 — Personalization (Week 4) — ✅ Complete

_Goal: users curate their experience_

11. **Favorites** — add `favorites` table, toggle UI, favorites drawer screen
12. **History** — add `history` table, auto-record on view, history screen
13. **Settings screen** — font size, font family, line spacing; persist with SecureStore

#### Phase 4 — Polish & Share (Week 5) — ✅ Complete

_Goal: production-ready_

14. **Share hymn** — Share sheet with text + deep link
15. **Accessibility** — VoiceOver/TalkBack labels, minimum touch targets
16. **Animations** — list item enter animations, detail screen transition
17. **Error boundaries** — graceful DB failure screens
18. **Tests** — property-based tests with `fast-check` for search + repository layer (jest-expo already configured)

#### Phase 5 — Extended (Backlog)

Tracked as GitHub issues:

- Print/PDF export — ✅ Complete (#27)
- Sermon notes attached to hymns — #28
- Playlist / service order builder — #26
- Multiple hymnal collections — #25
- Web companion app — #24

---

### 8. Success Metrics

| Metric                               | Target                     |
| ------------------------------------ | -------------------------- |
| Time to open specific hymn by number | < 3 seconds from app open  |
| Search result latency                | < 150ms after debounce     |
| Cold launch time                     | < 2s on mid-range Android  |
| Offline functionality                | 100% — no network required |
| Crash-free sessions                  | > 99.5%                    |

---

### 9. Decisions (formerly Open Questions)

1. **Hymn dataset** — v1 ships the bundled collection parsed from `hymn.docx` (642 hymns across 48 languages; 492 with a chorus). Additional or imported collections are deferred to #25.
2. **Web app** — not in v1 scope. The README no longer references a nonexistent `apps/web`; a web companion is tracked separately in #24.
3. **Multi-language** — the schema already has a nullable `language` column, and the detail/share/About surfaces display it. There is no UI locale switching/translation layer in v1.
4. **Sync** — local-only for v1: favorites and history stay in on-device SQLite. Cloud sync is deferred until explicitly scoped.
5. **Auth** — none for v1 (`auth: none` in `bts.jsonc`). Accounts/auth will only be considered if cloud sync is added.
