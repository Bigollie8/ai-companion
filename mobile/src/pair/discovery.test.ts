import { toFoundPc } from "./discovery";

const svc = (o: object) => ({ name: "DESKTOP-1", port: 47823, addresses: [], txt: {}, ...o }) as never;

describe("toFoundPc", () => {
  it("picks the IPv4 address", () => {
    expect(
      toFoundPc(svc({ addresses: ["fe80::1", "192.168.1.20"], txt: { name: "DESKTOP-1" } })),
    ).toEqual({ name: "DESKTOP-1", host: "192.168.1.20", port: 47823 });
  });
  it("prefers the TXT name", () => {
    expect(toFoundPc(svc({ name: "x", addresses: ["10.0.0.4"], txt: { name: "Oliver PC" } }))?.name).toBe("Oliver PC");
  });
  it("returns null without an IPv4 address", () => {
    expect(toFoundPc(svc({ addresses: ["fe80::1"] }))).toBeNull();
    expect(toFoundPc(svc({ addresses: [] }))).toBeNull();
  });
});
