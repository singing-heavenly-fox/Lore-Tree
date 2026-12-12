// Hardcoded dummy course to test v0.1 visually
// "Learn Python for AI" — 7-node branching tree with two parallel branches
// merging into a final boss node.
import type { SkillTree } from "../types/tree";

export const sampleTree: SkillTree = {
  id: "python-for-ai",
  title: "Learn Python for AI",
  nodes: [
    {
      id: "python-basics",
      title: "Python Basics",
      description:
        "Start your journey. Learn syntax, variables, control flow, and functions.",
      xp: 100,
      prerequisites: [],
      status: "Available",
      notes: "",
      links: [],
    },
    {
      id: "python-data",
      title: "Python for Data",
      description:
        "Work with data structures, comprehensions, and file I/O in Python.",
      xp: 120,
      prerequisites: ["python-basics"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "pandas-numpy",
      title: "Data Manipulation",
      description:
        "Master NumPy arrays and pandas DataFrames for cleaning and analysis.",
      xp: 150,
      prerequisites: ["python-data"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "ai-fundamentals",
      title: "AI Fundamentals",
      description:
        "Understand how AI models learn: data, features, loss, and optimization.",
      xp: 130,
      prerequisites: ["python-basics"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "ml-basics",
      title: "Machine Learning Basics",
      description:
        "Build regression and classification models with scikit-learn.",
      xp: 160,
      prerequisites: ["ai-fundamentals"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "deep-learning",
      title: "Deep Learning",
      description:
        "Train neural networks with PyTorch: CNNs, RNNs, and transformers.",
      xp: 200,
      prerequisites: ["ml-basics"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "ai-capstone",
      title: "AI Engineer Capstone",
      description:
        "Final Boss. Ship an end-to-end AI product using everything you learned.",
      xp: 400,
      prerequisites: ["pandas-numpy", "deep-learning"],
      status: "Locked",
      notes: "",
      links: [],
    },
  ],
  edges: [
    { source: "python-basics", target: "python-data" },
    { source: "python-data", target: "pandas-numpy" },
    { source: "python-basics", target: "ai-fundamentals" },
    { source: "ai-fundamentals", target: "ml-basics" },
    { source: "ml-basics", target: "deep-learning" },
    { source: "pandas-numpy", target: "ai-capstone" },
    { source: "deep-learning", target: "ai-capstone" },
  ],
};
