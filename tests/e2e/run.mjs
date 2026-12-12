import { diagnose } from "@anicolao/e2e/diagnose";
import { checkEmulators } from "./helpers/emulators.mjs";
import { checkSuite } from "@anicolao/e2e/suite";
import { candidateDigest } from "@anicolao/e2e/candidate";
import { createHash } from "node:crypto";
import { chromium, webkit } from "@playwright/test";
import { identifyPng, comparePng, StepInventory } from "@anicolao/e2e";
import { writeViewer } from "@anicolao/e2e/viewer";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { build, preview } from "vite";
import assert from "node:assert/strict";
import { expect } from "./helpers/table.mjs";
import * as full from "./full-game/full-game.spec.mjs";
import * as friends from "./friends/friends.spec.mjs";
const root = ".firebase/tablet-review";
const read = async (path) =>
  JSON.parse(await readFile(root + "/" + path, "utf8"));
const write = (path, value) =>
  writeFile(root + "/" + path, JSON.stringify(value, null, 2) + "\n");
const mode = process.argv[2];
assert.ok(["capture", "compare"].includes(mode));
const comparing = mode === "compare";
await checkEmulators();
Object.assign(process.env, {
  VITE_EMULATOR_HOST: "127.0.0.1",
  VITE_USE_FIREBASE_EMULATORS: "true",
  VITE_FIREBASE_AUTH_EMULATOR_PORT: "9697",
  VITE_FIRESTORE_EMULATOR_PORT: "8697",
  VITE_PREVIEW_ID: "tablet-review",
  PUBLIC_BASE_PATH: "/",
});
const outDir = ".firebase/tablet-build";
await build({ build: { outDir, emptyOutDir: true }, logLevel: "error" });
const server = await preview({
  build: { outDir },
  preview: { host: "127.0.0.1", port: 6197, strictPort: true },
});
const url = "http://127.0.0.1:6197/";
const index = [],
  captures = [],
  environment = [];
const digest = (value) =>
  "sha256:" + createHash("sha256").update(value).digest("hex");
const allProfiles = [
  { width: 1194, height: 834 },
  { width: 834, height: 1194 },
];
const stories = [full, friends];
const allEngines = { chromium, webkit };
const selected = process.env.TABLET_ENGINE;
const width = Number(process.env.TABLET_WIDTH);
const engines = selected ? { [selected]: allEngines[selected] } : allEngines;
const profiles = width
  ? allProfiles.filter((p) => p.width === width)
  : allProfiles;
assert.ok(
  profiles.length && Object.values(engines).every(Boolean),
  "Unknown tablet profile",
);

const required = [];
for (const engine of Object.keys(engines))
  for (const { width, height } of profiles)
    for (const story of stories) {
      required.push({
        id: engine + "-" + width + "x" + height + "-" + story.id,
      });
    }
const results = [];

const source = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
// Do not bind uncommitted source changes to an unrelated revision.
assert.equal(
  execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim(),
  "",
  "Commit changes before capturing or comparing a candidate",
);
const platform = process.platform + "-" + process.arch;
async function run(browser, engine, viewport, story, room) {
  const profile = [
    engine,
    viewport.width + "x" + viewport.height,
    platform,
  ].join("-");
  console.log(mode, profile, story.id);
  const dir = "walkthroughs/" + profile + "/" + story.id;
  const entry = {
    id: story.id,
    title: story.title,
    platform: profile,
    manifest: dir + "/steps.json",
    readme: dir + "/README.md",
  };
  const settings = {
    viewport,
    hasTouch: true,
    deviceScaleFactor: 1,
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion: story.motion ? "no-preference" : "reduce",
  };
  const metadata = { source, profile, browser: browser.version(), settings };
  environment.push({
    story: story.id,
    profile,
    browser: metadata.browser,
    settings,
  });
  const baseline = comparing ? await read(entry.manifest) : null;
  if (comparing) assert.deepEqual(baseline.metadata, metadata);
  else await mkdir(root + "/" + dir, { recursive: true });
  const steps = [],
    inventory = new StepInventory(story.inventory),
    errors = [];
  const pages = [];
  try {
    for (const name of story.names) {
      const p = await browser.newPage(settings);
      pages.push(p);
      p.setDefaultTimeout(2000);
      p.on("pageerror", (e) => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(url);
      await expect(p.locator("#create-game")).toBeVisible();
    }
    async function step(id, description, assertion, check) {
      inventory.record(id);
      console.log(id);
      await check();
      for (const p of pages)
        await expect(
          p.locator("[data-auto-status]").filter({ hasText: "Saving choices" }),
        ).toHaveCount(0);
      const number = steps.length + 1,
        views = [];
      for (const [i, p] of pages.entries()) {
        const name = story.names[i];
        // The inspector's pause message takes precedence over "Saving choices".
        // Wait for the actual persisted outbox to drain before capturing its layers.
        await p.waitForFunction(
          () =>
            !Object.keys(localStorage).some((key) =>
              key.startsWith("supermega:pending:tablet-review:"),
            ),
        );
        await p.waitForFunction(async () => {
          const images = Array.from(document.images);
          await Promise.all([
            document.fonts.ready,
            ...images.map((img) => img.decode()),
          ]);
          await new Promise(requestAnimationFrame);
          return (
            document.fonts.status === "loaded" &&
            Array.from(document.images).every(
              (x) => x.complete && x.naturalWidth > 0,
            ) &&
            !document.querySelector(".player-zone[aria-busy=true]")
          );
        });
        await p.waitForFunction(() =>
          document
            .getAnimations()
            .every(
              (a) =>
                a.playState !== "running" ||
                a.effect.getComputedTiming().endTime === Infinity,
            ),
        );
        await expect
          .poll(() =>
            p.evaluate(
              () =>
                document.documentElement.scrollHeight <= innerHeight &&
                document.documentElement.scrollWidth <= innerWidth &&
                [
                  ...document.querySelectorAll(
                    ".front-card,.front-number,.offer-piece,.game-boxes .lucky-card,.ready-button,.round-history li,.score-sheet",
                  ),
                ].every((el) => {
                  const b = el.getBoundingClientRect();
                  return (
                    b.left >= -0.5 &&
                    b.top >= -0.5 &&
                    b.right <= innerWidth + 0.5 &&
                    b.bottom <= innerHeight + 0.5
                  );
                }),
            ),
          )
          .toBe(true);
        const prefix =
          dir + "/" + String(number).padStart(3, "0") + "-" + id + "-" + name;
        const image = prefix + ".png",
          dom = prefix + ".txt";
        // The UI conditions above have a 2s limit. PNG readback and encoding
        // can take longer on hosted WebKit runners, especially on first use.
        const snap = () => p.screenshot({ caret: "hide", timeout: 10000 });
        let bytes = await snap();
        if (engine === "chromium" || story.motion) {
          // Require a stable composite before consulting any candidate bytes.
          // Composited layers can still be painting after the DOM settles.
          await expect
            .poll(async () => {
              const next = await snap();
              const stable = next.equals(bytes);
              bytes = next;
              return stable;
            })
            .toBe(true);
        }
        const info = identifyPng(bytes);
        assert.equal(info.width, viewport.width);
        assert.equal(info.height, viewport.height);
        captures.push({ id: prefix, image: info });
        if (comparing) {
          const expected = baseline.steps[number - 1].views[i];
          const reference = await readFile(root + "/" + image);
          assert.ok(
            comparePng(reference, expected.info).ok,
            "Candidate file changed: " + image,
          );
          if (!comparePng(bytes, expected.info).ok) {
            const report = await diagnose(
              bytes,
              expected.info.blobDigest,
              { get: async () => reference },
              ".firebase/tablet-failure/" + prefix,
            );
            console.error(report);
            throw Error("PNG mismatch " + prefix);
          }
        } else {
          await writeFile(root + "/" + image, bytes);
          await writeFile(
            root + "/" + dom,
            await p.locator("body").ariaSnapshot(),
          );
        }
        views.push({ name, image, dom, info });
      }
      assert.deepEqual(errors, []);
      steps.push({
        id,
        number,
        description,
        actor: story.names.join(" and "),
        assertions: [
          assertion,
          "Visible cards and controls fit the viewport without document scrolling.",
        ],
        views,
      });
    }
    await story.play({ pages, step, room });
    inventory.finish();
    const manifest = { ...entry, metadata, steps };
    if (comparing) assert.deepEqual(manifest, baseline);
    else {
      await write(entry.manifest, manifest);
      const markdown = steps
        .map(
          (s) =>
            "## " +
            s.number +
            ". " +
            s.description +
            "\n\n" +
            s.assertions.join("\n\n") +
            "\n\n" +
            s.views
              .map((v) => "![" + v.name + "](" + v.image.split("/").pop() + ")")
              .join("\n\n"),
        )
        .join("\n\n");
      await writeFile(
        root + "/" + entry.readme,
        "# " +
          story.title +
          "\n\n" +
          profile +
          " · Review candidates awaiting approval\n\n" +
          markdown +
          "\n",
      );
    }
    index.push(entry);
    results.push({
      id:
        engine + "-" + viewport.width + "x" + viewport.height + "-" + story.id,
      status: "passed",
      attempts: 1,
    });
  } catch (error) {
    for (const [i, p] of pages.entries()) {
      console.error((await p.locator("body").innerText()).slice(0, 500));
      await p
        .screenshot({ path: ".firebase/error-" + i + ".png" })
        .catch(() => {});
    }
    throw error;
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
}
try {
  if (!comparing) {
    await rm(root, { recursive: true, force: true });
    await writeViewer(root, {
      title: "Super Mega Lucky Box · Tablet candidates",
    });
  }
  // Each engine has its own deterministic room range, independent of worker order.
  await Promise.all(
    Object.entries(engines).map(async ([engine, type]) => {
      const browser = await type.launch();
      try {
        for (const viewport of profiles) {
          const slot =
            Object.keys(allEngines).indexOf(engine) * allProfiles.length +
            allProfiles.indexOf(viewport);
          let room = slot * stories.length;
          for (const story of stories) {
            await run(browser, engine, viewport, story, ++room);
          }
        }
      } finally {
        await browser.close();
      }
    }),
  );
  const suite = checkSuite(required, results);
  assert.ok(suite.ok, suite.errors.join("\n"));
  const byId = (a, b) => a.id.localeCompare(b.id);
  index.sort((a, b) => a.manifest.localeCompare(b.manifest));
  captures.sort(byId);
  environment.sort((a, b) =>
    (a.profile + a.story).localeCompare(b.profile + b.story),
  );
  const env = {
    environment,
    node: process.version,
    lock: digest(await readFile("package-lock.json")),
    runner: process.env.ImageVersion ?? platform,
  };
  const candidate = {
    schemaVersion: 1,
    sourceRevision: source,
    parentManifestDigest: digest("[]"),
    environmentDigest: digest(JSON.stringify(env)),
    captures,
  };
  if (comparing) {
    assert.deepEqual(index, await read("walkthroughs/index.json"));
    assert.deepEqual(candidate, await read("candidate.json"));
  } else {
    await write("candidate.json", candidate);
    await write("environment.json", env);
    await write("walkthroughs/index.json", index);
  }
  console.log(
    mode,
    "complete",
    index.length,
    "walkthroughs",
    captures.length,
    "screens",
    candidateDigest(candidate),
  );
} finally {
  await server.close();
}
