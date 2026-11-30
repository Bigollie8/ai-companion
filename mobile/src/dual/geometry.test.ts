import { fromDeviceTable, fromFold, fromSegments, fromWideWindow, MIN_PANE, resolveLayout, simulated, single } from "./geometry";

describe("dual-screen geometry", () => {
  it("splits a Surface Duo spanned window (dual portrait) from the device table", () => {
    // Duo: 2784x1800 px at 2.5x -> 1113.6 x 720 dp, screens 540 dp, hinge 33.6 dp
    const layout = fromDeviceTable({ width: 1113.6, height: 720 }, 2.5)!;
    expect(layout.mode).toBe("dual-portrait");
    expect(layout.panes[0]).toEqual({ x: 0, y: 0, width: 540, height: 720 });
    expect(layout.hinge!.x).toBe(540);
    expect(layout.hinge!.width).toBeCloseTo(33.6);
    expect(layout.panes[1]!.x).toBeCloseTo(573.6);
    expect(layout.panes[1]!.width).toBeCloseTo(540);
  });

  it("recognises the Duo rotated (dual landscape) with a horizontal hinge", () => {
    const layout = fromDeviceTable({ width: 720, height: 1113.6 }, 2.5)!;
    expect(layout.mode).toBe("dual-landscape");
    expect(layout.panes[0]).toEqual({ x: 0, y: 0, width: 720, height: 540 });
    expect(layout.panes[1]!.y).toBeCloseTo(573.6);
  });

  it("recognises the Duo 2", () => {
    const ratio = 2.625;
    const layout = fromDeviceTable({ width: 2754 / ratio, height: 1892 / ratio }, ratio)!;
    expect(layout.mode).toBe("dual-portrait");
    expect(layout.panes[0].width).toBeCloseTo(1344 / ratio);
  });

  it("returns null for an ordinary phone", () => {
    expect(fromDeviceTable({ width: 412, height: 915 }, 2.625)).toBeNull();
  });

  it("falls back to single when a fold leaves a pane too narrow", () => {
    const layout = fromFold({ width: 700, height: 800 }, { orientation: "vertical", occluding: false, bounds: { x: MIN_PANE - 10, y: 0, width: 0, height: 800 } });
    expect(layout.mode).toBe("single");
  });

  it("treats a zero-width fold (Pixel Fold) as a split with no gap", () => {
    const layout = fromFold({ width: 840, height: 700 }, { orientation: "vertical", occluding: false, bounds: { x: 420, y: 0, width: 0, height: 700 } });
    expect(layout.mode).toBe("dual-portrait");
    expect(layout.panes[1]!.x).toBe(420);
    expect(layout.hinge!.width).toBe(0);
  });

  it("converts two side-by-side viewport segments to a vertical hinge", () => {
    const layout = fromSegments({ width: 1114, height: 720 }, [
      { x: 574, y: 0, width: 540, height: 720 },
      { x: 0, y: 0, width: 540, height: 720 },
    ])!;
    expect(layout.mode).toBe("dual-portrait");
    expect(layout.hinge).toEqual({ x: 540, y: 0, width: 34, height: 720 });
  });

  it("ignores a single segment", () => {
    expect(fromSegments({ width: 400, height: 800 }, [{ x: 0, y: 0, width: 400, height: 800 }])).toBeNull();
  });

  it("simulates a centered hinge for overrides", () => {
    const layout = simulated({ width: 1000, height: 700 }, "dual-portrait", 20);
    expect(layout.hinge).toEqual({ x: 490, y: 0, width: 20, height: 700 });
    expect(layout.source).toBe("override");
  });

  describe("resolveLayout precedence", () => {
    const duoWindow = { width: 1113.6, height: 720 };
    it("override single wins over hardware", () => {
      expect(resolveLayout({ window: duoWindow, pixelRatio: 2.5, override: "single" }).mode).toBe("single");
    });
    it("platform fold beats the device table", () => {
      const layout = resolveLayout({
        window: duoWindow,
        pixelRatio: 2.5,
        override: "auto",
        platformFold: { orientation: "vertical", occluding: true, bounds: { x: 500, y: 0, width: 30, height: 720 } },
      });
      expect(layout.source).toBe("platform");
      expect(layout.panes[0].width).toBe(500);
    });
    it("uses the device table when nothing else reports", () => {
      expect(resolveLayout({ window: duoWindow, pixelRatio: 2.5, override: "auto" }).source).toBe("device-table");
    });
    it("dual override on a slab simulates", () => {
      const layout = resolveLayout({ window: { width: 900, height: 700 }, pixelRatio: 2, override: "dual-portrait" });
      expect(layout.mode).toBe("dual-portrait");
      expect(layout.source).toBe("override");
    });
    it("a dual override too small for two panes stays single", () => {
      expect(resolveLayout({ window: { width: 412, height: 900 }, pixelRatio: 2.6, override: "dual-portrait" }).mode).toBe("single");
    });
    it("auto on a plain phone is single", () => {
      expect(resolveLayout({ window: { width: 412, height: 900 }, pixelRatio: 2.6, override: "auto" })).toEqual(single({ width: 412, height: 900 }));
    });
  });
});

describe("wide book-shaped windows (unfolded iPhone Duo, Pixel Fold flat, tablets)", () => {
  it("splits a near-square unfolded foldable down the middle with a zero-width spine", () => {
    const layout = fromWideWindow({ width: 820, height: 760 })!;
    expect(layout.mode).toBe("dual-portrait");
    expect(layout.hinge).toEqual({ x: 410, y: 0, width: 0, height: 760 });
    expect(layout.source).toBe("wide");
  });
  it("leaves slab phones alone in portrait and landscape", () => {
    expect(fromWideWindow({ width: 430, height: 932 })).toBeNull();
    expect(fromWideWindow({ width: 932, height: 430 })).toBeNull();
  });
  it("leaves the folded iPhone Duo's outer screen alone", () => {
    expect(fromWideWindow({ width: 390, height: 520 })).toBeNull();
  });
  it("resolveLayout uses it only when no hinge or device match exists", () => {
    expect(resolveLayout({ window: { width: 820, height: 760 }, pixelRatio: 3, override: "auto" }).source).toBe("wide");
    expect(resolveLayout({ window: { width: 820, height: 760 }, pixelRatio: 3, override: "single" }).mode).toBe("single");
    expect(resolveLayout({ window: { width: 1113.6, height: 720 }, pixelRatio: 2.5, override: "auto" }).source).toBe("device-table");
  });
});
