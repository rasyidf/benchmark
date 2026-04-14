import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const templatePath = path.join(__dirname, "template.html");

/**
 * Copy the Vue template to the output path.
 * The template loads latest.json at runtime via fetch — no data embedding needed.
 * The _data parameter is accepted for API compatibility but is not used.
 */
export async function generateReport(_data, outputPath) {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.copyFile(templatePath, outputPath);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const outputPath = process.argv[2] || path.join(rootDir, "results/report.html");

  generateReport(null, outputPath).then(() => {
    console.log(`Report written: ${path.relative(rootDir, outputPath)}`);
  }).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
