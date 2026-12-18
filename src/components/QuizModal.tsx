// Boss-fight quiz for a single skill node
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  Swords,
  X,
  XCircle,
} from "lucide-react";
import type { SkillNode, SkillTree } from "../types/tree";
import GeometricPatternLayer from "./GeometricPatternLayer";
import {
  generateBossQuiz,
  generateNodeQuiz,
  type QuizQuestion,
} from "../utils/aiGenerator";

interface QuizModalProps {
  node: SkillNode;
  tree: SkillTree;
  treeTitle: string;
  isBoss: boolean;
  onClose: () => void;
  onPassed: () => void;
}

export default function QuizModal({
  node,
  tree,
  treeTitle,
  isBoss,
  onClose,
  onPassed,
}: QuizModalProps) {
  // Capture the inputs once so progress updates behind the modal don't
  // regenerate the quiz mid-fight.
  const [quizNode] = useState(node);
  const [quizTree] = useState(tree);
  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;

    const quizRequest = isBoss
      ? generateBossQuiz(quizTree, quizNode)
      : generateNodeQuiz(quizNode, treeTitle);

    quizRequest
      .then((questions) => {
        if (cancelled) return;
        setQuiz(questions);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Could not generate the quiz."
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [quizNode, quizTree, treeTitle, isBoss, retryToken]);

  const score = quiz
    ? quiz.reduce(
        (total, question, index) =>
          total + (answers[index] === question.correctIndex ? 1 : 0),
        0
      )
    : 0;
  const requiredScore = isBoss ? 4 : 2;
  const passed = score >= requiredScore;

  const handleSelect = (optionIndex: number) => {
    setAnswers((previous) => {
      const next = [...previous];
      next[currentIndex] = optionIndex;
      return next;
    });
  };

  const handleNext = () => {
    if (!quiz || answers[currentIndex] == null) return;

    if (currentIndex < quiz.length - 1) {
      setCurrentIndex((index) => index + 1);
      return;
    }

    setShowResults(true);
    const finalScore = quiz.reduce(
      (total, question, index) =>
        total + (answers[index] === question.correctIndex ? 1 : 0),
      0
    );
    if (finalScore >= requiredScore) onPassed();
  };

  const handleRetry = () => {
    setQuiz(null);
    setError("");
    setLoading(true);
    setCurrentIndex(0);
    setAnswers([]);
    setShowResults(false);
    setRetryToken((token) => token + 1);
  };

  const question = quiz?.[currentIndex];
  const selectedAnswer = answers[currentIndex];

  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <div
        className="absolute inset-0 bg-rpg-bg/80 backdrop-blur-sm cursor-pointer"
        onClick={onClose}
      />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] max-w-[calc(100vw-2rem)] max-h-[88vh] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
        <div className="relative isolate flex items-center justify-between gap-3 overflow-hidden border-b border-rpg-border p-4">
          <GeometricPatternLayer
            variant="low-poly-facets"
            intensity="subtle"
            scale={1.2}
            className="geo-strong -z-10"
          />
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 text-rpg-warning">
              <Swords className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-rpg-text tracking-tight truncate">
                Boss Fight · {quizNode.title}
              </h2>
              <p className="text-[10px] text-rpg-text-dimmed truncate">
                {treeTitle}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 shrink-0 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          {loading && (
            <div className="min-h-[220px] flex flex-col items-center justify-center gap-3 text-rpg-text-dimmed">
              <Loader2 className="h-8 w-8 animate-spin text-rpg-accent" />
              <p className="text-xs">Summoning your boss fight...</p>
            </div>
          )}

          {!loading && error && (
            <div className="min-h-[220px] flex flex-col items-center justify-center gap-3 text-center">
              <XCircle className="h-8 w-8 text-red-400" />
              <p className="text-xs text-red-400 max-w-[420px]">{error}</p>
              <div className="flex gap-2">
                <button
                  onClick={handleRetry}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
                >
                  <RefreshCw className="h-4 w-4" />
                  Try Again
                </button>
                <button
                  onClick={onClose}
                  className="px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[11px] font-medium text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {!loading && !error && quiz && !showResults && question && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                <span>
                  Question {currentIndex + 1} of {quiz.length}
                </span>
                <span>{Math.round((currentIndex / quiz.length) * 100)}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full overflow-hidden border border-rpg-border bg-rpg-panel/50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success transition-all duration-300"
                  style={{
                    width: `${((currentIndex + 1) / quiz.length) * 100}%`,
                  }}
                />
              </div>

              <h3 className="text-base font-semibold leading-snug text-rpg-text">
                {question.question}
              </h3>

              <div className="space-y-2">
                {question.options.map((option, optionIndex) => {
                  const selected = selectedAnswer === optionIndex;
                  return (
                    <button
                      key={optionIndex}
                      onClick={() => handleSelect(optionIndex)}
                      className={`w-full flex items-start gap-2.5 p-3 rounded-xl border text-left text-xs transition ${
                        selected
                          ? "border-rpg-accent bg-rpg-accent/10 text-rpg-text"
                          : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover hover:bg-rpg-panel-hover"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                          selected
                            ? "border-rpg-accent text-rpg-accent"
                            : "border-rpg-border"
                        }`}
                      >
                        {String.fromCharCode(65 + optionIndex)}
                      </span>
                      <span className="leading-relaxed">{option}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  onClick={handleNext}
                  disabled={selectedAnswer == null}
                  className="px-4 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-medium text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {currentIndex === quiz.length - 1
                    ? "See Results"
                    : "Next Question"}
                </button>
              </div>
            </div>
          )}

          {!loading && !error && quiz && showResults && (
            <div className="space-y-4">
              <div
                className={`rounded-2xl border p-4 text-center ${
                  passed
                    ? "border-rpg-warning/40 bg-rpg-warning/10"
                    : "border-red/30 bg-red/5"
                }`}
              >
                <div className="flex items-center justify-center gap-2 text-2xl font-bold text-rpg-text">
                  {score} / {quiz.length}
                </div>
                <div
                  className={`text-xs font-bold mt-1 ${
                    passed ? "text-rpg-warning" : "text-red-400"
                  }`}
                >
                  {passed ? "Boss defeated! Mastery earned." : "Boss survived."}
                </div>
                <p className="text-[10px] text-rpg-text-dimmed mt-1">
                  {passed
                    ? isBoss
                      ? "Final Boss defeated! A Mastery Seed and +300 bonus XP are awarded once per prestige level."
                      : "This node is marked complete and mastered, with +50% bonus XP."
                    : `Score at least ${requiredScore} out of ${quiz.length} to pass.`}
                </p>
              </div>

              <div className="space-y-3">
                {quiz.map((item, index) => {
                  const answer = answers[index];
                  const isCorrect = answer === item.correctIndex;
                  return (
                    <div
                      key={index}
                      className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-2"
                    >
                      <div className="flex items-start gap-2">
                        {isCorrect ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-rpg-success mt-0.5" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                        )}
                        <p className="text-xs font-semibold text-rpg-text leading-snug">
                          {index + 1}. {item.question}
                        </p>
                      </div>
                      <p className="text-[11px] text-rpg-text-dimmed pl-6">
                        Correct answer:{" "}
                        <span className="text-rpg-success">
                          {item.options[item.correctIndex]}
                        </span>
                      </p>
                      {!isCorrect && answer != null && (
                        <p className="text-[11px] text-red-400 pl-6">
                          Your answer: {item.options[answer]}
                        </p>
                      )}
                      <p className="text-[11px] text-rpg-text-dimmed pl-6 leading-relaxed">
                        {item.explanation}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                {!passed && (
                  <button
                    onClick={handleRetry}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Retry
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-medium text-rpg-accent hover:bg-rpg-accent/20 transition"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
