import { describe, expect, it } from "vitest";
import {
  buildYouTubeCommandMessage,
  buildYouTubeListeningMessage,
  buildYouTubePreviewEmbedUrl,
  computeScopedVideoRangeUpdate,
  formatRangeDisplayLabel,
  formatRangeTimestamp,
  parseYouTubePlayerCurrentTime,
} from "../videoPreviewHelpers";
import { createAttachedYouTubeItem } from "../sourceQueue";

describe("videoPreviewHelpers", () => {
  it("builds youtube-nocookie embed URL with enablejsapi=1 and optional origin", () => {
    const url = buildYouTubePreviewEmbedUrl(
      "dQw4w9WgXcQ",
      95,
      "https://loretree.app"
    );
    expect(url).toContain("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?");
    expect(url).toContain("enablejsapi=1");
    expect(url).toContain("start=95");
    expect(url).toContain("origin=https%3A%2F%2Floretree.app");
  });

  it("serializes seekTo, stopVideo, and listening commands without interfering with unrelated messages", () => {
    expect(JSON.parse(buildYouTubeCommandMessage("seekTo", [315, true]))).toEqual({
      event: "command",
      func: "seekTo",
      args: [315, true],
    });
    expect(JSON.parse(buildYouTubeCommandMessage("stopVideo"))).toEqual({
      event: "command",
      func: "stopVideo",
      args: [],
    });
    expect(JSON.parse(buildYouTubeListeningMessage("loretree-preview"))).toEqual({
      event: "listening",
      id: "loretree-preview",
    });

    expect(
      parseYouTubePlayerCurrentTime(
        JSON.stringify({ event: "infoDelivery", info: { currentTime: 184.7 } })
      )
    ).toBe(184);
    expect(parseYouTubePlayerCurrentTime({ event: "onReady" })).toBeNull();
    expect(parseYouTubePlayerCurrentTime("not json")).toBeNull();
  });

  it("computes Set Current Time as Start, Set Current Time as End, and Reset Full Video cleanly", () => {
    // 1h 15m 30s = 4530s
    expect(formatRangeTimestamp(0)).toBe("00:00");
    expect(formatRangeTimestamp(4530)).toBe("1:15:30");
    expect(formatRangeDisplayLabel(0, 4530, 4530)).toBe("00:00 – 1:15:30");

    // Set start to 12:30 (750s)
    const afterStart = computeScopedVideoRangeUpdate("set-start", 750, 0, 4530, 4530);
    expect(afterStart).toEqual({ startSec: 750, endSec: 4530 });

    // Set end to 45:00 (2700s)
    const afterEnd = computeScopedVideoRangeUpdate(
      "set-end",
      2700,
      afterStart.startSec,
      afterStart.endSec,
      4530
    );
    expect(afterEnd).toEqual({ startSec: 750, endSec: 2700 });

    // Moving start past current end clamps end forward safely
    expect(computeScopedVideoRangeUpdate("set-start", 3000, 750, 2700, 4530)).toEqual({
      startSec: 3000,
      endSec: 3000,
    });

    // Moving end before current start clamps start backward safely
    expect(computeScopedVideoRangeUpdate("set-end", 500, 750, 2700, 4530)).toEqual({
      startSec: 500,
      endSec: 500,
    });

    // Reset full video
    expect(computeScopedVideoRangeUpdate("reset", 1200, 750, 2700, 4530)).toEqual({
      startSec: 0,
      endSec: 4530,
    });
  });

  it("initializes attached YouTube items safely for previewing and manual notes editing", () => {
    const item = createAttachedYouTubeItem("yt-test", "https://youtu.be/Abc12345678", {
      kind: "video",
      id: "Abc12345678",
      title: "Dynamic Programming",
      channelName: "Algorithms",
      thumbnailUrl: "",
      totalDurationSec: 4530,
      chapters: [
        { title: "Memoization", startSec: 0, endSec: 1200 },
        { title: "Tabulation", startSec: 1200, endSec: 4530 },
      ],
      quality: "chapters",
    });

    expect(item.startTimeSec).toBe(0);
    expect(item.endTimeSec).toBe(4530);
    expect([...item.selectedChapterStarts]).toEqual([0, 1200]);
  });
});
