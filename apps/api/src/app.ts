import express from "express";
import multer from "multer";
import { MongoClient } from "mongodb";
import {
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Clip, Provider } from "@crease/contracts";
import { analyze } from "./analyze.js";

type Saved = Clip & {
  _id: string;
  key: string;
  notes: string;
  preferred?: Provider;
};
const mongo = new MongoClient(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017",
  { serverSelectionTimeoutMS: 4000 },
);
const clips = mongo
  .db(process.env.MONGODB_DB || "crease")
  .collection<Saved>("references");
const bucket = process.env.S3_BUCKET;
const s3 = new S3Client({
  region: process.env.S3_REGION || process.env.AWS_REGION || "us-east-1",
  ...(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY ? {
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
  } : {})
});
const app = express();
app.disable("x-powered-by");
// Personal workspace. Reject foreign hosts/origins, including DNS rebinding.
app.use("/api", (req, res, next) => {
  const local = (host: string) =>
    ["localhost", "127.0.0.1", "[::1]"].includes(host);
  if (process.env.VERCEL === "1") {
    res.set("Cache-Control", "private, no-store");
    const password = process.env.CREASE_PASSWORD;
    if (!password) {
      res.status(503).json({ error: "Set CREASE_PASSWORD and redeploy." });
      return;
    }
    const expected = "Basic " + Buffer.from("crease:" + password).toString("base64");
    const digest = (value: string) => createHash("sha256").update(value).digest();
    if (!timingSafeEqual(digest(req.get("authorization") || ""), digest(expected))) {
      res.set("WWW-Authenticate", 'Basic realm="Crease", charset="UTF-8"').sendStatus(401);
      return;
    }
  } else if (!local(req.hostname)) {
    res.sendStatus(403);
    return;
  }
  const origin = req.get("origin");
  if (
    origin &&
    !(process.env.VERCEL === "1" && origin === "https://" + req.get("host")) &&
    ![
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:4040",
      "http://127.0.0.1:4040",
    ].includes(origin)
  ) {
    res.sendStatus(403);
    return;
  }
  if (req.method !== "GET" && req.get("X-Crease-Request") !== "board") {
    res.sendStatus(403);
    return;
  }
  next();
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 10 * 1024 * 1024, fields: 6, fieldSize: 6000 },
});
const schema = z.object({
  title: z.string().trim().min(1).max(120),
  section: z.string().trim().min(1).max(60),
  notes: z.string().max(4000).default(""),
  source: z
    .string()
    .trim()
    .max(2048)
    .default("")
    .refine(
      (v) => !v || (/^https?:\/\//i.test(v) && URL.canParse(v)),
      "Enter a valid http or https URL.",
    ),
  preferred: z.enum(["openai", "anthropic", "deepseek"]).optional(),
});
function visible({ _id, key, notes, preferred, ...clip }: Saved): Clip {
  return clip;
}
app.get("/api/clips", async (_req, res) => {
  const rows = await clips.find().sort({ created: -1 }).toArray();
  res.json(rows.map(visible));
});
async function capture(source: string) {
  if (!process.env.SCREENSHOTONE_ACCESS_KEY)
    throw new Error(
      "Attach a screenshot or configure ScreenshotOne for URL capture.",
    );
  const q = new URLSearchParams({
    access_key: process.env.SCREENSHOTONE_ACCESS_KEY,
    url: source,
    format: "jpeg",
    viewport_width: "1440",
    viewport_height: "1000",
  });
  const res = await fetch("https://api.screenshotone.com/take?" + q, {
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/"))
    throw new Error(
      "Could not capture this URL. Attach a screenshot of the section.",
    );
  return Buffer.from(await res.arrayBuffer());
}
async function normalized(input: Buffer) {
  const pipeline = sharp(input, {
    limitInputPixels: 48000000,
    failOn: "error",
  });
  const meta = await pipeline.metadata();
  if (!["jpeg", "webp", "png"].includes(meta.format || ""))
    throw new Error("Unsupported image");
  return pipeline
    .rotate()
    .resize({
      width: 2200,
      height: 3200,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#fff" })
    .jpeg({ quality: 88 })
    .toBuffer();
}
const busy = new Set<string>();
async function runAnalysis(doc: Saved, image: Buffer) {
  busy.add(doc.id);
  try {
    try {
      Object.assign(doc, await analyze(image, doc, doc.preferred));
      delete doc.error;
    } catch (e) {
      doc.error = e instanceof Error ? e.message : "Retry analysis.";
    }
    await clips.updateOne(
      { _id: doc.id },
      doc.analysis
        ? {
            $set: { analysis: doc.analysis, provider: doc.provider },
            $unset: { error: "" },
          }
        : { $set: { error: doc.error } },
    );
    return visible(doc);
  } finally {
    busy.delete(doc.id);
  }
}
app.post("/api/clips", upload.single("image"), async (req, res) => {
  const fields = schema.safeParse(req.body);
  if (!fields.success) {
    res.status(400).json({ error: fields.error.issues[0].message });
    return;
  }
  if (!bucket) {
    res
      .status(503)
      .json({
        error: "Configure a private S3 bucket in .env to save references.",
      });
    return;
  }
  let input = req.file?.buffer;
  if (!input) {
    if (!fields.data.source) {
      res.status(400).json({ error: "Attach an image or enter a source URL." });
      return;
    }
    try {
      input = await capture(fields.data.source);
    } catch (e) {
      res
        .status(422)
        .json({ error: e instanceof Error ? e.message : "Capture failed." });
      return;
    }
  }
  let image: Buffer;
  try {
    image = await normalized(input);
  } catch {
    res
      .status(400)
      .json({ error: "Use a PNG, JPEG or WebP under 48 megapixels." });
    return;
  }
  const id = randomUUID(),
    key = "crease/" + id + ".jpg";
  await mongo.connect();
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: image,
      ContentType: "image/jpeg",
    }),
  );
  const doc: Saved = {
    ...fields.data,
    id,
    _id: id,
    key,
    image: "/api/clips/" + id + "/image",
    created: new Date().toISOString(),
    error: "Analysis pending. Retry if interrupted.",
  };
  try {
    await clips.insertOne(doc);
  } catch (e) {
    // A lost insert acknowledgement may follow a committed write.
    if (!(await clips.findOne({ _id: id })))
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    throw e;
  }
  res.status(201).json(await runAnalysis(doc, image));
});
async function readImage(key: string) {
  const result = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  return Buffer.from(await result.Body!.transformToByteArray());
}
app.get("/api/clips/:id/image", async (req, res) => {
  const doc = await clips.findOne({ _id: req.params.id });
  if (!doc) {
    res.sendStatus(404);
    return;
  }
  res
    .type("jpeg")
    .set("Cache-Control", "private, max-age=3600")
    .send(await readImage(doc.key));
});
app.post("/api/clips/:id/analyze", async (req, res) => {
  const doc = await clips.findOne({ _id: req.params.id });
  if (!doc) {
    res.sendStatus(404);
    return;
  }
  if (doc.analysis) {
    res.json(visible(doc));
    return;
  }
  const image = await readImage(doc.key);
  if (busy.has(doc.id)) {
    res
      .status(409)
      .json({ error: "Analysis is already running. Refresh in a moment." });
    return;
  }
  res.json(await runAnalysis(doc, image));
});
app.use("/api", (_req, res) => res.sendStatus(404));
app.use(
  express.static(fileURLToPath(new URL("../../web/dist/", import.meta.url))),
);
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: "Upload one image, up to 10 MB." });
      return;
    }
    console.error(
      "Workspace request failed:",
      err instanceof Error ? err.name : "Unexpected error",
    );
    res
      .status(503)
      .json({
        error:
          "Workspace storage unavailable. Check MongoDB and S3 configuration.",
      });
  },
);
export default app;

