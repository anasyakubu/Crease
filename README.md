# Crease

Crease is a personal reference board for designers. Collect screenshots from Dribbble, Pinterest, portfolios, or any other website. Save a specific section to get its layout, likely typography, palette, spacing, image treatment, components, responsive guidance, and a standalone design prompt.

For Vercel hosting, follow [Deploy Crease on Vercel](DEPLOY-VERCEL.md). The Vercel edition includes authenticated serverless API entry points alongside the frontend.

## Run the app

Requires Node.js 22.12 or newer and npm. Extract the ZIP, open a terminal in the folder containing this README, and run:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. Six starter studies based on the supplied artwork are immediately available. Open a reference, choose **Design prompt**, and select **Copy prompt**. Search, section filters, and browser-local pins work with the starter collection. The starter notes are hand-authored.

## Enable your saved library

1. Copy the root `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`).
2. Set `MONGODB_URI` to a local MongoDB instance or Atlas connection string. The account needs read/write access to `MONGODB_DB` (default `crease`).
3. Create a private S3 bucket. Set `S3_BUCKET` and its `AWS_REGION`. Supply AWS credentials using a local AWS profile, environment credentials, or the SDK's default credential chain. The identity needs `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject` on `arn:aws:s3:::YOUR_BUCKET/crease/*`. Images are read through Express. Keep public access blocked.
4. Add one or more provider keys. The default order is OpenAI, Anthropic, DeepSeek. Each provider receives the screenshot, reference title, section, source URL, and design notes when attempted. A transport error, unsuccessful status, timeout, or invalid breakdown advances to the next configured provider. Use vision-capable model IDs accessible to your provider account. Change the model IDs and provider order in `.env`.
5. Restart the app. Choose **Save inspiration**, upload a cropped screenshot, name the reference, select its section, and save. The optional URL preserves attribution. Up to 10 MB and 48 megapixels per input. S3 stores a normalized JPEG. MongoDB stores the reference, analysis, and prompt.
6. For URL-only saves set `SCREENSHOTONE_ACCESS_KEY`. With that option the public URL goes to ScreenshotOne for a 1440 × 1000 viewport capture. For a precise section, authenticated page, or a site that blocks automated capture, attach your screenshot.

The save request waits for analysis. If all providers fail, the reference stays in the library with a retry action. If the browser closes during analysis, reopen the board to check the saved record. Font identification and spacing values from a screenshot are estimates.

## Build and verify

```sh
npm test
npm run build
npm start
```

The production Express server serves the built frontend at http://127.0.0.1:4040. Local mode listens on loopback. Vercel mode protects the shared personal workspace with HTTPS Basic authentication.

## Monorepo

- `apps/web` — React, Vite, TypeScript, Lucide, locally bundled DM Sans and Barlow Condensed, and cropped reference artwork.
- `apps/api` — Express, Node.js, TypeScript, MongoDB driver, AWS SDK, image normalization, and three vision provider API adapters.
- `packages/contracts` — shared TypeScript definitions for references and breakdowns.
- Root package and lockfile — install all dependencies once. All provider keys stay on the server.

## Reference material

The starter plates are crops of the two JPGs supplied for this project. The interface uses their ruled paper, folder tabs, block lettering and taped photo treatment. Keep the artwork's original usage rights in mind if redistributing a public edition.

[DeepSeek vision request format](https://api-docs.deepseek.com/guides/vision/) · [ScreenshotOne capture options](https://screenshotone.com/docs/options/)

