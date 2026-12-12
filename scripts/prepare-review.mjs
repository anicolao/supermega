import { writeViewer } from "@anicolao/e2e/viewer";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const directory = process.argv[2] || "public/review";
await writeViewer(directory, {
  title: "Super Mega Lucky Box · Walkthroughs",
  emptyMessage:
    "No approved walkthroughs are published here yet. Large-tablet candidates are available in the Tablet walkthroughs workflow artifacts on GitHub.",
});
await mkdir(join(directory, "walkthroughs"), { recursive: true });
await writeFile(join(directory, "walkthroughs/index.json"), "[]\n");
