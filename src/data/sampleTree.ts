// Built-in sample realm: "Python Essentials".
//
// It doubles as the offline fallback tree, so it must always stay valid even
// when every user tree has been deleted. The id is kept as "python-for-ai" for
// backward compatibility with older saved sample copies.
import type { SkillTree } from "../types/tree";

export const sampleTree: SkillTree = {
  id: "python-for-ai",
  title: "Python Essentials",
  mapPosition: { x: 1240, y: 760 },
  nodes: [
    {
      id: "python-basics",
      title: "Python Foundations",
      description:
        "Start here. Learn syntax, variables, control flow, functions, and the REPL.",
      xp: 100,
      prerequisites: [],
      status: "Available",
      notes: `## Your first Python session

\`\`\`python
name = "Ada"
for n in range(3):
    print(f"{n}: hello, {name}")
\`\`\`

- Indentation defines blocks.
- \`list\`, \`dict\`, \`set\`, and \`tuple\` are your daily tools.
- Functions: \`def greet(name: str) -> str: ...\`

> [!TIP]
> Run \`python -i file.py\` to drop into a REPL with your module already loaded.`,
      links: ["https://docs.python.org/3/tutorial/"],
      resourceUrl: "https://docs.python.org/3/tutorial/",
      subQuests: [
        { id: "py-basics-sq1", text: "Write and run a hello-world script", done: false },
        { id: "py-basics-sq2", text: "Practice if / elif / else", done: false },
        { id: "py-basics-sq3", text: "Write a function with a return value", done: false },
      ],
      recallCards: [
        {
          id: "py-card-basics-1",
          front: "What is the difference between a list and a tuple?",
          back: "Lists are mutable (`[1, 2]`); tuples are immutable (`(1, 2)`).",
          source: "notes",
        },
        {
          id: "py-card-basics-2",
          front: "What does `len()` return for a dict?",
          back: "The number of keys in the dictionary.",
          source: "manual",
        },
      ],
    },
    {
      id: "python-data",
      title: "Collections & Comprehensions",
      description:
        "Work fluently with lists, dicts, sets, slicing, and comprehensions.",
      xp: 120,
      prerequisites: ["python-basics"],
      status: "Locked",
      notes: `## Comprehensions

\`\`\`python
squares = [n * n for n in range(10) if n % 2 == 0]
by_name = {user["name"]: user for user in users}
\`\`\`

Prefer a comprehension when it stays readable; fall back to a loop when it does not.`,
      links: [],
      subQuests: [
        { id: "py-data-sq1", text: "Rewrite a loop as a comprehension", done: false },
        { id: "py-data-sq2", text: "Practice dict.get with defaults", done: false },
      ],
      recallCards: [
        {
          id: "py-card-data-1",
          front: "When is a set the right choice?",
          back: "When you need fast membership checks or unique values, not order.",
          source: "notes",
        },
      ],
    },
    {
      id: "python-oop",
      title: "Classes & Modules",
      description:
        "Structure code with classes, dataclasses, imports, and small modules.",
      xp: 120,
      prerequisites: ["python-basics"],
      status: "Locked",
      notes: `## Small, sharp classes

\`\`\`python
from dataclasses import dataclass

@dataclass
class Card:
    front: str
    back: str
\`\`\`

Keep one responsibility per module and prefer composition over deep inheritance.`,
      links: [],
    },
    {
      id: "pandas-numpy",
      title: "NumPy & pandas",
      description:
        "Master arrays and DataFrames for cleaning, shaping, and exploring data.",
      xp: 150,
      prerequisites: ["python-data"],
      status: "Locked",
      notes: `## Vectorize first

\`\`\`python
import pandas as pd

df = pd.read_csv("sales.csv")
top = df.groupby("region")["revenue"].sum().sort_values(ascending=False)
\`\`\`

Avoid row-by-row loops on DataFrames; use column operations instead.`,
      links: ["https://pandas.pydata.org/docs/"],
      resourceUrl: "https://pandas.pydata.org/docs/",
      subQuests: [
        { id: "py-pandas-sq1", text: "Load and inspect a CSV", done: false },
        { id: "py-pandas-sq2", text: "Group, aggregate, and sort", done: false },
      ],
    },
    {
      id: "ai-fundamentals",
      title: "AI Fundamentals",
      description:
        "Understand how models learn: data, features, loss, and optimization.",
      xp: 130,
      prerequisites: ["python-basics"],
      status: "Locked",
      notes: `## The training loop

1. Make a prediction.
2. Measure the loss.
3. Follow the gradient.
4. Repeat.

Everything else is data quality, architecture, and evaluation.`,
      links: [],
    },
    {
      id: "ml-basics",
      title: "Classical ML",
      description:
        "Build regression and classification models with scikit-learn and evaluate them honestly.",
      xp: 160,
      prerequisites: ["ai-fundamentals", "pandas-numpy"],
      status: "Locked",
      notes: `## Baseline before model

Always compare against a dumb baseline. A model that cannot beat "predict the average" is not ready.`,
      links: ["https://scikit-learn.org/stable/tutorial/"],
      subQuests: [
        { id: "py-ml-sq1", text: "Train a train/test split", done: false },
        { id: "py-ml-sq2", text: "Read a confusion matrix", done: false },
      ],
    },
    {
      id: "deep-learning",
      title: "Deep Learning",
      description:
        "Train neural networks with PyTorch: tensors, autograd, and a first transformer.",
      xp: 200,
      prerequisites: ["ml-basics"],
      status: "Locked",
      notes: `## Tensors all the way down

\`\`\`python
import torch

x = torch.randn(4, 8, requires_grad=True)
loss = (x ** 2).mean()
loss.backward()
\`\`\`

If a shape is wrong, print it. Most deep-learning bugs are shape bugs.`,
      links: ["https://pytorch.org/tutorials/"],
      resourceUrl: "https://pytorch.org/tutorials/",
    },
    {
      id: "python-tooling",
      title: "Environments, APIs & Tests",
      description:
        "Ship reliable Python: virtual environments, HTTP APIs, typing, and pytest.",
      xp: 110,
      prerequisites: ["python-oop"],
      status: "Locked",
      notes: `## A healthy project

- One virtual environment per project.
- Pin dependencies.
- Type the edges of your code.
- Test behaviour, not implementation details.`,
      links: [],
    },
    {
      id: "ai-capstone",
      title: "AI Engineer Capstone",
      description:
        "Final boss. Ship an end-to-end AI product using everything you learned.",
      xp: 400,
      prerequisites: ["deep-learning", "python-tooling"],
      status: "Locked",
      notes: "",
      links: [],
      isBoss: true,
      subQuests: [
        { id: "py-capstone-sq1", text: "Define a real user problem", done: false },
        { id: "py-capstone-sq2", text: "Build and evaluate a prototype", done: false },
        { id: "py-capstone-sq3", text: "Write a short demo and README", done: false },
      ],
    },
  ],
  edges: [
    { source: "python-basics", target: "python-data" },
    { source: "python-basics", target: "python-oop" },
    { source: "python-basics", target: "ai-fundamentals" },
    { source: "python-data", target: "pandas-numpy" },
    { source: "ai-fundamentals", target: "ml-basics" },
    { source: "pandas-numpy", target: "ml-basics" },
    { source: "ml-basics", target: "deep-learning" },
    { source: "python-oop", target: "python-tooling" },
    { source: "deep-learning", target: "ai-capstone" },
    { source: "python-tooling", target: "ai-capstone" },
  ],
};
