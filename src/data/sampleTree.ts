// Hardcoded dummy course to test v0.1 visually
import { SkillTree } from "../types/tree";

export const sampleTree: SkillTree = {
  nodes: [
    {
      id: "root",
      title: "Foundations",
      description: "Start here. Learn the basics of the craft.",
      xp: 100,
      prerequisites: [],
      status: "Available",
      notes: "",
      links: [],
    },
    {
      id: "node-a",
      title: "Core Concepts",
      description: "Dive into the fundamental principles.",
      xp: 150,
      prerequisites: ["root"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "node-b",
      title: "Intermediate Techniques",
      description: "Build on the core concepts.",
      xp: 200,
      prerequisites: ["node-a"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "node-c",
      title: "Advanced Mastery",
      description: "Capstone skill of the tree.",
      xp: 300,
      prerequisites: ["node-b"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "node-d",
      title: "Side Quest",
      description: "An optional branch skill.",
      xp: 80,
      prerequisites: ["root"],
      status: "Locked",
      notes: "",
      links: [],
    },
  ],
  edges: [
    { source: "root", target: "node-a" },
    { source: "root", target: "node-d" },
    { source: "node-a", target: "node-b" },
    { source: "node-b", target: "node-c" },
  ],
};
