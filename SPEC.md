# Skill Tree App — Product Blueprint (v0.1)

## Overview
A visual RPG-styled skill tree built with React Flow. Users unlock nodes as they progress, earn XP, take notes, and mark skills complete. Progress and notes persist in localStorage.

## Stack
- React + TypeScript (Vite)
- React Flow for node/edge rendering
- Dagre for automatic tree layout
- localStorage for persistence

## Data Structure (see `src/types/tree.ts`)
- **Node**: id, title, description, xp, position, prerequisites, status (Locked | Available | Completed), notes, links
- **Edge**: source, target
- **Progress**: completed node ids, xp total, notes by node id, links by node id

## Components
- **SkillNode.tsx** — RPG-styled node card with status styling (Locked / Available / Completed)
- **TreeCanvas.tsx** — React Flow wrapper rendering nodes & connections
- **NodeDrawer.tsx** — Slide-out side panel for notes, links, and "Mark Complete"
- **TopBar.tsx** — Progress bar, XP counter, and "Import/Reset" buttons

## App Flow (see `src/App.tsx`)
1. Load sample tree data + persisted progress from localStorage
2. Dagre layout computes node positions
3. React Flow renders the tree; clicking a node opens NodeDrawer
4. Marking a node complete updates progress, XP, and unlocks dependents
5. TopBar reflects aggregate progress

# SkillTree Forge — Product Spec (v0.1)

## Goal
An interactive RPG-style Skill Tree web app where learners visually track progress through a course or playlist. Dark-mode, local-first, zero login required.

## Core Rules (v0.1)
1. **Unlock Logic:**
   - A node with empty `prerequisites` starts as `available`.
   - A node becomes `available` only when ALL of its `prerequisites` are `completed`.
   - Otherwise, it is `locked`.
2. **Visual States (Dark RPG Theme):**
   - `locked`: Dimmed slate card, lock icon, dashed muted edges.
   - `available`: Glowing cyan/amber border, clickable, subtle hover lift.
   - `completed`: Emerald/gold border, checkmark icon, glowing solid edges.
3. **Interactions:**
   - Clicking ANY node opens `NodeDrawer` on the right.
   - Inside `NodeDrawer`, users see the title, summary, optional resource link, an editable Markdown/plain-text notes box, and a "Mark Complete / Undo" button (disabled if node is locked).
   - Completing a node updates the TopBar XP counter and progress percentage immediately.
4. **Persistence:**
   - Save the entire `SkillTree` state to `localStorage` automatically on every change.
   - Include a "Reset Progress" button in `TopBar`.

## Constraints
- Keep components modular per the folder structure.
- Use `@xyflow/react` with `@dagrejs/dagre` for top-to-bottom auto-layout.
- Do NOT add a backend or login screen in v0.1.


Before each execution ASK and EXPLORE with me for various options suitable for proceeding forward before starting to build.