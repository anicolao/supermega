// Join only the four matching, independently checked artifacts from this build.
// Each retained preview has its own index. Identical PNGs share a Pages URL.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

const [build, artifacts, site] = process.argv.slice(2);
const read = async (path) => JSON.parse(await readFile(path, "utf8"));
const { sha, scope } = await read(join(build, "build.json"));
assert.match(scope, /^(main|pr[0-9]+)$/);
assert.match(sha, /^[a-f0-9]{40}$/);
const destination = scope === "main" ? site : join(site, scope);
if (scope !== "main") await mkdir(site, { recursive: true });
await rename(build, destination);
const viewer = join(destination, "review");
const images = join(site, "walkthrough-images");
await mkdir(images, { recursive: true });
const index = [];
const seen = new Set();
for (const engine of ["chromium", "webkit"]) {
  for (const width of [1194, 834]) {
    const dir = join(artifacts, `tablet-candidates-${engine}-${width}`);
    const stories = await read(join(dir, "walkthroughs/index.json"));
    const platform = `${engine}-${width}x${width === 1194 ? 834 : 1194}-linux-x64`;
    assert.deepEqual(stories.map((s) => s.id).sort(), ["friends", "full-game"]);
    for (const { id, title, manifest, platform: actual } of stories) {
      assert.equal(actual, platform);
      const folder = `walkthroughs/${platform}/${id}`;
      assert.equal(manifest, folder + "/steps.json");
      const story = await read(join(dir, manifest));
      assert.equal(story.metadata.source, sha);
      assert.equal(story.platform, platform);
      assert.equal(story.id, id);
      assert.ok(story.steps.length);
      await mkdir(join(viewer, folder), { recursive: true });
      for (const step of story.steps) {
        assert.ok(step.views.length);
        for (const view of step.views) {
          const prefix = view.image.slice(0, -4);
          assert.ok(prefix.startsWith(folder + "/"));
          assert.match(prefix.slice(folder.length + 1), /^[\w-]+$/);
          assert.equal(view.image, prefix + ".png");
          assert.equal(view.dom, prefix + ".txt");
          const bytes = await readFile(join(dir, view.image));
          const hash = createHash("sha256").update(bytes).digest("hex");
          assert.equal(view.info.blobDigest, "sha256:" + hash);
          const target = join(images, hash + ".png");
          if (!seen.has(hash)) await writeFile(target, bytes);
          seen.add(hash);
          view.image = relative(viewer, target);
          await copyFile(join(dir, view.dom), join(viewer, view.dom));
        }
      }
      delete story.readme;
      await writeFile(join(viewer, manifest), JSON.stringify(story));
      index.push({ id, title, manifest, platform });
    }
  }
}
await writeFile(join(viewer, "walkthroughs/index.json"), JSON.stringify(index));
console.log(
  `Assembled ${index.length} walkthroughs with ${seen.size} unique PNGs for ${sha}`,
);
