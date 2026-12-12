// Multi-provider AI generation for trees, quizzes, and recall tools
import type { SkillNode, SkillTree } from "../types/tree";
import { normalizeSkillTree } from "./tree";
import { parseTimestampToSeconds, parseYouTubeUrl } from "./youtube";
import { getActiveProvider, loadAIConfig, saveAIConfig } from "./storage";
import {
  AI_PROVIDER_PRESETS,
  type AIProviderId,
  type AIProviderSettings,
} from "./providers";

const YOUTUBE_API_KEY_STORAGE_KEY = "youtube-data-api-key";
export const DEFAULT_GEMINI_MODEL =
  AI_PROVIDER_PRESETS.gemini.defaultModel;

function getGeminiEndpoint(model: string): string {
  const selectedModel =
    model.trim().replace(/^models\//, "") || DEFAULT_GEMINI_MODEL;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    selectedModel
  )}:generateContent`;
}

export interface ChapterMarker {
  seconds: number;
  topic: string;
}

export interface YouTubeMetadata {
  url: string;
  title: string;
  authorName: string;
  description: string;
  chapters: ChapterMarker[];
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
    description: "",
    chapters: [],
  };
}

interface YouTubeMetaResponse {
  title?: string;
  author?: string;
  description?: string;
  chapters?: { timeLabel?: string; seconds?: number; topic?: string }[];
}

function normalizeFetchedChapters(value: unknown): ChapterMarker[] {
  if (!Array.isArray(value)) return [];

  const chapters: ChapterMarker[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const topic =
      typeof record.topic === "string" ? record.topic.trim() : "";
    if (!topic) continue;

    const seconds =
      typeof record.seconds === "number" && Number.isFinite(record.seconds)
        ? Math.max(0, Math.floor(record.seconds))
        : parseTimestampToSeconds(
            typeof record.timeLabel === "string" ? record.timeLabel : ""
          );

    chapters.push({ seconds, topic });
  }

  return chapters.sort((a, b) => a.seconds - b.seconds);
}

export function loadYouTubeApiKey(): string {
  try {
    return localStorage.getItem(YOUTUBE_API_KEY_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveYouTubeApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (trimmed) {
    localStorage.setItem(YOUTUBE_API_KEY_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(YOUTUBE_API_KEY_STORAGE_KEY);
  }
}

export async function fetchYouTubeContext(
  videoId: string
): Promise<YouTubeMetadata | null> {
  const cleanUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // Preferred: the Vite dev middleware that reads the public watch page.
  try {
    const response = await fetch(
      `/api/yt-meta?v=${encodeURIComponent(videoId)}`
    );
    if (response.ok) {
      const data = (await response.json()) as YouTubeMetaResponse;
      const title = data.title?.trim() ?? "";
      const authorName = data.author?.trim() ?? "";
      const description = data.description ?? "";
      const chapters = normalizeFetchedChapters(data.chapters);

      if (title || description || chapters.length > 0) {
        return {
          url: cleanUrl,
          title: title || "YouTube video",
          authorName: authorName || "Unknown channel",
          description,
          chapters,
        };
      }
    }
  } catch {
    // Static deployments do not have the middleware; try the API fallback.
  }

  // Fallback: YouTube Data API v3 (a saved data key, or the Gemini key).
  const apiKey = loadYouTubeApiKey() || loadGeminiApiKey();
  if (apiKey) {
    try {
      const response = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(
          videoId
        )}&key=${encodeURIComponent(apiKey)}`
      );
      if (response.ok) {
        const data = (await response.json()) as {
          items?: {
            snippet?: {
              title?: string;
              channelTitle?: string;
              description?: string;
            };
          }[];
        };
        const snippet = data.items?.[0]?.snippet;
        if (snippet) {
          const description = snippet.description ?? "";
          return {
            url: cleanUrl,
            title: snippet.title?.trim() || "YouTube video",
            authorName: snippet.channelTitle?.trim() || "Unknown channel",
            description,
            chapters: parseChapterMarkers(description),
          };
        }
      }
    } catch {
      // Fall through to the noembed title lookup.
    }
  }

  // Last resort: fetch at least the real title/channel from noembed.
  try {
    return await fetchYouTubeMetadata(cleanUrl);
  } catch {
    return null;
  }
}

type GeminiPart =
  | { text: string }
  | { fileData: { fileUri: string } };

function parseChapterMarkers(text: string): ChapterMarker[] {
  const chapters: ChapterMarker[] = [];

  for (const line of text.split(/\r?\n/)) {
    const match = line.match(
      /^\s*(?:[-*•]\s*)?\[?(\d{1,2}(?::\d{2}){1,2})\]?\s*[-–—:.)]?\s*(.+?)\s*$/
    );
    if (!match) continue;

    const topic = match[2].replace(/^[-–—:.)\s]+/, "").trim();
    if (!topic) continue;

    chapters.push({
      seconds: parseTimestampToSeconds(match[1]),
      topic,
    });
  }

  return chapters.sort((a, b) => a.seconds - b.seconds);
}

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
  return loadAIConfig().providers.gemini.apiKey;
}

export function saveGeminiApiKey(apiKey: string): void {
  const config = loadAIConfig();
  config.providers.gemini = {
    ...config.providers.gemini,
    apiKey: apiKey.trim(),
  };
  saveAIConfig(config);
}

export function loadGeminiModel(): string {
  return (
    loadAIConfig().providers.gemini.model.trim() || DEFAULT_GEMINI_MODEL
  );
}

export function saveGeminiModel(model: string): void {
  const config = loadAIConfig();
  config.providers.gemini = {
    ...config.providers.gemini,
    model: model.trim() || DEFAULT_GEMINI_MODEL,
  };
  saveAIConfig(config);
}

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: { text?: string }[];
    };
  }[];
}

interface OpenAICompatibleResponse {
  choices?: {
    message?: {
      content?: string;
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

interface StructuredJsonRequest {
  systemPrompt: string;
  userText: string;
  geminiParts?: GeminiPart[];
  maxOutputTokens?: number;
  temperature?: number;
}

async function requestGeminiJson(
  request: StructuredJsonRequest,
  settings: AIProviderSettings,
  model: string
): Promise<unknown> {
  const apiKey = settings.apiKey.trim();
  if (!apiKey) {
    throw new Error("Gemini API key is missing in Settings.");
  }

  const endpoint = getGeminiEndpoint(model);
  const parts = request.geminiParts ?? [{ text: request.userText }];
  const maxOutputTokens = request.maxOutputTokens ?? 4096;
  const temperature = request.temperature ?? 0.7;

  const send = (requestParts: GeminiPart[], useGrounding = false) =>
    fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: request.systemPrompt }],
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
          temperature,
          maxOutputTokens,
        },
      }),
    });

  let response = await send(parts);
  const hasNativePart = parts.some((part) => "fileData" in part);

  if (
    !response.ok &&
    hasNativePart &&
    (response.status === 400 || response.status === 404)
  ) {
    const textOnlyParts: GeminiPart[] = [
      {
        text: `${request.userText}

Native YouTube video input was unavailable. Use the title and channel metadata above as the authoritative subject.`,
      },
    ];
    response = await send(textOnlyParts, true);
    if (!response.ok) {
      response = await send(textOnlyParts, false);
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

  try {
    return parseJsonResponse(raw);
  } catch {
    throw new Error("Gemini returned invalid JSON. Try again.");
  }
}

async function requestOpenAICompatibleJson(
  providerId: AIProviderId,
  settings: AIProviderSettings,
  request: StructuredJsonRequest
): Promise<unknown> {
  const preset = AI_PROVIDER_PRESETS[providerId];
  const apiKey = settings.apiKey.trim();
  if (preset.requiresApiKey && !apiKey) {
    throw new Error(`${preset.label} API key is missing in Settings.`);
  }

  const baseUrl = (settings.baseUrl || preset.baseUrl).replace(/\/+$/, "");
  if (!baseUrl) {
    throw new Error(
      "Set a Base URL for the Custom provider (for example http://localhost:11434/v1)."
    );
  }

  const model = settings.model.trim() || preset.defaultModel;
  if (!model) {
    throw new Error("Set a model name for the Custom provider in Settings.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (providerId === "openrouter") headers["X-Title"] = "LoreTree";

  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: request.systemPrompt },
      { role: "user", content: request.userText },
    ],
    temperature: request.temperature ?? 0.7,
    max_tokens: request.maxOutputTokens ?? 4096,
    response_format: { type: "json_object" },
  };

  const send = (payload: Record<string, unknown>) =>
    fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

  let response = await send(body);

  if (response.status === 400) {
    const detail = await response.text();
    if (/response_format/i.test(detail)) {
      const withoutFormat = { ...body };
      delete withoutFormat.response_format;
      response = await send(withoutFormat);
    } else {
      throw new Error(
        `${preset.label} request failed (400). ${detail.slice(0, 240)}`
      );
    }
  }

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240);
    throw new Error(
      `${preset.label} request failed (${response.status}). ${detail || "Check your provider settings."}`
    );
  }

  const data = (await response.json()) as OpenAICompatibleResponse;
  const raw = data.choices?.[0]?.message?.content?.trim();
  if (!raw) {
    throw new Error(`${preset.label} returned an empty response. Try again.`);
  }

  try {
    return parseJsonResponse(raw);
  } catch {
    throw new Error(`${preset.label} returned invalid JSON. Try again.`);
  }
}

export async function requestStructuredJson(
  request: StructuredJsonRequest
): Promise<unknown> {
  const { id, settings } = getActiveProvider();
  const preset = AI_PROVIDER_PRESETS[id];
  const model = settings.model.trim() || preset.defaultModel;

  if (id === "gemini") {
    return requestGeminiJson(request, settings, model);
  }

  return requestOpenAICompatibleJson(id, settings, request);
}

export async function generateSkillTreeFromText(
  sourceText: string
): Promise<SkillTree> {
  const trimmedText = sourceText.trim();
  if (!trimmedText) {
    throw new Error("Paste a syllabus or playlist before generating.");
  }

  const youtubeLink = findYouTubeUrl(trimmedText);
  let youtube: YouTubeMetadata | null = null;

  if (youtubeLink) {
    const parsedLink = parseYouTubeUrl(youtubeLink.clean);
    if (parsedLink) {
      youtube = await fetchYouTubeContext(parsedLink.videoId);
    }

    if (!youtube && isOnlyYouTubeUrl(trimmedText)) {
      throw new Error(
        "Could not fetch metadata for that YouTube video. Paste the video's chapter timestamps from the description so LoreTree can follow the real subject instead of guessing."
      );
    }
  }

  const chapterMap = new Map<number, string>();
  if (youtube) {
    for (const chapter of [
      ...youtube.chapters,
      ...parseChapterMarkers(trimmedText),
    ]) {
      if (!chapterMap.has(chapter.seconds)) {
        chapterMap.set(chapter.seconds, chapter.topic);
      }
    }
  }
  const chapters = [...chapterMap.entries()]
    .map(([seconds, topic]) => ({ seconds, topic }))
    .sort((a, b) => a.seconds - b.seconds);

  const youtubeRules = youtube
    ? `

YouTube-specific rules:
- The source is the YouTube video "${youtube.title}" by ${youtube.authorName}.
- Treat that title and channel as the authoritative subject. Do not invent a different topic.
- Set every node's "resourceUrl" to "${youtube.url}".
- A chapter list is provided below as [timestamp in seconds -> topic]. Every node whose topic matches a chapter MUST append that exact timestamp: "${youtube.url}&t=<seconds>".
- Never invent a timestamp. If a node has no matching chapter, use the plain video URL.${
        chapters.length === 0
          ? "\n- No chapter timestamps were provided, so do not add &t= to any node."
          : ""
      }`
    : "";

  const systemPrompt = `${SKILL_TREE_SYSTEM_PROMPT}${youtubeRules}`;
  const chapterText =
    chapters.length > 0
      ? `\n\nYouTube chapters (timestamp in seconds -> topic):\n${chapters
          .map((chapter) => `${chapter.seconds} -> ${chapter.topic}`)
          .join("\n")}`
      : youtube
        ? "\n\nNo chapter timestamps were provided."
        : "";
  const metadataText = youtube
    ? `

YouTube video metadata (authoritative):
Title: ${youtube.title}
Channel: ${youtube.authorName}
URL: ${youtube.url}${chapterText}`
    : "";
  const textPart = `${trimmedText}${metadataText}`;

  const geminiParts: GeminiPart[] = [{ text: textPart }];
  if (youtube) {
    geminiParts.push({ fileData: { fileUri: youtube.url } });
  }

  const parsed = await requestStructuredJson({
    systemPrompt,
    userText: textPart,
    geminiParts,
    maxOutputTokens: 8192,
    temperature: 0.7,
  });

  const tree = normalizeSkillTree(parsed);
  if (!tree) {
    throw new Error(
      "The AI returned JSON that is not a valid SkillTree (it needs an id, title, and nodes)."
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
  const nodeContext = [
    `Tree: ${treeTitle}`,
    `Skill: ${node.title}`,
    `Summary: ${node.description || "No summary provided."}`,
    `User notes: ${node.notes.trim() || "No user notes."}`,
  ].join("\n");

  const parsed = await requestStructuredJson({
    systemPrompt: QUIZ_SYSTEM_PROMPT,
    userText: nodeContext,
    maxOutputTokens: 2048,
    temperature: 0.8,
  });

  return normalizeQuiz(parsed);
}

export interface PracticeProblem {
  title: string;
  problem: string;
  hint: string;
  solution: string;
}

export interface RecallCard {
  question: string;
  answer: string;
}

const PRACTICE_SYSTEM_PROMPT = `You are an expert tutor creating active-recall practice for one skill.

Return ONLY a JSON object with exactly this shape:
{
  "problems": [
    {
      "title": "Short problem title",
      "problem": "The full hands-on problem statement.",
      "hint": "A nudge that helps without giving away the answer.",
      "solution": "A concise worked solution with the final answer."
    }
  ]
}

Rules:
- Generate exactly 2 problems.
- Make them hands-on: conceptual application, coding, or math.
- Tailor them to the skill title, summary, and user notes.
- Do not repeat the same idea twice.
- The hint must not reveal the full solution.
- The solution must show the key reasoning or steps and the final answer.
- Do not use markdown fences around the JSON.`;

const RECALL_SYSTEM_PROMPT = `You are an expert tutor creating short active-recall prompts for one skill.

Return ONLY a JSON object with exactly this shape:
{
  "cards": [
    {
      "question": "A short-answer recall question.",
      "answer": "A concise but complete answer."
    }
  ]
}

Rules:
- Generate exactly 3 cards.
- Each card must test a different important idea.
- Prefer questions that require explaining, applying, or connecting concepts.
- Avoid yes/no questions.
- Keep answers concise enough to reveal on screen.
- Do not use markdown fences around the JSON.`;

async function requestNodeJson(
  systemPrompt: string,
  node: SkillNode,
  maxOutputTokens: number
): Promise<unknown> {
  const nodeContext = [
    `Skill: ${node.title}`,
    `Summary: ${node.description || "No summary provided."}`,
    `User notes: ${node.notes.trim() || "No user notes."}`,
  ].join("\n");

  return requestStructuredJson({
    systemPrompt,
    userText: nodeContext,
    maxOutputTokens,
    temperature: 0.8,
  });
}

function normalizePracticeProblems(value: unknown): PracticeProblem[] {
  const rawProblems = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.problems)
      ? value.problems
      : [];

  if (rawProblems.length !== 2) {
    throw new Error("Gemini did not return exactly 2 practice problems.");
  }

  return rawProblems.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new Error(`Practice problem ${index + 1} is malformed.`);
    }

    const title =
      typeof raw.title === "string" && raw.title.trim()
        ? raw.title.trim()
        : `Problem ${index + 1}`;
    const problem =
      typeof raw.problem === "string" ? raw.problem.trim() : "";
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    const solution =
      typeof raw.solution === "string" ? raw.solution.trim() : "";

    if (!problem || !hint || !solution) {
      throw new Error(`Practice problem ${index + 1} is incomplete.`);
    }

    return { title, problem, hint, solution };
  });
}

function normalizeRecallCards(value: unknown): RecallCard[] {
  const rawCards = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.cards)
      ? value.cards
      : [];

  if (rawCards.length !== 3) {
    throw new Error("Gemini did not return exactly 3 recall cards.");
  }

  return rawCards.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new Error(`Recall card ${index + 1} is malformed.`);
    }

    const question =
      typeof raw.question === "string" ? raw.question.trim() : "";
    const answer = typeof raw.answer === "string" ? raw.answer.trim() : "";

    if (!question || !answer) {
      throw new Error(`Recall card ${index + 1} is incomplete.`);
    }

    return { question, answer };
  });
}

export async function generatePracticeProblems(
  node: SkillNode
): Promise<PracticeProblem[]> {
  const parsed = await requestNodeJson(PRACTICE_SYSTEM_PROMPT, node, 4096);
  return normalizePracticeProblems(parsed);
}

export async function generateRecallCards(
  node: SkillNode
): Promise<RecallCard[]> {
  const parsed = await requestNodeJson(RECALL_SYSTEM_PROMPT, node, 2048);
  return normalizeRecallCards(parsed);
}
