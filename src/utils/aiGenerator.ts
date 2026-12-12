// Gemini-powered conversion of syllabus text into a SkillTree
import type { SkillTree } from "../types/tree";
import { normalizeSkillTree } from "./tree";

const API_KEY_STORAGE_KEY = "gemini-api-key";
const MODEL_STORAGE_KEY = "gemini-model";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const SKILL_TREE_SYSTEM_PROMPT = `You are a curriculum designer who converts syllabus text or YouTube playlist lists into a SkillTree JSON object.

Return ONLY one JSON object. Do not use markdown, code fences, or commentary.

The JSON must have exactly this shape:
{
  "id": "kebab-case-unique-tree-id",
  "title": "Short descriptive tree title",
  "nodes": [
    {
      "id": "kebab-case-node-id",
      "title": "Node title",
      "description": "One or two sentences about what is learned.",
      "xp": 100,
      "prerequisites": ["another-node-id"],
      "status": "Locked",
      "notes": "",
      "links": []
    }
  ],
  "edges": [
    { "source": "another-node-id", "target": "kebab-case-node-id" }
  ]
}

Rules:
- Generate 10 to 20 nodes in total.
- Include exactly one final boss/capstone node that depends on the ends of the main branches.
- Foundation nodes must have an empty prerequisites array.
- Prerequisites must reference node ids that exist in the same JSON. Never self-reference. Never create cycles.
- Build logical parallel branches when the topics allow it, then merge them into the capstone.
- Every prerequisite relationship must also appear as an edge (source = prerequisite, target = dependent node).
- Use realistic XP values that increase with difficulty, roughly 60 to 500.
- Every node must use status "Locked", notes "", and links [].
- All ids must be unique kebab-case strings.
- Do not include any extra keys.`;

export function buildAiPrompt(sourceText: string): string {
  return `${SKILL_TREE_SYSTEM_PROMPT}

Syllabus / playlist content:
${sourceText}`;
}

export function loadGeminiApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveGeminiApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (trimmed) {
    localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
  }
}

export function loadGeminiModel(): string {
  try {
    return localStorage.getItem(MODEL_STORAGE_KEY)?.trim() || DEFAULT_GEMINI_MODEL;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function saveGeminiModel(model: string): void {
  const trimmed = model.trim();
  if (trimmed) {
    localStorage.setItem(MODEL_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(MODEL_STORAGE_KEY);
  }
}

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: { text?: string }[];
    };
  }[];
}

function parseJsonResponse(raw: string): unknown {
  const withoutFence = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  return JSON.parse(withoutFence);
}

export async function generateSkillTreeFromText(
  sourceText: string,
  apiKey: string,
  model: string = loadGeminiModel()
): Promise<SkillTree> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Add a Gemini API key in Settings first.");
  }

  const trimmedText = sourceText.trim();
  if (!trimmedText) {
    throw new Error("Paste a syllabus or playlist before generating.");
  }

  const selectedModel =
    model.trim().replace(/^models\//, "") || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    selectedModel
  )}:generateContent`;

  const response = await fetch(
    `${endpoint}?key=${encodeURIComponent(trimmedKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SKILL_TREE_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: trimmedText }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.7,
          maxOutputTokens: 8192,
        },
      }),
    }
  );

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240);
    throw new Error(
      `Gemini request failed (${response.status}). ${detail || "Check your API key."}`
    );
  }

  const data = (await response.json()) as GeminiResponse;
  const raw = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!raw) {
    throw new Error("Gemini returned an empty response. Try again.");
  }

  let parsed: unknown;
  try {
    parsed = parseJsonResponse(raw);
  } catch {
    throw new Error("Gemini returned invalid JSON. Try again.");
  }

  const tree = normalizeSkillTree(parsed);
  if (!tree) {
    throw new Error(
      "Gemini returned JSON that is not a valid SkillTree (it needs an id, title, and nodes)."
    );
  }

  return tree;
}
