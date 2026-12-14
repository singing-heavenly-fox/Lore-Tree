// Permanent in-app changelog. New entries go at the TOP; never rewrite history.
export interface ChangelogEntry {
  id: string;
  date: string;
  title: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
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

