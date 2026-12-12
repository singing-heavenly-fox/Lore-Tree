// Gemini-powered SkillTree generation and boss-fight quizzes
import type { SkillNode, SkillTree } from "../types/tree";
import { normalizeSkillTree } from "./tree";

const API_KEY_STORAGE_KEY = "gemini-api-key";
const MODEL_STORAGE_KEY = "gemini-model";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

function getGeminiEndpoint(model: string): string {
  const selectedModel =
    model.trim().replace(/^models\//, "") || DEFAULT_GEMINI_MODEL;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    selectedModel
  )}:generateContent`;
}

export interface YouTubeMetadata {
  url: string;
  title: string;
  authorName: string;
}

const YOUTUBE_URL_PATTERN =
  /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/watch\?[^\s#]*v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/i;

export function findYouTubeUrl(
  text: string
): { raw: string; clean: string } | null {
  const match = text.match(YOUTUBE_URL_PATTERN);
  if (!match) return null;
  return {
    raw: match[0],
    clean: `https://www.youtube.com/watch?v=${match[1]}`,
  };
}

export function getCleanYouTubeUrl(text: string): string | null {
  return findYouTubeUrl(text)?.clean ?? null;
}

export function isOnlyYouTubeUrl(text: string): boolean {
  const trimmed = text.trim();
  const link = findYouTubeUrl(trimmed);
  if (!link) return false;
  const remaining = trimmed
    .replace(link.raw, "")
    .replace(/^[?&][^\s]*$/, "")
    .trim();
  return remaining.length === 0;
}

interface NoembedResponse {
  title?: string;
  author_name?: string;
  error?: string;
}

export async function fetchYouTubeMetadata(
  youtubeUrl: string
): Promise<YouTubeMetadata> {
  const cleanUrl = getCleanYouTubeUrl(youtubeUrl);
  if (!cleanUrl) {
    throw new Error("That is not a supported YouTube URL.");
  }

  const response = await fetch(
    `https://noembed.com/embed?url=${encodeURIComponent(cleanUrl)}`
  );
  if (!response.ok) {
    throw new Error(
      `Could not fetch YouTube metadata (${response.status}).`
    );
  }

  const data = (await response.json()) as NoembedResponse;
  const title = data.title?.trim();
  if (data.error || !title) {
    throw new Error(data.error || "YouTube metadata was unavailable.");
  }

  return {
    url: cleanUrl,
    title,
    authorName: data.author_name?.trim() || "Unknown channel",
  };
}

type GeminiPart =
  | { text: string }
  | { fileData: { fileUri: string } };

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
      "links": [],
      "resourceUrl": ""
    }
  ],
  "edges": [
    { "source": "another-node-id", "target": "kebab-case-node-id" }
  ]
}

Rules:
- Leave resourceUrl as an empty string unless source-link instructions are provided.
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

  const endpoint = getGeminiEndpoint(model);
  const youtubeLink = findYouTubeUrl(trimmedText);
  let youtube: YouTubeMetadata | null = null;

  if (youtubeLink) {
    try {
      youtube = await fetchYouTubeMetadata(youtubeLink.clean);
    } catch {
      if (isOnlyYouTubeUrl(trimmedText)) {
        throw new Error(
          "Could not fetch metadata for that YouTube video. Paste the video's chapter timestamps from the description so LoreTree can follow the real subject instead of guessing."
        );
      }
    }
  }

  const youtubeRules = youtube
    ? `

YouTube-specific rules:
- The source is the YouTube video "${youtube.title}" by ${youtube.authorName}.
- Treat that title and channel as the authoritative subject. Do not invent a different topic.
- Set every node's "resourceUrl" to "${youtube.url}".
- If chapter timestamps are available in the pasted text, use timestamp links like "${youtube.url}&t=123s" for the matching node; otherwise use the plain video URL.`
    : "";

  const systemPrompt = `${SKILL_TREE_SYSTEM_PROMPT}${youtubeRules}`;
  const metadataText = youtube
    ? `

YouTube video metadata (authoritative):
Title: ${youtube.title}
Channel: ${youtube.authorName}
URL: ${youtube.url}`
    : "";
  const textPart = `${trimmedText}${metadataText}`;

  const parts: GeminiPart[] = [{ text: textPart }];
  if (youtube) {
    parts.push({ fileData: { fileUri: youtube.url } });
  }

  const requestTree = (requestParts: GeminiPart[], useGrounding: boolean) =>
    fetch(`${endpoint}?key=${encodeURIComponent(trimmedKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: requestParts,
          },
        ],
        ...(useGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.7,
          maxOutputTokens: 8192,
        },
      }),
    });

  let response = await requestTree(parts, false);

  // Some models reject native YouTube fileData. Retry text-only with the
  // fetched title/channel, using Google Search grounding when available.
  if (
    !response.ok &&
    youtube &&
    (response.status === 400 || response.status === 404)
  ) {
    const textOnlyParts: GeminiPart[] = [
      {
        text: `${textPart}

Native YouTube video input was unavailable. Use the title and channel metadata above as the authoritative subject.`,
      },
    ];
    response = await requestTree(textOnlyParts, true);
    if (!response.ok) {
      response = await requestTree(textOnlyParts, false);
    }
  }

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

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const QUIZ_SYSTEM_PROMPT = `You are a strict technical instructor creating a short "boss fight" quiz for one skill.

Return ONLY a JSON array with exactly 3 question objects. Do not use markdown, code fences, or commentary.

Each question object must have exactly this shape:
{
  "question": "A sharp, conceptual multiple-choice question.",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correctIndex": 0,
  "explanation": "One short sentence explaining why the correct answer is right."
}

Rules:
- Exactly 3 questions.
- Exactly 4 distinct options per question.
- correctIndex must be an integer from 0 to 3.
- Questions must test understanding and application, not trivia or wording recall.
- Explanations must be one sentence.
- Do not include any extra keys or text outside the JSON array.`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeQuiz(value: unknown): QuizQuestion[] {
  const rawQuestions = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.questions)
      ? value.questions
      : [];
  if (rawQuestions.length !== 3) {
    throw new Error("Gemini did not return exactly 3 quiz questions.");
  }

  return rawQuestions.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new Error(`Quiz question ${index + 1} is malformed.`);
    }

    const question =
      typeof raw.question === "string" ? raw.question.trim() : "";
    const options = Array.isArray(raw.options)
      ? raw.options.filter(
          (option): option is string =>
            typeof option === "string" && option.trim().length > 0
        )
      : [];
    const correctIndex = raw.correctIndex;
    const explanation =
      typeof raw.explanation === "string" ? raw.explanation.trim() : "";

    if (
      !question ||
      options.length !== 4 ||
      typeof correctIndex !== "number" ||
      !Number.isInteger(correctIndex) ||
      correctIndex < 0 ||
      correctIndex > 3 ||
      !explanation
    ) {
      throw new Error(`Quiz question ${index + 1} is invalid.`);
    }

    return {
      question,
      options,
      correctIndex,
      explanation,
    };
  });
}

export async function generateNodeQuiz(
  node: SkillNode,
  treeTitle: string
): Promise<QuizQuestion[]> {
  const apiKey = loadGeminiApiKey();
  if (!apiKey) {
    throw new Error("Add a Gemini API key in Settings first.");
  }

  const endpoint = getGeminiEndpoint(loadGeminiModel());
  const nodeContext = [
    `Tree: ${treeTitle}`,
    `Skill: ${node.title}`,
    `Summary: ${node.description || "No summary provided."}`,
    `User notes: ${node.notes.trim() || "No user notes."}`,
  ].join("\n");

  const response = await fetch(
    `${endpoint}?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: QUIZ_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: nodeContext }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.8,
          maxOutputTokens: 2048,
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
    throw new Error("Gemini returned an empty quiz. Try again.");
  }

  let parsed: unknown;
  try {
    parsed = parseJsonResponse(raw);
  } catch {
    throw new Error("Gemini returned invalid quiz JSON. Try again.");
  }

  return normalizeQuiz(parsed);
}
