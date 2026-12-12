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
