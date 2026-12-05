import net from "node:net";
export async function scanBufferWithClamAV(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("Empty scan payload");
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: process.env.CLAMAV_HOST || "127.0.0.1", port: Number(process.env.CLAMAV_PORT || 3310) });
    let response = "", settled = false;
    const finish = (error, result) => { if (settled) return; settled = true; socket.destroy(); error ? reject(error) : resolve(result); };
    socket.setTimeout(30000, () => finish(new Error("ClamAV scan timed out")));
    socket.on("error", (error) => finish(new Error("ClamAV unavailable: " + error.message)));
    socket.on("data", (chunk) => {
      response += chunk.toString("utf8");
      if (response.includes("FOUND")) finish(null, { clean: false });
      else if (response.includes("OK")) finish(null, { clean: true });
      else if (response.includes("ERROR")) finish(new Error("ClamAV error: " + response.trim()));
    });
    socket.on("connect", () => {
      socket.write(Buffer.from("zINSTREAM\0"));
      for (let offset = 0; offset < buffer.length; offset += 65536) {
        const part = buffer.subarray(offset, Math.min(offset + 65536, buffer.length));
        const size = Buffer.alloc(4); size.writeUInt32BE(part.length);
        socket.write(size); socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}
