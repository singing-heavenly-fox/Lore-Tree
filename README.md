# 🌳 LoreTree

**LoreTree** is a local-first, RPG-inspired skill-tree study app. Build or import a learning tree, unlock skills as you complete their prerequisites, take notes, watch linked study videos, earn XP, master boss-fight quizzes, and spend XP on themes and animated atmosphere patterns.

Everything except AI generation is stored in your browser's `localStorage` — there is no account system or cloud backend.

---

## ✨ Features

- 🌲 **Multi-tree library** — switch, create, import, export, and delete trees
- 🧠 **Interactive skill tree** — React Flow canvas with Dagre auto-layout
- 🔒 **Prerequisite locking** — locked skills cannot be completed early
- ✅ **Progress tracking** — completion, notes, reference links, and XP per tree
- 🎬 **YouTube study links** — embedded video player with timestamp support
- ⚔️ **Boss-fight quizzes** — 3-question AI quizzes with mastery bonuses
- 🏅 **Global profile** — lifetime XP, spendable XP, levels, ranks, streaks, and shields
- 🎨 **Theme shop** — multiple colour themes that restyle the whole interface
- 🌌 **Pattern shop** — animated atmosphere patterns for the canvas
- 📊 **90-day activity heatmap** and streak protection
- 💾 **Offline backups** — download/restore `.loretree.json` save files
- 📝 **Markdown notes export** for the active tree
- 🤖 **AI tree generation** from syllabus text, PDFs, or YouTube links
- 🖥️ **FX toggle** for lower-powered devices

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
| AI | Google Gemini API |

---

## ✅ Prerequisites

- **Node.js** `>= 22.13.0` or `>= 24`  
  Required by the current `pdfjs-dist` release.
- **npm** `>= 10`
- A modern browser with JavaScript, `localStorage`, and HTML5 canvas support
- Internet access for AI generation, YouTube metadata, and Gemini quizzes

No Python environment is required. `requirements.txt` is included as an informational dependency list.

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

AI features use the **Google Gemini API**. You bring your own API key.

1. Open LoreTree.
2. Click **+ New Tree**.
3. Click the **⚙️ gear icon**.
4. Paste a Gemini API key.
5. Optionally change the model name (default: `gemini-3.5-flash-lite`).
6. Optionally add a **YouTube Data API v3 key**.
7. Click **Save**.

Your keys are stored only in your browser's `localStorage` and are **never hardcoded or bundled into the app**.

Without an API key, you can still use the **Copy AI Prompt** fallback and run the prompt in your own Gemini interface.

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
| `gemini-api-key` | Your Gemini API key |
| `gemini-model` | Selected Gemini model |
| `youtube-data-api-key` | Optional YouTube Data API key |
| `loretree-fx-enabled` | Canvas animation toggle |
| `skill-tree` | Legacy v0.1 tree data (migrated automatically) |

### 🔐 Backups

Use the header **Export** menu to:

- Copy the active tree JSON
- Copy a full backup JSON
- Download a full `.loretree.json` backup
- Export active tree notes as Markdown

Restore a backup from **Import → Load file**, or from the **Restore Save** section in the Profile/Shop modal.

> Backups intentionally exclude your Gemini API key.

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

Each node has a title, description, XP value, prerequisites, status, notes, links, and an optional resource URL.

### 🧠 Progress & locking

- A node with unfinished prerequisites is **Locked**.
- A node whose prerequisites are complete is **Available**.
- Completing a node marks it **Completed**.
- The same node cannot award XP twice; rewarded node IDs are tracked globally.

### ⭐ XP & mastery

- Completing a skill grants its XP to both lifetime and spendable totals.
- Passing a boss-fight quiz with at least 2/3 marks the node **Mastered**.
- Mastery grants an extra **+50% XP** once per node.
- Spendable XP is used in the theme and pattern shops.

### 🎨 Themes & patterns

- Colour themes override CSS variables for the entire UI.
- Animated patterns control the canvas particle shapes and physics.
- Both are saved in the global profile and included in backups.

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
4. The cleaned context is sent to Gemini with a strict JSON SkillTree prompt.
5. The response is normalized and validated before being added to the library.

---

## 🗂️ Project Structure

```text
skill-tree-app/
├─ src/
│  ├─ components/
│  │  ├─ ActivityHeatmap.tsx
│  │  ├─ CanvasAtmosphere.tsx
│  │  ├─ GenerateModal.tsx
│  │  ├─ NodeDrawer.tsx
│  │  ├─ QuizModal.tsx
│  │  ├─ ShopModal.tsx
│  │  ├─ SkillEditorModal.tsx
│  │  ├─ SkillNode.tsx
│  │  ├─ TopBar.tsx
│  │  └─ TreeCanvas.tsx
│  ├─ data/
│  │  └─ sampleTree.ts
│  ├─ types/
│  │  └─ tree.ts
│  ├─ utils/
│  │  ├─ aiGenerator.ts
│  │  ├─ clipboard.ts
│  │  ├─ download.ts
│  │  ├─ layout.ts
│  │  ├─ notesExport.ts
│  │  ├─ patterns.ts
│  │  ├─ pdf.ts
│  │  ├─ profile.ts
│  │  ├─ storage.ts
│  │  ├─ themes.ts
│  │  ├─ tree.ts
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
Check your Gemini API key, selected model, quota, and internet connection.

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
