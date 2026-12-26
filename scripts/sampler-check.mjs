import { readScope } from "../capture/scope.js";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readState, record } from "../capture/read.js";
import { preview } from "vite";
const server = await preview({ preview: { port: 4287, strictPort: true } });
const browser = await chromium.launch();
try {
  const source = await browser.newPage(),
    page = await browser.newPage();
  await source.setContent(
    '<section><input type="range" min="0" max="1" step="1" value="1"><input type="checkbox"><a href="https://example.org/data">Visible output</a></section>',
  );
  const scoped = await browser.newPage();
  await scoped.setContent(
    '<article data-message-author-role="assistant"><h2>Visible</h2><p hidden>private</p><form>private</form><input type="password" value="private"><figure><a href="https://example.org/?token=private">Chart</a><svg width="40" height="40"><circle cx="10" cy="10" r="5"/></svg></figure></article>',
  );
  await scoped.evaluate(() => getSelection().selectAllChildren(document.querySelector("a")));
  for (const mode of ["reply", "chart", "thread"]) {
    const value = await scoped.evaluate(readScope, mode);
    assert(value.includes("Chart") && value.includes("circle") && !value.includes("private"));
  }
  await scoped.setContent(
    "<section><form><fieldset><legend>Pick</legend><label><input type=radio name=secret checked>A</label><label><input type=radio name=secret>B</label><button type=submit>Save</button></fieldset><input type=hidden value=secret></form></section>",
  );
  await scoped.evaluate(() => getSelection().selectAllChildren(document.querySelector("legend")));
  const quiz = await scoped.evaluate(readScope, "component");
  assert.match(quiz, /radio/);
  assert.match(quiz, /checked/);
  assert.doesNotMatch(quiz, /secret|hidden|<form/);
  await scoped.setContent(
    '<section style="border:1px solid; padding:16px"><h3>Public card</h3><div style="display:flex;height:12px"><span style="width:40%;background:green"></span><span style="width:60%;background:red"></span></div><input type=number name=private min=1 step=1 value=2><input type=range aria-label=width value=5 min=1 max=10><input type=number autocomplete=one-time-code value=888888><div hidden>secret</div></section>',
  );
  await scoped.evaluate(() => {
    document.querySelector("input").value = "17";
    getSelection().selectAllChildren(document.querySelector("h3"));
  });
  const capture = await scoped.evaluate(readScope, "component");
  assert.match(capture, /value="17"/);
  assert.match(capture, /data-share="40%"/);
  assert.match(capture, /data-share="60%"/);
  assert.doesNotMatch(capture, /private|secret|888888/);
  await scoped.setContent(
    '<section><p>Visible</p><input type="number" value="2"><input type=password value="unsafe"></section>',
  );
  await scoped.evaluate(() => getSelection().selectAllChildren(document.querySelector("p")));
  assert.equal(await scoped.evaluate(readScope, "component"), undefined);
  await scoped.close();
  let group;
  for (const checked of [false, true]) {
    await source.evaluate((v) => {
      document.querySelector("input[type=checkbox]").checked = v;
      const a = document.querySelector("a");
      a.textContent = v ? "Visible B" : "Visible A";
      const range = document.createRange();
      range.selectNodeContents(a.firstChild);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }, checked);
    group = record(group, await source.evaluate(readState), "pair");
  }
  assert.deepEqual(
    group.samples.map((s) => s.at),
    [
      [1, 0],
      [1, 1],
    ],
  );
  assert.match(group.markdown, /https:\/\/example.org\/data/);
  console.log("multi-control group + selected link passed");
  for (const [kind, markup] of [
    ["range", '<input type="range" min="0" max="2" step="1" value="0">'],
    ["switch", '<button role="switch" aria-checked="false">Toggle</button>'],
    [
      "tabs",
      '<div role="tablist"><button role="tab" aria-selected="true">First</button><button role="tab" aria-selected="false">Second</button></div>',
    ],
  ]) {
    await source.setContent(
      markup + '<p>One · 24</p><input type="password" value="private"><div hidden>hidden</div>',
    );
    let data;
    for (const i of [0, 1]) {
      await source.evaluate(
        ({ i, kind }) => {
          if (kind === "range") document.querySelector("input").value = String(2 * i);
          if (kind === "switch")
            document.querySelector("button").setAttribute("aria-checked", String(Boolean(i)));
          if (kind === "tabs")
            document.querySelectorAll("button").forEach((b, j) => {
              b.setAttribute("aria-selected", String(i === j));
            });
          const p = document.querySelector("p");
          p.textContent = i ? "Two · 48" : "One · 24";
          const range = document.createRange();
          range.selectNodeContents(p.firstChild);
          const sel = getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        },
        { i, kind },
      );
      data = record(data, await source.evaluate(readState), "fixture");
    }
    assert(!/private|hidden/.test(data.markdown));
    await page.goto("http://127.0.0.1:4287/chat-exportable/");
    await page.evaluate((text) => {
      const e = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(e, "clipboardData", {
        value: { getData: (t) => (t === "text/plain" ? text : "") },
      });
      document.dispatchEvent(e);
    }, data.markdown);
    const target = page.locator(".ce-interaction");
    await target.waitFor({ timeout: 5000 });
    assert.match(await target.textContent(), /Two · 48/);
    await target.locator("button").click();
    assert.match(await target.textContent(), /One · 24/);
    console.log(
      JSON.stringify({
        kind,
        samples: data.samples,
        source: "synthetic browser DOM",
        replayed: true,
      }),
    );
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
