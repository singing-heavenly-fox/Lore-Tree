// Ready-to-edit No-AI Starter Templates for instant skill tree creation.
import type { SkillChapter, SkillNode, SkillTree } from "../types/tree";
import { assignDistinctPhaseColors } from "./blueprintHelpers";
import { pruneTreePrerequisites } from "./layout";
import { getPhasePaletteToken } from "./phaseColors";

export interface StarterTemplateMeta {
  id:
    | "blank"
    | "course-syllabus"
    | "project-roadmap"
    | "book-tracker"
    | "exam-prep";
  label: string;
  subtitle: string;
  phaseCount: number;
  nodeCount: number;
}

export const OUTLINE_SYNTAX_EXAMPLE = `# Phase 1: Foundations
## Core Concepts [100xp]
Key definitions and mental models to master first.
  - Read chapter overview
  - Summarize key terms in your own words
## Guided Practice [120xp] (req: Core Concepts) [p. 4-9]
  - Complete problems 1-5
  - Check edge cases

# Phase 2: Mastery
## Final Review [boss] [250xp] (req: Guided Practice) [url: https://example.com]
  - Complete timed capstone drill`;

export const STARTER_TEMPLATES: StarterTemplateMeta[] = [
  {
    id: "blank",
    label: "Blank Canvas",
    subtitle: "1 customizable Root Skill to build from scratch",
    phaseCount: 1,
    nodeCount: 1,
  },
  {
    id: "course-syllabus",
    label: "Course / Semester Syllabus",
    subtitle: "4 colored Phase Zones with foundations, practice & Boss Exam",
    phaseCount: 4,
    nodeCount: 10,
  },
  {
    id: "project-roadmap",
    label: "Project Build Roadmap",
    subtitle: "Planning -> Core Build -> Testing -> Ship milestone",
    phaseCount: 4,
    nodeCount: 9,
  },
  {
    id: "book-tracker",
    label: "Book / Textbook Tracker",
    subtitle: "5 chapter phases with reading & summary sub-quests",
    phaseCount: 5,
    nodeCount: 5,
  },
  {
    id: "exam-prep",
    label: "Exam Prep & Drills",
    subtitle: "Core Concepts -> Parallel Problem Sets -> Mock Test Boss",
    phaseCount: 3,
    nodeCount: 8,
  },
];

function makeNode(
  id: string,
  title: string,
  description: string,
  xp: number,
  prerequisites: string[] = [],
  extra: Partial<SkillNode> = {}
): SkillNode {
  return {
    id,
    title,
    description,
    xp,
    prerequisites,
    status: "Locked",
    notes: "",
    links: [],
    resourceUrl: "",
    ...extra,
  };
}

function finalizeTemplate(
  id: string,
  title: string,
  nodes: SkillNode[],
  chapters: SkillChapter[]
): SkillTree {
  return assignDistinctPhaseColors(
    pruneTreePrerequisites({
      id: `${id}-${Date.now()}`,
      title,
      nodes,
      edges: [],
      chapters,
    })
  );
}

export function buildStarterTemplateTree(
  templateId: StarterTemplateMeta["id"]
): SkillTree {
  if (templateId === "blank") {
    return finalizeTemplate(
      "template-blank",
      "Untitled Skill Tree",
      [
        makeNode(
          "root-skill",
          "Root Skill",
          "Click to rename and press Tab to add connected child skills.",
          100
        ),
      ],
      [
        {
          id: "phase-1",
          title: "Phase 1",
          colorToken: getPhasePaletteToken(0),
          nodeIds: ["root-skill"],
        },
      ]
    );
  }

  if (templateId === "course-syllabus") {
    const nodes: SkillNode[] = [
      makeNode(
        "c-found-1",
        "Syllabus & Setup",
        "Gather textbook, tools, and semester schedule.",
        50,
        [],
        {
          subQuests: [
            { id: "sq-1", text: "Review grading rubric", done: false },
            { id: "sq-2", text: "Set up study notes workspace", done: false },
          ],
        }
      ),
      makeNode(
        "c-found-2",
        "Core Definitions",
        "Master foundational vocabulary and first principles.",
        100,
        ["c-found-1"]
      ),
      makeNode(
        "c-core-1",
        "Unit 2 Concepts",
        "Deepen conceptual understanding with worked examples.",
        100,
        ["c-found-2"]
      ),
      makeNode(
        "c-core-2",
        "Problem Set A",
        "Apply Unit 2 concepts to independent exercises.",
        100,
        ["c-core-1"]
      ),
      makeNode(
        "c-core-3",
        "Problem Set B",
        "Practice edge cases and multi-step derivations.",
        100,
        ["c-core-1"]
      ),
      makeNode(
        "c-adv-1",
        "Unit 3 Synthesis",
        "Connect earlier ideas into advanced frameworks.",
        120,
        ["c-core-2", "c-core-3"]
      ),
      makeNode(
        "c-adv-2",
        "Lab / Case Study",
        "Hands-on application or research writeup.",
        120,
        ["c-adv-1"]
      ),
      makeNode(
        "c-exam-1",
        "Formula & Concept Sheet",
        "Consolidate high-yield summaries onto one sheet.",
        100,
        ["c-adv-1"]
      ),
      makeNode(
        "c-exam-2",
        "Past Exam Practice",
        "Simulate real exam pacing under timed conditions.",
        150,
        ["c-exam-1", "c-adv-2"]
      ),
      makeNode(
        "c-exam-boss",
        "Final Exam Boss",
        "Comprehensive capstone mastery check.",
        250,
        ["c-exam-2"],
        { isBoss: true }
      ),
    ];
    return finalizeTemplate("template-course", "Course / Semester Syllabus", nodes, [
      { id: "phase-1", title: "Foundations", colorToken: getPhasePaletteToken(0), nodeIds: ["c-found-1", "c-found-2"] },
      { id: "phase-2", title: "Core Theory & Practice", colorToken: getPhasePaletteToken(1), nodeIds: ["c-core-1", "c-core-2", "c-core-3"] },
      { id: "phase-3", title: "Applied Units", colorToken: getPhasePaletteToken(2), nodeIds: ["c-adv-1", "c-adv-2"] },
      { id: "phase-4", title: "Final Review & Exam", colorToken: getPhasePaletteToken(3), nodeIds: ["c-exam-1", "c-exam-2", "c-exam-boss"] },
    ]);
  }

  if (templateId === "project-roadmap") {
    const nodes: SkillNode[] = [
      makeNode("p-plan-1", "Problem Statement & Scope", "Define MVP goals, target users, and non-goals.", 100),
      makeNode("p-plan-2", "Architecture & Wireframes", "Sketch data models, flows, and component boundaries.", 100, ["p-plan-1"]),
      makeNode("p-build-1", "Core Data Layer", "Implement state, storage, or API foundations.", 120, ["p-plan-2"]),
      makeNode("p-build-2", "Primary UI Workflow", "Build the main interactive user journey.", 120, ["p-build-1"]),
      makeNode("p-build-3", "Edge Cases & Error States", "Handle empty, loading, and failure states cleanly.", 100, ["p-build-1"]),
      makeNode("p-test-1", "Automated Unit Tests", "Cover core logic and regression edge cases.", 120, ["p-build-2", "p-build-3"]),
      makeNode("p-test-2", "Manual QA & Responsive Check", "Test desktop and mobile layouts end-to-end.", 100, ["p-build-2", "p-build-3"]),
      makeNode("p-ship-1", "Docs & Release Notes", "Write clean README setup steps and usage guide.", 100, ["p-test-1", "p-test-2"]),
      makeNode("p-ship-boss", "Launch Milestone", "Deploy production build and verify live health.", 250, ["p-ship-1"], { isBoss: true }),
    ];
    return finalizeTemplate("template-project", "Project Build Roadmap", nodes, [
      { id: "phase-1", title: "Planning", colorToken: getPhasePaletteToken(0), nodeIds: ["p-plan-1", "p-plan-2"] },
      { id: "phase-2", title: "Core Build", colorToken: getPhasePaletteToken(1), nodeIds: ["p-build-1", "p-build-2", "p-build-3"] },
      { id: "phase-3", title: "Testing & Polish", colorToken: getPhasePaletteToken(2), nodeIds: ["p-test-1", "p-test-2"] },
      { id: "phase-4", title: "Ship", colorToken: getPhasePaletteToken(3), nodeIds: ["p-ship-1", "p-ship-boss"] },
    ]);
  }

  if (templateId === "book-tracker") {
    const chapters: SkillChapter[] = [];
    const nodes: SkillNode[] = [];
    for (let ch = 1; ch <= 5; ch += 1) {
      const id = `book-ch-${ch}`;
      nodes.push(
        makeNode(
          id,
          `Chapter ${ch}: Key Takeaways`,
          `Read chapter ${ch}, capture highlights, and write a 5-bullet summary.`,
          100,
          ch === 1 ? [] : [`book-ch-${ch - 1}`],
          {
            isBoss: ch === 5,
            subQuests: [
              { id: `${id}-read`, text: `Read Chapter ${ch}`, done: false },
              { id: `${id}-notes`, text: "Summarize core insights", done: false },
              { id: `${id}-apply`, text: "Write 1 practical takeaway", done: false },
            ],
          }
        )
      );
      chapters.push({
        id: `phase-${ch}`,
        title: `Chapter ${ch}`,
        colorToken: getPhasePaletteToken(ch - 1),
        nodeIds: [id],
      });
    }
    return finalizeTemplate("template-book", "Book / Textbook Tracker", nodes, chapters);
  }

  // exam-prep
  const nodes: SkillNode[] = [
    makeNode("e-core-1", "Concept Audit", "List every tested topic and rank weak areas.", 80),
    makeNode("e-core-2", "High-Yield Summary", "Condense formulas, theorems, and definitions.", 100, ["e-core-1"]),
    makeNode("e-drill-1", "Topic Drill A", "Targeted short-answer or calculation set.", 100, ["e-core-2"]),
    makeNode("e-drill-2", "Topic Drill B", "Practice multi-concept application problems.", 100, ["e-core-2"]),
    makeNode("e-drill-3", "Mistake Log Review", "Re-solve every missed question without hints.", 120, ["e-core-2"]),
    makeNode("e-mock-1", "Full Timed Practice", "Simulate test environment with strict timer.", 150, ["e-drill-1", "e-drill-2", "e-drill-3"]),
    makeNode("e-mock-2", "Final Weak-Spot Fix", "Patch remaining gaps discovered in practice.", 100, ["e-mock-1"]),
    makeNode("e-mock-boss", "Mock Test Boss", "Score target threshold on final dress rehearsal.", 250, ["e-mock-2"], { isBoss: true }),
  ];
  return finalizeTemplate("template-exam", "Exam Prep & Drills", nodes, [
    { id: "phase-1", title: "Core Concepts", colorToken: getPhasePaletteToken(0), nodeIds: ["e-core-1", "e-core-2"] },
    { id: "phase-2", title: "Parallel Problem Sets", colorToken: getPhasePaletteToken(1), nodeIds: ["e-drill-1", "e-drill-2", "e-drill-3"] },
    { id: "phase-3", title: "Mock Test & Review", colorToken: getPhasePaletteToken(2), nodeIds: ["e-mock-1", "e-mock-2", "e-mock-boss"] },
  ]);
}
