import { chromium } from "playwright-core";
import { configSchema } from "../packages/core";
import { Provider, assess, JudgeStop } from "../packages/judge";
import { version } from "../packages/judge/prompts";
import items from "../fixtures/eval.json";
const c = configSchema.parse(
  await Bun.file(process.argv[2] ?? "fokus.config.json").json(),
);
if (!c.judge) throw Error("Configure judge");
const provider = new Provider(c.judge);
const browser = await chromium.launch({
  executablePath: process.env.FOKUS_BROWSER,
});
let correct = 0,
  falsePositives = 0,
  negatives = 0,
  missing = 0;
try {
  const page = await browser.newPage();
  for (const item of items) {
    await page.setContent(
      '<div style="width:160px;height:160px;padding:20px"><div style="width:100%;height:100%;background:' +
        item.color +
        ";border-radius:" +
        (item.shape === "circle" ? "50%" : "0") +
        '"></div></div>',
    );
    const image = await page.locator("body > div").screenshot();
    const data = JSON.stringify({
      task: "alt-meaningful",
      html: '<img alt="' + item.alt + '">',
      context: "Naklejka. Opis powinien podawać kształt i kolor.",
    });
    let answer: Awaited<ReturnType<typeof assess>> = null;
    try {
      answer = await assess(
        provider,
        [c.judge.provider, c.judge.endpoint, c.judge.model].join("/"),
        data,
        [image.toString("base64")],
      );
    } catch (e) {
      if (!(e instanceof JudgeStop)) throw e;
      console.error(e.message);
    }
    console.log(
      JSON.stringify({
        alt: item.alt,
        expected: item.problem,
        predicted: answer?.problem ?? null,
        certainty: answer?.certainty,
        explanation: answer?.pl,
      }),
    );
    if (!answer) {
      missing++;
      continue;
    }
    if (!item.problem) {
      negatives++;
      if (answer.problem) falsePositives++;
    }
    if (answer.problem === item.problem) correct++;
  }
  console.log({
    version,
    model: c.judge.model,
    total: items.length,
    missing,
    accuracy: correct / items.length,
    falsePositiveRate: negatives ? falsePositives / negatives : null,
  });
  if (missing) process.exitCode = 2;
} finally {
  await browser.close();
}
