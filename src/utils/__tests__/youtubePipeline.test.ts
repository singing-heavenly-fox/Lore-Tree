import { describe, expect, it } from "vitest";
import {
  parseChaptersFromDescription,
  parseYouTubeSourceUrl,
} from "../youtubeExtractor";
import {
  buildYouTubeWatchUrl,
  clampVideoSegment,
  formatTimestamp,
  formatVideoSegmentBadge,
  parseTimestampToSeconds,
  parseYouTubeUrl,
  resolveNodeVideoSource,
  setYouTubeStart,
  shouldTriggerSegmentAutoPause,
} from "../youtube";
import { formatNoteTimestamp } from "../notes";
import { renderMarkdown } from "../markdown";
import {
  buildYouTubeCommandMessage,
  parseYouTubePlayerCurrentTime,
} from "../videoPreviewHelpers";

describe("youtubePipeline", () => {
  it("parses watch, youtu.be, shorts, live, embed, and playlist URLs", () => {
    expect(
      parseYouTubeSourceUrl("https://www.youtube.com/watch?v=AlgoCourse1")
    ).toMatchObject({
      kind: "video",
      videoId: "AlgoCourse1",
      playlistId: null,
      isAmbiguous: false,
    });

    expect(
      parseYouTubeSourceUrl("https://youtu.be/ShortLink_9")
    ).toMatchObject({
      kind: "video",
      videoId: "ShortLink_9",
      playlistId: null,
    });

    expect(
      parseYouTubeSourceUrl("https://youtube.com/shorts/QuickTip-12")
    ).toMatchObject({
      kind: "video",
      videoId: "QuickTip-12",
    });

    expect(
      parseYouTubeSourceUrl("https://www.youtube.com/live/LiveStream1")
    ).toMatchObject({
      kind: "video",
      videoId: "LiveStream1",
    });

    expect(
      parseYouTubeSourceUrl("https://www.youtube-nocookie.com/embed/EmbededVid1")
    ).toMatchObject({
      kind: "video",
      videoId: "EmbededVid1",
    });

    expect(
      parseYouTubeSourceUrl(
        "https://www.youtube.com/playlist?list=PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo"
      )
    ).toMatchObject({
      kind: "playlist",
      videoId: null,
      playlistId: "PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo",
    });

    expect(parseYouTubeSourceUrl("https://vimeo.com/123456")).toBeNull();
  });

  it("handles combined video + playlist URLs and exposes both targets cleanly", () => {
    const watchWithList = parseYouTubeSourceUrl(
      "https://www.youtube.com/watch?v=CourseVid01&list=PLCourse99&t=1m30s"
    );
    expect(watchWithList).toMatchObject({
      kind: "both",
      videoId: "CourseVid01",
      playlistId: "PLCourse99",
      startSec: 90,
      isAmbiguous: true,
      singleVideoUrl: "https://www.youtube.com/watch?v=CourseVid01&t=90",
      playlistUrl: "https://www.youtube.com/playlist?list=PLCourse99",
    });

    const shortWithList = parseYouTubeSourceUrl(
      "https://youtu.be/CourseVid02?list=PLShortMix&t=45s"
    );
    expect(shortWithList).toMatchObject({
      kind: "both",
      videoId: "CourseVid02",
      playlistId: "PLShortMix",
      startSec: 45,
      isAmbiguous: true,
    });
  });

  it("parses t=, start=, and #t= timestamp formats accurately", () => {
    expect(parseTimestampToSeconds("90")).toBe(90);
    expect(parseTimestampToSeconds("90s")).toBe(90);
    expect(parseTimestampToSeconds("15m20s")).toBe(920);
    expect(parseTimestampToSeconds("1h2m3s")).toBe(3723);
    expect(parseTimestampToSeconds("29:49")).toBe(1789);
    expect(parseTimestampToSeconds("01:15:10")).toBe(4510);
    expect(parseTimestampToSeconds("invalid")).toBe(0);

    expect(
      parseYouTubeUrl("https://www.youtube.com/watch?v=TimeVid1234&start=860")
    ).toEqual({ videoId: "TimeVid1234", startSeconds: 860 });

    expect(
      parseYouTubeUrl("https://youtu.be/TimeVid1234#t=1h4m12s")
    ).toEqual({ videoId: "TimeVid1234", startSeconds: 3852 });

    expect(setYouTubeStart("https://youtu.be/TimeVid1234?t=10", 860)).toBe(
      "https://youtu.be/TimeVid1234?t=860"
    );
  });

  it("extracts MM:SS and HH:MM:SS chapters from messy descriptions while ignoring URLs and clock times", () => {
    const description = [
      "Follow me at https://example.com/12:30/docs",
      "Stream starts at 10:30 AM EST",
      "0:00 Course Introduction",
      "(14:20) - Binary Search Trees",
      "[28:10] AVL Tree Rotations",
      "- 01:04:12 Dynamic Programming Memoization",
      "Segment Trees | 01:45:00",
    ].join("\n");

    const chapters = parseChaptersFromDescription(description, 7200);
    expect(chapters).toEqual([
      { title: "Course Introduction", startSec: 0, endSec: 860 },
      { title: "Binary Search Trees", startSec: 860, endSec: 1690 },
      { title: "AVL Tree Rotations", startSec: 1690, endSec: 3852 },
      {
        title: "Dynamic Programming Memoization",
        startSec: 3852,
        endSec: 6300,
      },
      { title: "Segment Trees", startSec: 6300, endSec: 7200 },
    ]);
  });

  it("sorts unsorted chapter timestamps, deduplicates repeated start times, and skips invalid clock tokens", () => {
    const description = [
      "30:00 Third Topic",
      "05:00 Second Topic First Entry",
      "05:00 Duplicate Second Topic",
      "99:75 Invalid Seconds Row",
      "0:00 Intro",
    ].join("\n");

    const chapters = parseChaptersFromDescription(description, 2400);
    expect(chapters).toEqual([
      { title: "Intro", startSec: 0, endSec: 300 },
      { title: "Second Topic First Entry", startSec: 300, endSec: 1800 },
      { title: "Third Topic", startSec: 1800, endSec: 2400 },
    ]);
  });

  it("calculates endSec from next chapter and totalDurationSec safely when duration is provided or omitted", () => {
    const withDuration = parseChaptersFromDescription(
      "0:00 Setup\n10:00 Core Loop",
      1500
    );
    expect(withDuration[0].endSec).toBe(600);
    expect(withDuration[1].endSec).toBe(1500);

    const withoutDuration = parseChaptersFromDescription(
      "0:00 Setup\n10:00 Core Loop",
      0
    );
    expect(withoutDuration[0].endSec).toBe(600);
    expect(withoutDuration[1].endSec).toBe(600);
  });

  it("clamps negative, overflowing, and inverted video segments cleanly", () => {
    expect(clampVideoSegment(-45, 99999, 3600)).toEqual({
      videoStartSec: 0,
      videoEndSec: 3600,
    });

    expect(clampVideoSegment(5000, 6000, 3600)).toEqual({
      videoStartSec: 3600,
      videoEndSec: 3600,
    });

    expect(clampVideoSegment(1200, 600, 3600)).toEqual({
      videoStartSec: 1200,
      videoEndSec: 1200,
    });

    expect(clampVideoSegment(860.9, undefined, 3600)).toEqual({
      videoStartSec: 860,
    });

    expect(clampVideoSegment(undefined, undefined, 3600)).toEqual({});
  });

  it("formats SkillNode segment badges and resolves node video sources accurately", () => {
    const fullBadge = formatVideoSegmentBadge({
      videoTitle: "Java Full Course",
      videoStartSec: 860,
      videoEndSec: 1690,
    });
    expect(fullBadge?.label).toBe("14:20–28:10");
    expect(fullBadge?.title).toBe("Java Full Course · 14:20–28:10 (14m)");

    const endOnlyBadge = formatVideoSegmentBadge({ videoEndSec: 840 });
    expect(endOnlyBadge?.label).toBe("14m");

    expect(formatVideoSegmentBadge({})).toBeNull();

    const fromNodeFields = resolveNodeVideoSource({
      videoId: "JavaFull4Hr",
      videoStartSec: 860,
      videoEndSec: 1690,
    });
    expect(fromNodeFields).toEqual({
      url: buildYouTubeWatchUrl("JavaFull4Hr", 860),
      videoId: "JavaFull4Hr",
      startSec: 860,
      segmentStartSec: 860,
      segmentEndSec: 1690,
    });

    const bareResourceOverridden = resolveNodeVideoSource(
      {
        videoId: "JavaFull4Hr",
        videoStartSec: 860,
        videoEndSec: 1690,
      },
      "https://www.youtube.com/watch?v=JavaFull4Hr"
    );
    expect(bareResourceOverridden?.startSec).toBe(860);

    const explicitTimeRespected = resolveNodeVideoSource(
      {
        videoId: "JavaFull4Hr",
        videoStartSec: 860,
        videoEndSec: 1690,
      },
      "https://www.youtube.com/watch?v=JavaFull4Hr&t=0"
    );
    expect(explicitTimeRespected?.startSec).toBe(0);
    expect(explicitTimeRespected?.segmentStartSec).toBe(860);
  });

  it("supports live timestamp notes, markdown chip extraction, player polling, and segment auto-pause rules", () => {
    expect(formatTimestamp(1122)).toBe("18:42");
    expect(formatNoteTimestamp(1122)).toBe("[18:42]");
    expect(formatNoteTimestamp(3852)).toBe("[1:04:12]");

    const html = renderMarkdown("Key proof at [18:42] and recap [1:04:12]");
    expect(html).toContain('class="md-timestamp" data-seconds="1122"');
    expect(html).toContain('class="md-timestamp" data-seconds="3852"');

    const current = parseYouTubePlayerCurrentTime(
      JSON.stringify({ event: "infoDelivery", info: { currentTime: 1690.4 } })
    );
    expect(current).toBe(1690);

    expect(shouldTriggerSegmentAutoPause(1689, 1690, true, true)).toBe(false);
    expect(shouldTriggerSegmentAutoPause(1690, 1690, true, true)).toBe(true);
    expect(shouldTriggerSegmentAutoPause(1690, 1690, false, true)).toBe(false);
    expect(shouldTriggerSegmentAutoPause(1690, 1690, true, false)).toBe(false);

    expect(JSON.parse(buildYouTubeCommandMessage("pauseVideo"))).toEqual({
      event: "command",
      func: "pauseVideo",
      args: [],
    });
  });
});
