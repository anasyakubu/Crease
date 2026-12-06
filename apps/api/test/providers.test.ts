import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/analyze.js";
const originalFetch = globalThis.fetch;
const env = { ...process.env };
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const name of [
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "DEEPSEEK_API_KEY",
    "PROVIDER_ORDER",
  ]) {
    if (env[name] === undefined) delete process.env[name];
    else process.env[name] = env[name];
  }
});
const reference = { title: "Studio", source: "", section: "Hero", notes: "" };
const analysis = {
  layout: "Two columns",
  typography: "Condensed sans",
  palette: ["#FFE080"],
  spacing: "Wide gutters",
  imagery: "Taped prints",
  components: "Tabs",
  responsive: "Stack images",
  prompt: "Build a responsive studio hero.",
};
const image = Buffer.from("test-image");
test("invalid OpenAI output falls back to Anthropic with the same screenshot", async () => {
  process.env.OPENAI_API_KEY = "fixture";
  process.env.ANTHROPIC_API_KEY = "fixture";
  process.env.PROVIDER_ORDER = "openai,anthropic";
  const calls: string[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    const body = JSON.parse(String(init?.body));
    if (calls.length === 1) {
      assert.equal(
        body.messages[1].content[1].image_url.url,
        "data:image/jpeg;base64," + image.toString("base64"),
      );
      return Response.json({ choices: [{ message: { content: "{}" } }] });
    }
    assert.equal(
      body.messages[0].content[0].source.data,
      image.toString("base64"),
    );
    return Response.json({
      content: [{ type: "text", text: JSON.stringify(analysis) }],
    });
  };
  const result = await analyze(image, reference);
  assert.equal(result.provider, "Anthropic");
  assert.equal(calls.length, 2);
  assert.deepEqual(result.analysis, analysis);
});
test("DeepSeek receives the actual visual reference after a provider outage", async () => {
  process.env.OPENAI_API_KEY = "fixture";
  process.env.DEEPSEEK_API_KEY = "fixture";
  process.env.PROVIDER_ORDER = "openai,deepseek";
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("openai.com"))
      return new Response("", { status: 503 });
    assert.match(String(url), /deepseek.com/);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.messages[1].content[1].type, "image_url");
    return Response.json({
      choices: [{ message: { content: JSON.stringify(analysis) } }],
    });
  };
  assert.equal((await analyze(image, reference)).provider, "DeepSeek");
});
test("missing credentials leave an actionable retry message", async () => {
  for (const key of ["OPENAI_API_KEY", "DEEPSEEK_API_KEY", "ANTHROPIC_API_KEY"])
    delete process.env[key];
  await assert.rejects(analyze(image, reference), /Set an AI provider key/);
});
