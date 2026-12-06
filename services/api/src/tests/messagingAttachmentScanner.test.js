import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createConnection: vi.fn() }));
vi.mock("node:net", () => ({ default: { createConnection: mocks.createConnection } }));
import { scanBufferWithClamAV } from "../services/messagingAttachmentScanner.js";

function socketHarness() {
  const socket = new EventEmitter();
  socket.setTimeout = vi.fn();
  socket.write = vi.fn();
  socket.destroy = vi.fn();
  mocks.createConnection.mockImplementation(() => {
    queueMicrotask(() => socket.emit("connect"));
    return socket;
  });
  return socket;
}
const connected = () => new Promise((resolve) => setImmediate(resolve));

describe("ClamAV response validation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accepts only an explicit stream OK response", async () => {
    const socket = socketHarness();
    const result = scanBufferWithClamAV(Buffer.from("%PDF-1.7"));
    await connected();
    expect(socket.write.mock.calls[0][0]).toEqual(Buffer.from([0x7a, 0x49, 0x4e, 0x53, 0x54, 0x52, 0x45, 0x41, 0x4d, 0x00]));
    socket.emit("data", Buffer.from("stream: OK\\0"));
    await expect(result).resolves.toEqual({ clean: true });
    expect(socket.destroy).toHaveBeenCalled();
  });

  it("marks an explicit FOUND response as rejected", async () => {
    const socket = socketHarness();
    const result = scanBufferWithClamAV(Buffer.from("%PDF-1.7"));
    await connected();
    socket.emit("data", Buffer.from("stream: Eicar-Test-Signature FOUND\n"));
    await expect(result).resolves.toEqual({ clean: false });
  });

  it("fails closed on ambiguous or incomplete responses", async () => {
    const socket = socketHarness();
    const result = scanBufferWithClamAV(Buffer.from("%PDF-1.7"));
    await connected();
    socket.emit("data", Buffer.from("OK but not a ClamAV terminal response"));
    socket.emit("end");
    await expect(result).rejects.toThrow(/incomplete scan response/i);
  });
});
