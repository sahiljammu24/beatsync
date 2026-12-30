import { suggestQueueName } from "@/store/savedQueues";
import { expect, test } from "bun:test";

// 2 January 2026 is a Friday
test("names a queue after the day and time, and never one that is taken", () => {
  expect(suggestQueueName(new Date(2026, 0, 2, 9), [])).toBe("Friday morning mix");
  expect(suggestQueueName(new Date(2026, 0, 2, 18), [])).toBe("Friday evening party");
  expect(suggestQueueName(new Date(2026, 0, 3, 1), [])).toBe("Friday night party");
  expect(suggestQueueName(new Date(2026, 0, 2, 18), ["Friday evening party", "Friday evening party 2"])).toBe(
    "Friday evening party 3"
  );
});
