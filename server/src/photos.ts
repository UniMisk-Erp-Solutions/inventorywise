import { createHash, createHmac } from "node:crypto";
import { AppError } from "./errors.ts";

/** Where item photos are kept when S3 storage is set up; without it they stay in PostgreSQL. */
export interface PhotoStore {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
}

export interface S3Settings { endpoint: string; region: string; bucket: string; accessKey: string; secretKey: string }

const hash = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const hmac = (secret: string | Buffer, data: string) => createHmac("sha256", secret).update(data).digest();

/** Named by organisation and content, so a photo is never written over by a different one. */
export const photoKey = (orgId: string, data: Buffer, contentType: string) =>
  `inventory/${orgId}/${hash(data)}.${contentType.split("/")[1]}`;

/** An S3 bucket, path style, requests signed with AWS signature version 4. */
export function s3Photos({ endpoint, region, bucket, accessKey, secretKey }: S3Settings, fetchFn = fetch): PhotoStore {
  const base = new URL(endpoint);

  const send = async (method: "GET" | "PUT", key: string, data?: Buffer) => {
    const time = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const day = time.slice(0, 8);
    const path = `/${bucket}/${key}`;
    const content = hash(data ?? "");
    const signed = "host;x-amz-content-sha256;x-amz-date";
    const canonical = [method, path, "", `host:${base.host}`, `x-amz-content-sha256:${content}`, `x-amz-date:${time}`, "", signed, content].join("\n");
    const scope = `${day}/${region}/s3/aws4_request`;
    const signingKey = [day, region, "s3", "aws4_request"].reduce<string | Buffer>(hmac, `AWS4${secretKey}`);
    const signature = hmac(signingKey, ["AWS4-HMAC-SHA256", time, scope, hash(canonical)].join("\n")).toString("hex");
    const response = await fetchFn(new URL(path, base), {
      method, body: data && new Uint8Array(data), signal: AbortSignal.timeout(20_000),
      headers: {
        "x-amz-content-sha256": content, "x-amz-date": time,
        authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
      },
    }).catch(() => null);
    if (!response?.ok) throw new AppError(503, "photo_storage_unavailable", "The photo storage is not reachable. Try again shortly.");
    return response;
  };

  return {
    async put(key, data) { await send("PUT", key, data); },
    async get(key) { return Buffer.from(await (await send("GET", key)).arrayBuffer()); },
  };
}
