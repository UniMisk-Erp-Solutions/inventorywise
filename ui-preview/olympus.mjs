// The preview's database and photo bucket on Olympus, reached through an SSH tunnel.
// Passwords and keys are read from the server each time and only held in memory.
import { execFile, spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { connect as open, createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import pg from "pg";

const target = process.env.OLYMPUS_SSH ?? "olympus@192.168.23.15";
const key = process.env.OLYMPUS_SSH_KEY ?? join(homedir(), ".ssh", "olympus_ed25519");
const ssh = ["-i", key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=10"];
// the two resources of the "stocknest" project in Coolify
const database = "jbvtafmpcx3p2rtn2kdwdw3x";
const storage = "garage-bg9ussdchu3fvj6dgqk81204";
const bucket = "default";

const freePort = () => new Promise((done) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

const listening = (port) => new Promise((done) => {
  const socket = open(port, "127.0.0.1", () => { socket.end(); done(true); });
  socket.on("error", () => done(false));
});

async function start() {
  const { stdout } = await promisify(execFile)("ssh", [...ssh, target, `docker inspect ${database} ${storage}`], { maxBuffer: 4e6 });
  const [db, s3] = JSON.parse(stdout).map((c) => ({
    ip: Object.values(c.NetworkSettings.Networks)[0].IPAddress,
    env: Object.fromEntries(c.Config.Env.map((v) => [v.slice(0, v.indexOf("=")), v.slice(v.indexOf("=") + 1)])),
  }));

  const [dbPort, s3Port] = [await freePort(), await freePort()];
  const tunnel = spawn("ssh", [...ssh, "-N", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=30",
    "-L", `127.0.0.1:${dbPort}:${db.ip}:5432`, "-L", `127.0.0.1:${s3Port}:${s3.ip}:3900`, target], { stdio: "ignore" });
  process.once("exit", () => tunnel.kill());
  for (let tries = 0; !(await listening(dbPort)); tries += 1) {
    if (tries > 50 || tunnel.exitCode !== null) { tunnel.kill(); throw new Error("The SSH tunnel to Olympus did not open"); }
    await new Promise((done) => setTimeout(done, 200));
  }

  const pool = new pg.Pool({
    host: "127.0.0.1", port: dbPort, max: 3, connectionTimeoutMillis: 10_000,
    user: db.env.POSTGRES_USER, password: db.env.POSTGRES_PASSWORD, database: db.env.POSTGRES_DB,
  });
  pool.on("error", () => {});
  const connection = {
    pool,
    // what the main app's backend needs, kept in memory only
    settings: {
      DATABASE_URL: `postgres://${encodeURIComponent(db.env.POSTGRES_USER)}:${encodeURIComponent(db.env.POSTGRES_PASSWORD)}@127.0.0.1:${dbPort}/${db.env.POSTGRES_DB}`,
      S3_ENDPOINT: `http://127.0.0.1:${s3Port}`, S3_REGION: "garage", S3_BUCKET: bucket,
      S3_ACCESS_KEY: s3.env.GARAGE_DEFAULT_ACCESS_KEY, S3_SECRET_KEY: s3.env.GARAGE_DEFAULT_SECRET_KEY,
    },
    s3: (method, name, body) => request(s3Port, s3.env.GARAGE_DEFAULT_ACCESS_KEY, s3.env.GARAGE_DEFAULT_SECRET_KEY, method, name, body),
    close: () => { tunnel.kill(); return pool.end(); },
  };
  return { connection, tunnel };
}

// an S3 request signed the standard way (AWS signature version 4)
function request(port, accessKey, secretKey, method, name, body) {
  const hash = (data) => createHash("sha256").update(data).digest("hex");
  const hmac = (secret, data) => createHmac("sha256", secret).update(data).digest();
  const time = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = time.slice(0, 8);
  const path = `/${bucket}/${name}`;
  const content = hash(body ?? "");
  const signed = "host;x-amz-content-sha256;x-amz-date";
  const canonical = [method, path, "", `host:127.0.0.1:${port}`, `x-amz-content-sha256:${content}`, `x-amz-date:${time}`, "", signed, content].join("\n");
  const scope = `${day}/garage/s3/aws4_request`;
  const signingKey = [day, "garage", "s3", "aws4_request"].reduce(hmac, `AWS4${secretKey}`);
  const signature = hmac(signingKey, ["AWS4-HMAC-SHA256", time, scope, hash(canonical)].join("\n")).toString("hex");
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method, body, signal: AbortSignal.timeout(20_000),
    headers: {
      "x-amz-content-sha256": content, "x-amz-date": time,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
    },
  });
}

let current;
/** One shared connection; made again if the tunnel drops. */
export function olympus() {
  current ??= start().then(({ connection, tunnel }) => {
    tunnel.once("exit", () => { current = undefined; connection.pool.end().catch(() => {}); });
    return connection;
  }, (error) => { current = undefined; throw error; });
  return current;
}
