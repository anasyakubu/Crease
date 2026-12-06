# Deploy Crease on Vercel

Deploy the entire repository as one Vercel project. Vercel serves the Vite build and maps the three files under the root api/ directory to the Express API. All browser requests stay on the same origin.

1. Extract the ZIP. Commit the contents of the folder containing vercel.json to a private Git repository. Keep .env and node_modules out of Git.
2. In Vercel choose Add New → Project and import the repository. Select the folder containing vercel.json and the root package-lock.json as the Root Directory. Select Other as the framework. The supplied vercel.json runs npm ci, builds both apps with npm run build, and serves apps/web/dist. Select Node.js 22.x or 24.x and enable Fluid compute for the 300-second function duration.
3. In MongoDB Atlas create a database user with readWrite access to crease, enable network access from your Vercel deployment, and copy the application connection string. Use the Vercel egress IPs in the Atlas IP access list when static egress is configured. Your laptop's IP alone only covers local development.
4. Create a private S3 bucket. Give a dedicated AWS identity GetObject, PutObject and DeleteObject permission on arn:aws:s3:::YOUR_BUCKET/crease/*. Create an access key for that identity.
5. Add these Vercel environment variables before deploying. Select Production and any Preview environment you intend to use. Use separate storage and credentials for previews when they should have a separate library.

| Variable | Value |
| --- | --- |
| CREASE_PASSWORD | A long, unique workspace password. Username is crease. |
| MONGODB_URI | Atlas application connection string with database credentials |
| MONGODB_DB | crease |
| S3_BUCKET | Private bucket name |
| S3_REGION | Bucket region |
| S3_ACCESS_KEY_ID | Dedicated AWS identity's access key ID |
| S3_SECRET_ACCESS_KEY | Matching AWS secret key |
| OPENAI_API_KEY | OpenAI key, or configure one of the other providers |
| ANTHROPIC_API_KEY / DEEPSEEK_API_KEY | Optional alternate providers |
| SCREENSHOTONE_ACCESS_KEY | Optional, for capturing a public URL without an upload |

Use the variable names exactly. Keep all secrets server-side. Optional model overrides and provider priority are in .env.example.

6. Deploy. Open /api/clips on the resulting HTTPS domain. Sign in at the browser prompt with username crease and CREASE_PASSWORD. A fresh connected database returns an empty JSON array. Open / on that same domain and save a small screenshot. Open its breakdown, copy the prompt, and refresh to verify persistence.
7. After editing environment variables, redeploy. Hobby's default function request limit is 4.5 MB including the multipart envelope, so keep hosted screenshots under 4 MB. The local app supports 10 MB. See Vercel's function limits for its larger-body option on eligible plans.

The starter board and bundled artwork are public. Each API route requires the workspace password on Vercel, including access to private saved images. This is a single personal workspace. Browser-native Basic authentication uses HTTPS on Vercel.

Troubleshooting: a 401 means credentials were missing or incorrect. A 403 on a save can indicate a foreign origin. A 503 on the library generally points to Atlas connectivity or configuration. A saved reference with an analysis error can be retried after fixing the AI key or model and redeploying. The Vercel Functions logs can help distinguish a database connection error from an AWS permissions error.

Documentation: https://vercel.com/docs/project-configuration/vercel-json and https://vercel.com/docs/functions/limitations
