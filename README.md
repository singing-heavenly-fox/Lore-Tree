# 🌳 LoreTree

**LoreTree** is a local-first, RPG-inspired skill-tree study app. Build or import a learning tree, unlock skills as you complete their prerequisites, take notes, watch linked study videos, earn XP, master boss-fight quizzes, and spend XP on themes and animated atmosphere patterns.

All app data is stored in your browser's `localStorage`, and AI features call your chosen provider directly. There is no account system or cloud backend.

![LoreTree skill tree canvas](screenshots/skill-tree-canvas.jpg)

---

## ✨ Features

- 🌲 **Multi-tree library** — switch, create, import, export, and delete trees
- 🧠 **Interactive skill tree** — React Flow canvas with Dagre auto-layout
- 🔎 **Quick search & filters** — find nodes by text, status, mastery, rustiness, or notes
- 🔒 **Prerequisite locking** — locked skills cannot be completed early
- ✅ **Progress tracking** — completion, notes, reference links, and XP per tree
- 🧩 **Sub-quests** — per-node mini checklists with progress badges
- ⏱️ **Focus timer** — 10/15/25/50-minute presets, custom durations, and logged study time
- 🎬 **YouTube study links** — embedded video player with timestamp sync and chapters
- ⚔️ **Boss-fight quizzes** — 3-question AI quizzes with mastery bonuses
- 🧠 **AI active recall** — generated practice problems and recall cards
- 🛡️ **Spaced repetition** — rusty-node detection, Reforge reviews, and streak shields
- 🏅 **Global profile** — lifetime XP, spendable XP, levels, ranks, streaks, and shields
- 🎨 **The LoreTree Armory** — 5-tier rarity shop (Common → Mythic) for themes, atmosphere, node frames, connector animations, titles, and sigils
- 🌌 **Atmosphere patterns** — animated canvas particles that follow your equipped theme
- 📊 **90-day activity heatmap** and streak protection
- 💾 **Offline backups** — download/restore `.loretree.json` save files
- 📝 **Markdown notes export** and compiled cheat sheets
- 🤖 **Multi-provider AI** — Gemini, OpenRouter, Groq, OpenAI, or a custom OpenAI-compatible endpoint
- 📄 **AI tree generation** from syllabus text, PDFs, or YouTube links
- 📱 **Mobile-first responsive shell** — compact top bar, thumb-friendly bottom navigation, and full-screen touch modals below 768px
- 📜 **Mobile Quest Feed** — collapsible Available / Rusty / Completed / Locked sections with a Feed ↔ Map toggle
- 🧹 **Self-cleaning trees** — transitive prerequisite reduction runs after AI generation and on Auto-Layout
- 🖥️ **FX toggle** for lower-powered devices
- ⚡ **Performance-minded rendering** — memoized nodes/edges, lazy-loaded modals, and background effects that pause when a modal opens
- 🆕 **In-app changelog** — a one-time "What's New" after each update plus a permanent changelog in the `⋯` menu

---

## 📸 Screenshots

### 🗺️ World Atlas

![World Atlas](screenshots/world-atlas.jpg)

### 🌳 Skill Tree Canvas

![Skill tree canvas](screenshots/skill-tree-canvas.jpg)

### 👤 Character Sheet

![Character sheet](screenshots/character-sheet.png)

### 🏪 The LoreTree Armory

![LoreTree Armory](screenshots/armory.png)

### 📖 Lorebook

![Lorebook](screenshots/lorebook.png)

### 📝 Study Drawer & Notes

![Node study drawer](screenshots/node-study-notes.png)

![Notes preview](screenshots/node-notes-preview.png)

### ✏️ Skill Editing

![Customize skill](screenshots/customize-skill.png)

![Add skill](screenshots/add-skill.png)

---

## 🧰 Tech Stack

| Layer | Technology |
| --- | --- |
| UI | React 19 + TypeScript |
| Build tool | Vite 8 |
| Styling | Tailwind CSS 4 |
| Skill graph | `@xyflow/react` (React Flow) |
| Auto-layout | `@dagrejs/dagre` |
| Icons | `lucide-react` |
| PDF extraction | `pdfjs-dist` |
| AI | Gemini API or any OpenAI-compatible provider (OpenRouter, Groq, OpenAI, Custom) |

---

## ✅ Prerequisites

- **Node.js** `>= 22.13.0` or `>= 24`  
  Required by the current `pdfjs-dist` release.
- **npm** `>= 10`
- A modern browser with JavaScript, `localStorage`, and HTML5 canvas support
- Internet access for AI generation, AI quizzes, and YouTube metadata

No Python environment is required. `requirements.txt` is intentionally a comment-only placeholder so deployment tooling does not mistake the project for a Python package; the real dependency list is `package.json`.

---

## 🚀 Run Locally

From the `skill-tree-app` folder:

```bash
# 1. Install dependencies
npm install

# 2. Start the development server
npm run dev
```

Then open the local URL printed by Vite, usually:

```text
http://localhost:5173
```

### 🏗️ Production build

```bash
npm run build
```

The built files are written to `dist/`.

### 👀 Preview the production build

```bash
npm run preview
```

### 🧹 Lint

```bash
npm run lint
```

---

## 🤖 AI Setup (Optional)

AI features support multiple providers. You bring your own API key.

1. Open LoreTree.
2. Click **+ New Tree**.
3. Click the **⚙️ gear icon**.
4. Choose a **Provider**:
   - Gemini (default) — `gemini-3.5-flash-lite`
   - OpenRouter — `openrouter/auto`
   - Groq — `llama-3.3-70b-versatile`
   - OpenAI — `gpt-4o-mini`
   - Custom OpenAI-compatible endpoint (Ollama, DeepSeek, etc.)
5. Enter that provider's API key and model.
6. For **Custom**, enter the Base URL (e.g. `http://localhost:11434/v1`). The API key can be left blank for local Ollama.
7. Optionally add a **YouTube Data API v3 key**.
8. Click **Save**.

Each provider's settings are stored separately in your browser's `localStorage` and are **never hardcoded or bundled into the app**. The active provider/model is shown as a small pill in the Generate modal.

Without an API key, you can still use the **Copy AI Prompt** fallback and run the prompt in your own AI interface.

---

## 🎬 YouTube Metadata

When a YouTube link is pasted:

- In **development**, the Vite middleware endpoint `GET /api/yt-meta?v=<videoId>` fetches the public YouTube watch page and extracts the title, channel, description, and chapter timestamps.
- On a **static deployment**, that middleware is unavailable. LoreTree can fall back to the YouTube Data API v3 if a key is saved.
- If metadata cannot be fetched and the input is only a URL, LoreTree asks you to paste the video's chapter timestamps instead of guessing the topic.

Timestamp formats supported include:

```text
t=90
t=90s
t=1h2m3s
t=15m20s
t=01:15:10
start=90
```

---

## 💾 Data & Local Storage

LoreTree is local-first. These keys are used in the browser:

| Key | Purpose |
| --- | --- |
| `skill-tree-library` | Saved trees + active tree ID |
| `skill-tree-progress` | Per-tree completion, notes, and links |
| `skill-tree-resource-urls` | Per-node resource URLs |
| `skill-tree-profile` | XP, level data, themes, patterns, streaks, shields |
| `ai-provider-settings` | Active AI provider + each provider's key, model, and base URL |
| `youtube-data-api-key` | Optional YouTube Data API key |
| `loretree-fx-enabled` | Canvas animation toggle |
| `gemini-api-key` / `gemini-model` | Legacy Gemini settings (migrated automatically) |
| `skill-tree` | Legacy v0.1 tree data (migrated automatically) |

### 🔐 Backups

Use the header **⋯** overflow menu to:

- Copy the active tree JSON
- Copy a full backup JSON
- Download a full `.loretree.json` backup
- Compile a cheat sheet (export active tree notes as Markdown)

Restore a backup from **Import data → Load file**, or from the **Restore Save** section in the Profile modal.

> Backups intentionally exclude all AI provider keys and the YouTube Data API key.

---

## 🧭 How It Works

### 🌳 The tree model

A tree contains nodes and edges:

```ts
interface SkillTree {
  id: string;
  title: string;
  nodes: SkillNode[];
  edges: SkillEdge[];
}
```

Each node has a title, description, XP value, prerequisites, status, notes, links, and optional fields for a resource URL, mastery, sub-quests, study minutes, and spaced-repetition review state.

### 🧠 Progress & locking

- A node with unfinished prerequisites is **Locked**.
- A node whose prerequisites are complete is **Available**.
- Completing a node marks it **Completed**.
- The same node cannot award XP twice; rewarded node IDs are tracked globally.

### ⭐ XP & mastery

- Completing a skill grants its XP to both lifetime and spendable totals.
- Passing a boss-fight quiz with at least 2/3 marks the node **Mastered**.
- Mastery grants an extra **+50% XP** once per node.
- Spendable XP is used in the LoreTree Armory for themes, atmosphere patterns, node frames, connector animations, titles, and sigils.

### 🛡️ Spaced repetition

- Completed nodes record when they were last reviewed.
- Review stages use 3, 7, 14, and 30-day intervals.
- Overdue nodes become **Rusty** and can be **Reforged** for +30 XP, advancing their review stage.

### ⏱️ Focus timer

- Each node can run a 10/15/25/50-minute or custom focus timer.
- Completing a timer logs study minutes on that node and awards +50 XP.

### 🎨 Themes & patterns

- Colour themes override CSS variables for the entire UI.
- Animated patterns control the canvas particle shapes and physics.
- Both are saved in the global profile and included in backups.
- Armory items are grouped into five tiers: Common, Rare, Epic, Legendary, and Mythic. Legendary and Mythic themes sit at the top of the progression ladder.

### 📱 Mobile

Below 768px LoreTree switches to a native-app-style shell:

- A 52px top bar with the realm selector, live timer/2× XP pills, and overflow actions.
- A five-tab bottom navigation bar: Skills, Atlas, Lorebook, Armory, Profile.
- The Skills tab defaults to the Mobile Quest Feed (Available, Rusty, Completed, Locked) with a Feed ↔ Map toggle for the pinch-zoom React Flow canvas.
- Modals become full-screen touch sheets, with dedicated mobile tab bars in the study drawer and swipe gestures on cram cards.

The desktop layout at 768px and above is unchanged.

### 🖼️ Canvas atmosphere

`CanvasAtmosphere` renders a themed background layer behind React Flow:

- Drifting radial nebula glows
- A rotating constellation/compass ring
- A DPR-aware canvas particle system
- A cursor spotlight
- Optional FX toggle

### 🤖 AI generation pipeline

1. User pastes syllabus text, a YouTube link, or uploads a PDF.
2. PDF text is extracted client-side with `pdfjs-dist`.
3. YouTube metadata and chapters are fetched when possible.
4. The cleaned context is sent to the active AI provider through `requestStructuredJson()` with a strict JSON SkillTree prompt.
5. The response is normalized, validated, and transitively reduced (redundant prerequisite links are removed) before being added to the library.

---

## 🗂️ Project Structure

```text
skill-tree-app/
├─ src/
│  ├─ components/
│  │  ├─ ActivityHeatmap.tsx
│  │  ├─ AppErrorBoundary.tsx
│  │  ├─ CanvasAtmosphere.tsx
│  │  ├─ ChangelogModal.tsx
│  │  ├─ FocusTimer.tsx
│  │  ├─ GenerateModal.tsx
│  │  ├─ LorebookModal.tsx
│  │  ├─ MobileQuestFeed.tsx
│  │  ├─ NodeDrawer.tsx
│  │  ├─ ProfileModal.tsx
│  │  ├─ QuizModal.tsx
│  │  ├─ ShopModal.tsx
│  │  ├─ SigilIcon.tsx
│  │  ├─ SkillEditorModal.tsx
│  │  ├─ SkillNode.tsx
│  │  ├─ TopBar.tsx
│  │  ├─ TreeCanvas.tsx
│  │  ├─ WorldMap.tsx
│  │  └─ XpToastLayer.tsx
│  ├─ data/
│  │  ├─ changelog.ts
│  │  ├─ sampleTree.ts
│  │  └─ shopCatalog.ts
│  ├─ types/
│  │  └─ tree.ts
│  ├─ utils/
│  │  ├─ aiGenerator.ts
│  │  ├─ clipboard.ts
│  │  ├─ cosmetics.ts
│  │  ├─ download.ts
│  │  ├─ focusTimer.ts
│  │  ├─ layout.ts
│  │  ├─ markdown.ts
│  │  ├─ notesExport.ts
│  │  ├─ patterns.ts
│  │  ├─ pdf.ts
│  │  ├─ profile.ts
│  │  ├─ providers.ts
│  │  ├─ review.ts
│  │  ├─ soundFx.ts
│  │  ├─ storage.ts
│  │  ├─ themes.ts
│  │  ├─ tree.ts
│  │  ├─ useMediaQuery.ts
│  │  └─ youtube.ts
│  ├─ App.tsx
│  ├─ main.tsx
│  └─ index.css
├─ vite.config.ts
├─ package.json
└─ requirements.txt
```

---

## 🛠️ Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |

---

## 🧯 Troubleshooting

**The app shows old or broken profile data**  
Reload the page. Profile data is normalized on load; very old in-memory dev state may need a full refresh.

**AI generation fails**  
Check the active provider’s API key, model, quota, and internet connection. For a Custom provider, verify the Base URL is reachable (for Ollama, usually `http://localhost:11434/v1`).

**YouTube metadata does not load**  
The `/api/yt-meta` middleware only runs during local development. On static hosting, add a YouTube Data API v3 key.

**PDF text extraction returns nothing**  
The PDF may be a scanned image. LoreTree extracts selectable text only.

**Copy buttons do not work**  
Clipboard access requires a secure context (`localhost` or HTTPS).

**Node engine warning during install**  
Upgrade to Node.js `22.13+` or `24+`.

---

## 📌 Notes

- No backend is required for the core app.
- No account or cloud sync is used.
- Clearing browser storage removes your local saves unless you exported a backup.
- AI features require your own API key and internet access.
