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

describe("toFoundPc address choice", () => {
  it("prefers the home-network address over VirtualBox and WSL adapters", () => {
    const pc = toFoundPc({
      name: "OLIVERPC",
      port: 47823,
      addresses: ["192.168.56.1", "172.24.128.1", "192.168.1.200"],
    });
    expect(pc?.host).toBe("192.168.1.200");
  });
});
