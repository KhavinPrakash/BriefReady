/**
 * Browser checks in real Chrome against the fake Gemini server (see fake-gemini.mjs).
 *   node tests/e2e.mjs desktop|mobile|errors [screenshot folder]
 */
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const [kind = "desktop", shots] = process.argv.slice(2);
const mobile = kind === "mobile";
const URL = process.env.APP_URL ?? "http://localhost:3100";
const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({
  viewport: mobile ? { width: 375, height: 740 } : { width: 1280, height: 850 },
  hasTouch: mobile,
  permissions: ["clipboard-read", "clipboard-write"],
  extraHTTPHeaders: { "x-real-ip": `e2e-${kind}-${Date.now()}` },
});
const page = await context.newPage();
page.setDefaultTimeout(12_000);
const problems = [];
page.on("pageerror", (e) => problems.push(e.message));
page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && problems.push(m.text()));

const button = (name, exact = false) => page.getByRole("button", { name, exact });
const shot = (name) => shots && page.screenshot({ path: `${shots}/${kind}-${name}.png`, fullPage: true });
const clip = async () => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, "");
const card = (id) => page.locator(`[data-point="${id}"]`);
const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page scrolls sideways");

async function analyseSample() {
  await page.goto(URL, { waitUntil: "networkidle" });
  // Click until the page has become interactive.
  while (!(await page.locator("#request").inputValue())) {
    await button("Try a sample").click();
    await page.waitForTimeout(200);
  }
  const text = await page.locator("#request").inputValue();
  await button("Analyse", true).click();
  await page.getByRole("heading", { name: "What the client said" }).waitFor();
  return text;
}

try {
  if (kind === "errors") {
    await page.goto(URL, { waitUntil: "networkidle" });
    assert.ok(await button("Analyse", true).isDisabled(), "empty input cannot be sent");
    for (const [word, message] of [["FAIL-BUSY", /busy/], ["FAIL-BAD", /usable answer/]]) {
      await page.locator("#request").fill(`${word} my text`);
      await page.locator("form button:not([type=button])").click();
      await page.getByRole("alert").filter({ hasText: message }).waitFor();
      assert.equal(await page.locator("#request").inputValue(), `${word} my text`, "input kept");
      await button("Try again").waitFor();
    }
    await shot("error");
    await context.setOffline(true);
    await button("Try again").click();
    await page.getByRole("alert").filter({ hasText: /reach the server/ }).waitFor();
    await context.setOffline(false);

    await page.locator("#request").fill("FAIL-VERIFY site for my bakery with a menu <b>x</b>");
    await button("Try again").click();
    await page.getByRole("alert").filter({ hasText: /second check could not run/ }).waitFor();
    assert.equal(await page.getByText("0 Confirmed").count(), 1, "nothing confirmed without the second check");
    assert.match(await page.getByTestId("request").innerText(), /<b>x<\/b>/, "HTML shown as text");
    await button("Change or start a new request").click();
    assert.match(await page.locator("#request").inputValue(), /^FAIL-VERIFY/, "text kept on return");
  } else {
    const text = await analyseSample();
    await fits();
    await shot("results");
    assert.equal(await page.getByTestId("request").evaluate((e) => e.textContent), text, "request unchanged");

    // Tap to trace
    await card("p5").getByRole("button").first().click();
    assert.deepEqual(await page.locator("mark").allInnerTexts(), ["live by 5 March", "ready on 20 March"]);
    assert.ok(await page.locator("mark").last().isVisible());

    assert.match(await card("vague-deadline").innerText(), /ASAP/);

    // Needs review stays out of the brief
    assert.match(await card("p7").innerText(), /Needs review/);
    await button("Copy brief").click();
    let brief = await clip();
    assert.match(brief, /\[ \] Menu page/);
    assert.match(brief, /Not included\n- Online payments/);
    assert.match(brief, /Deadline: To be confirmed/);
    assert.doesNotMatch(brief, /login|simple/i);

    // Copies include edits
    await page.locator("#brief-features").fill("- My own feature text");
    await button("Copy brief").click();
    assert.match(await clip(), /My own feature text/);
    await page.getByLabel("Question 1", { exact: true }).fill("My own question?");
    await button("Move question 1 down").click();
    await button("Copy questions").click();
    const q = (await clip()).split("\n");
    assert.equal(q.length, 5);
    assert.equal(q[1], "2. My own question?");

    // Correct a wrong point: a made-up quote is refused
    await card("p7").getByRole("button", { name: "Edit" }).click();
    await card("p7").getByLabel("The client’s exact words").fill("not there");
    await button("Save").click();
    await card("p7").getByRole("alert").waitFor();
    await button("Cancel").click();
    await card("p7").getByRole("button", { name: /Remove/ }).click();
    assert.equal(await card("p7").count(), 0);

    // Client reply
    await page.locator("#reply-text").fill("5 March is right. Budget is 25,000 rupees. Please drop the contact form.");
    await button("Update the brief").click();
    await page.getByText("The reply changed 3 points").waitFor();
    await page.getByText("The points changed after your edit").waitFor();
    assert.match(await card("p5").innerText(), /Confirmed[\s\S]*Before: Unclear/);
    assert.match(await card("p3").innerText(), /Conflict/);
    assert.equal(await card("p7").count(), 0, "removed point stays removed");
    await fits();
    await shot("reply");
    await card("p3").getByRole("button", { name: /^Use “drop/ }).click();
    await button("Copy brief").click();
    brief = await clip();
    assert.match(brief, /Not included\n- Contact form\n- Online payments|Not included\n- Online payments\n- Contact form/);
    assert.match(brief, /25,000/);
  }
  assert.deepEqual(problems, []);
  console.log(`PASS ${kind}`);
} catch (e) {
  await shot("failed");
  console.log(`FAIL ${kind}: ${e.message}\n${problems.join("\n")}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
