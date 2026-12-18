// 16-week study consistency heatmap with streak summaries.
import { useMemo, useState } from "react";
import { Flame, Shield, Trophy } from "lucide-react";
import type { Profile, StudyDayLog } from "../utils/storage";
import {
  getCurrentStreak,
  getDateKey,
  getLastNDays,
  parseDateKey,
} from "../utils/profile";

interface ActivityHeatmapProps {
  profile: Profile;
  treeTitles?: Record<string, string>;
}

const WEEKS = 16;
const DAYS = WEEKS * 7;
const DAY_MS = 24 * 60 * 60 * 1000;

// Theme-derived intensity: every shade is mixed from the active accent.
const LEVEL_BACKGROUNDS = [
  "color-mix(in srgb, var(--bg-surface) 82%, var(--border-subtle))",
  "color-mix(in srgb, var(--accent-primary) 22%, var(--bg-canvas))",
  "color-mix(in srgb, var(--accent-primary) 40%, var(--bg-canvas))",
  "color-mix(in srgb, var(--accent-primary) 62%, var(--bg-canvas))",
  "color-mix(in srgb, var(--accent-primary) 88%, var(--bg-canvas))",
];

function studyScore(log: StudyDayLog | undefined, xp: number): number {
  if (log) {
    return log.minutes + log.skills * 10 + log.reviews * 2;
  }
  return xp;
}

function getLongestStreak(activeDates: Set<string>): number {
  if (activeDates.size === 0) return 0;
  const sorted = [...activeDates].sort();
  let longest = 1;
  let run = 1;
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = parseDateKey(sorted[index - 1]).getTime();
    const current = parseDateKey(sorted[index]).getTime();
    if (Math.round((current - previous) / DAY_MS) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
  }
  return longest;
}

function formatDay(key: string): string {
  return parseDateKey(key).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ActivityHeatmap({
  profile,
  treeTitles = {},
}: ActivityHeatmapProps) {
  const dailyActivity = useMemo(
    () => profile.dailyActivity ?? {},
    [profile.dailyActivity]
  );
  const studyLog = useMemo(() => profile.studyLog ?? {}, [profile.studyLog]);
  const shieldedDates = profile.shieldedDates ?? [];
  const streakShields = profile.streakShields ?? 0;
  const days = useMemo(() => getLastNDays(DAYS), []);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const activeDates = useMemo(() => {
    const dates = new Set<string>();
    for (const [key, xp] of Object.entries(dailyActivity)) {
      if (xp > 0) dates.add(key);
    }
    for (const [key, log] of Object.entries(studyLog)) {
      if (studyScore(log, 0) > 0) dates.add(key);
    }
    return dates;
  }, [dailyActivity, studyLog]);

  const values = useMemo(
    () =>
      days.map((date) => {
        const key = getDateKey(date);
        return studyScore(studyLog[key], dailyActivity[key] ?? 0);
      }),
    [days, studyLog, dailyActivity]
  );
  const maxValue = Math.max(1, ...values);
  const leadingBlanks = days[0]?.getDay() ?? 0;

  const currentStreak = getCurrentStreak(
    Object.fromEntries([...activeDates].map((date) => [date, 1])),
    shieldedDates,
    streakShields
  );
  const longestStreak = useMemo(
    () => getLongestStreak(activeDates),
    [activeDates]
  );

  const monthLabels = useMemo(
    () =>
      Array.from({ length: WEEKS }, (_, week) => {
        const date = days[Math.max(0, week * 7 - leadingBlanks)];
        return date.toLocaleDateString(undefined, { month: "short" });
      }),
    [days, leadingBlanks]
  );

  const selectedLog = selectedDay ? studyLog[selectedDay] : undefined;
  const selectedXp = selectedDay ? (dailyActivity[selectedDay] ?? 0) : 0;
  const selectedTrees = Object.entries(selectedLog?.treeMinutes ?? {})
    .sort(([, a], [, b]) => b - a)
    .slice(0, 4);

  return (
    <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rpg-accent/30 bg-rpg-accent/10 text-rpg-accent">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-rpg-text">
              Study Consistency
            </h3>
            <p className="text-[10px] text-rpg-text-dimmed">
              Last {WEEKS} weeks · focus, skills, and reviews
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 rounded-full border border-rpg-accent/30 bg-rpg-accent/10 px-2 py-1 text-[9px] font-bold text-rpg-accent">
            <Flame className="h-3 w-3" />
            {currentStreak} current
          </span>
          <span className="flex items-center gap-1 rounded-full border border-rpg-warning/30 bg-rpg-warning/10 px-2 py-1 text-[9px] font-bold text-rpg-warning">
            <Trophy className="h-3 w-3" />
            {longestStreak} longest
          </span>
          <span className="flex items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/50 px-2 py-1 text-[9px] font-bold text-rpg-text-dimmed">
            <Shield className="h-3 w-3" />
            {streakShields}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="w-max space-y-1">
          <div className="ml-0 grid auto-cols-[12px] grid-flow-col gap-1">
            {monthLabels.map((label, index) => (
              <span
                key={`${label}-${index}`}
                className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed"
              >
                {index === 0 || label !== monthLabels[index - 1] ? label : ""}
              </span>
            ))}
          </div>

          <div className="grid grid-flow-col grid-rows-7 gap-1">
            {Array.from({ length: leadingBlanks }, (_, index) => (
              <div key={`blank-${index}`} className="h-3 w-3" />
            ))}
            {days.map((date, index) => {
              const key = getDateKey(date);
              const value = values[index];
              const level =
                value <= 0 ? 0 : Math.min(4, Math.ceil((value / maxValue) * 4));
              const log = studyLog[key];
              const xp = dailyActivity[key] ?? 0;
              const treeSummary = Object.entries(log?.treeMinutes ?? {})
                .sort(([, a], [, b]) => b - a)
                .slice(0, 2)
                .map(
                  ([treeId, minutes]) =>
                    `${treeTitles[treeId] ?? treeId} ${Math.round(minutes)}m`
                )
                .join(" · ");
              const tooltip = [
                formatDay(key),
                `${Math.round(log?.minutes ?? 0)}m studied`,
                `${log?.skills ?? 0} skill${(log?.skills ?? 0) === 1 ? "" : "s"}`,
                log?.reviews ? `${log.reviews} reviews` : "",
                treeSummary,
                !log && xp ? `${xp} XP` : "",
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <button
                  key={key}
                  type="button"
                  title={tooltip}
                  aria-label={tooltip}
                  onClick={() =>
                    setSelectedDay((previous) =>
                      previous === key ? null : key
                    )
                  }
                  className={`h-3 w-3 rounded-[3px] transition-transform hover:scale-125 ${
                    selectedDay === key
                      ? "outline outline-1 outline-offset-1 outline-[color:var(--accent-primary)]"
                      : ""
                  }`}
                  style={{ backgroundColor: LEVEL_BACKGROUNDS[level] }}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="min-h-[16px] text-[10px] text-rpg-text-dimmed">
        {selectedDay ? (
          <span>
            <b className="text-rpg-text">{formatDay(selectedDay)}</b>
            {" · "}
            {Math.round(selectedLog?.minutes ?? 0)}m studied
            {" · "}
            {selectedLog?.skills ?? 0} skills
            {selectedLog?.reviews
              ? ` · ${selectedLog.reviews} reviews`
              : ""}
            {!selectedLog && selectedXp ? ` · ${selectedXp} XP` : ""}
            {selectedTrees.length > 0 && (
              <span className="mt-1 block text-[10px] text-rpg-text-dimmed">
                {selectedTrees
                  .map(
                    ([treeId, minutes]) =>
                      `${treeTitles[treeId] ?? treeId} ${Math.round(minutes)}m`
                  )
                  .join(" · ")}
              </span>
            )}
          </span>
        ) : (
          <span>Tap or hover a day for details.</span>
        )}
      </div>

      <div className="flex items-center justify-end gap-1.5 text-[9px] text-rpg-text-dimmed">
        <span>Less</span>
        {LEVEL_BACKGROUNDS.map((background, index) => (
          <span
            key={index}
            className="h-2.5 w-2.5 rounded-[2px]"
            style={{ backgroundColor: background }}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
