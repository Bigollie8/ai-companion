jest.mock("expo-camera", () => ({ CameraView: () => null, useCameraPermissions: () => [null, jest.fn()] }));
import { isRecentlyRejected, REJECT_MS } from "./ScanView";

describe("isRecentlyRejected", () => {
  const last = { data: "qr", at: 1000 };
  it("ignores the same code right after a rejection", () => {
    expect(isRecentlyRejected(last, "qr", 1000 + REJECT_MS - 1)).toBe(true);
  });
  it("accepts the same code again after the window", () => {
    expect(isRecentlyRejected(last, "qr", 1000 + REJECT_MS)).toBe(false);
  });
  it("never ignores a different code", () => {
    expect(isRecentlyRejected(last, "other", 1001)).toBe(false);
    expect(isRecentlyRejected(null, "qr", 1001)).toBe(false);
  });
});
