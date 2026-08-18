import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import vm from "node:vm";

const source = process.argv[2];
const target = process.argv[3];
if (!source || !target) throw new Error("Usage: node scripts/convert-sentences.mjs <sentences.js> <output.json>");

const code = await readFile(source, "utf8");
const data = vm.runInNewContext(`${code}\n;({ sentences: EXAM_SENTENCES, translations: SENTENCE_TRANSLATIONS, examples: WORD_EXAMPLES })`);
const normalizedTranslations = Object.fromEntries(Object.entries(data.translations).map(([sentence, translation]) => [sentence.toLowerCase().trim().replace(/[’‘]/g, "'").replace(/\s+/g, " "), translation]));
await mkdir(dirname(target), { recursive: true });
await writeFile(target, JSON.stringify({ sentences: data.sentences, translations: normalizedTranslations, examples: data.examples }));
console.log(`Wrote ${data.sentences.length} sentences and ${Object.keys(data.examples).length} word mappings.`);
