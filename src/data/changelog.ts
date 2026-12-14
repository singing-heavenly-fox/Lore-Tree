// Permanent in-app changelog. New entries go at the TOP; never rewrite history.
export interface ChangelogEntry {
  id: string;
  date: string;
  title: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    id: "v1.1.2",
    date: "Dec 15, 2026",
    title: "Version 1.1.2",
    changes: [
      "The changelog now opens from the version button; the automatic What's New popup and duplicate menu entry were removed.",
      "The launch splash was slowed to a full ~10s sequence with tap-to-skip, and the reduced-motion shortcut was removed.",
      "Added the per-realm In Realm timer that tracks time spent in each tree.",
      "Added First / Recent / Last jump controls and a collapsible control bar on the skill tree canvas.",
      "Polished the canvas filter, search, Lorebook, FX, and hide/show buttons.",
      "Node dragging is smoother, and manual node positions persist across reloads and backups until Auto-Layout resets them.",
      "The desktop study drawer is wider with an edge-to-edge video, draggable split pane, and Balanced / Theater / Cinema presets persisted locally.",
      "Added Minimize Node, keeping videos and editor state alive in a dock, with support for up to 5 open nodes and a replace-or-cancel prompt for a sixth.",
      "Moved the MiniMap to the top-right so it no longer overlaps the minimized-node dock.",
    ],
  },
  {
    id: "2026-12-15-study-layout-minimize",
    date: "Dec 15, 2026",
    title: "Resizable study view & minimize-to-dock",
    changes: [
      "The desktop study view is wider with an edge-to-edge video player.",
      "Drag the divider to resize the video and notes panes, or use Balanced, Theater, and Cinema presets.",
      "Minimize keeps the node and its video playing in the background; restore from the dock pill at the same timestamp.",
      "The mobile study layout stays stacked, with the minimize dock above the bottom navigation.",
      "No existing storage keys or .loretree.json backup formats were changed.",
    ],
  },
  {
    id: "2026-12-15-smooth-dragging",
    date: "Dec 15, 2026",
    title: "Smoother node dragging",
    changes: [
      "Dragging skill nodes is now smooth and flicker-free.",
      "Manual node positions are preserved across reloads and .loretree.json backups.",
      "Auto-Layout resets manual positions and rebuilds a clean tree layout.",
      "No storage keys, saved data, or backup formats were changed.",
    ],
  },
  {
    id: "2026-12-15-realm-bounties",
    date: "Dec 15, 2026",
    title: "Realm Completion Bounties",
    changes: [
      "Completing every skill in a realm now awards a large one-time XP bounty that scales with the realm's skill count.",
      "Bounty XP is added to both level progress and spendable Armory XP.",
      "Finished realms show a Claim button in the top bar, World Atlas dispatch panel, Grid cards, and the mobile quest feed.",
      "A Realm Conquered celebration appears when the final skill completes a realm.",
      "Existing trees automatically qualify for their scaled bounty, and .loretree.json backups remain compatible.",
      "The maximum skills per realm has been raised to 300.",
    ],
  },
  {
    id: "2026-12-14-modal-layer-notes",
    date: "Dec 14, 2026",
    title: "Modal layering & preview-first notes",
    changes: [
      "Customize Skill and Boss Fight now always open on top of the study drawer.",
      "Escape closes only the topmost modal instead of the drawer underneath.",
      "Boss Fight errors now appear immediately with working Try Again and Close buttons.",
      "Notes open in Preview by default, with Preview | Write ordering; the Lorebook now matches with Preview | Edit.",
      "No storage keys, saved data, or .loretree.json backup formats were changed.",
    ],
  },
  {
    id: "v1.1.1",
    date: "Dec 14, 2026",
    title: "Version 1.1.1 & launch animation",
    changes: [
      "The app now displays its version, starting at v1.1.1.",
      "Added a launch splash animation once per browser session on desktop and mobile, with tap-to-skip.",
      "The displayed version is clickable and opens the changelog.",
      "No storage keys, saved data, or .loretree.json backup formats were changed.",
    ],
  },
  {
    id: "2026-12-14",
    date: "Dec 14, 2026",
    title: "Mobile shell, Armory & Vercel readiness",
    changes: [
      "Added a mobile app shell with a compact top bar, five-tab bottom navigation, and a Mobile Quest Feed with a Feed ↔ Map toggle.",
      "Made the study drawer, Lorebook, Armory, Profile, and generator full-screen touch sheets on phones, including mobile tabs in the study drawer and swipe gestures on cram cards.",
      "Expanded the Armory to five rarity tiers (Common → Mythic), added Legendary/Mythic themes, distinct node-frame shapes, and five connector animation styles.",
      "Added deterministic prerequisite pruning on AI generation and Auto-Layout, plus cleaner edge routing behind opaque node cards.",
      "Added Vercel serverless routes for YouTube metadata, playlist metadata, and transcripts (YouTube Data API v3 → HTML → RSS where applicable).",
      "Existing localStorage data, unlocked items, XP balances, and .loretree.json backups are unchanged and still compatible.",
    ],
  },
  {
    id: "2026-12-13",
    date: "Dec 13, 2026",
    title: "Armory previews & connector polish",
    changes: [
      "Theme cards now show their colour palette, and Preview works for owned items too.",
      "Node frames now render as genuinely different silhouettes, and the Armory previews frames and connectors together.",
      "Added Comet Trail and removed the retired Solid Beam connector while keeping old saves working.",
      "Removed arrowheads from skill-tree connectors and kept edges strictly behind node cards.",
    ],
  },
];

