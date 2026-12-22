import { receiptLogsForFillSegment } from "./fillInfoReceiptLogs.js";

describe("receiptLogsForFillSegment", () => {
  it("should return logs strictly after previous fill and before current fill", () => {
    const logs = [
      { logIndex: 2, address: "0xa" },
      { logIndex: 4, address: "0xb" },
      { logIndex: 6, address: "0xc" },
      { logIndex: 7, address: "0xd" },
    ];
    expect(receiptLogsForFillSegment(logs as never, -1, 5)).toEqual([
      logs[0],
      logs[1],
    ]);
    expect(receiptLogsForFillSegment(logs as never, 5, 7)).toEqual([logs[2]]);
    expect(receiptLogsForFillSegment(logs as never, 7, 99)).toEqual([]);
  });
});
