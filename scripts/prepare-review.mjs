import { writeViewer } from "@anicolao/e2e/viewer";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const directory = process.argv[2] || "public/review";
await writeViewer(directory, {
  title: "Super Mega Lucky Box · Walkthroughs",
  emptyMessage:
    "This local build has no walkthroughs. Open the Review link on the pull request to see the hosted captures.",
});
await mkdir(join(directory, "walkthroughs"), { recursive: true });
await writeFile(join(directory, "walkthroughs/index.json"), "[]\n");
