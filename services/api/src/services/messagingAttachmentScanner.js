import net from "node:net";
export async function scanBufferWithClamAV(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("Empty scan payload");
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: process.env.CLAMAV_HOST || "127.0.0.1", port: Number(process.env.CLAMAV_PORT || 3310) });
    let response = "", settled = false;
    const finish = (error, result) => { if (settled) return; settled = true; socket.destroy(); error ? reject(error) : resolve(result); };
    const parseResponse = () => {
      const line = response.replace(/\\0/g, "").trim();
      if (/^stream: OK$/i.test(line)) return finish(null, { clean: true });
      if (/^stream: .+ FOUND$/i.test(line)) return finish(null, { clean: false });
      if (/^stream: .+ ERROR$/i.test(line)) return finish(new Error("ClamAV rejected the scan request"));
      if (response.length > 4096) finish(new Error("ClamAV returned an invalid response"));
    };
    socket.setTimeout(30000, () => finish(new Error("ClamAV scan timed out")));
    socket.on("error", (error) => finish(new Error("ClamAV unavailable: " + error.message)));
    socket.on("data", (chunk) => { response += chunk.toString("utf8"); parseResponse(); });
    socket.on("end", () => {
      if (!settled) finish(new Error("ClamAV returned an incomplete scan response"));
    });
    socket.on("connect", () => {
      socket.write(Buffer.from([0x7a, 0x49, 0x4e, 0x53, 0x54, 0x52, 0x45, 0x41, 0x4d, 0x00]));
      for (let offset = 0; offset < buffer.length; offset += 65536) {
        const part = buffer.subarray(offset, Math.min(offset + 65536, buffer.length));
        const size = Buffer.alloc(4); size.writeUInt32BE(part.length);
        socket.write(size); socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}
