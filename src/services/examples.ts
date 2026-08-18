import { APP_BASE } from "./router";

export type ExamExample = { sentence: string; translation?: string };
type ExampleData = {
  sentences: string[];
  translations: Record<string, string>;
  examples: Record<string, string[]>;
};

let dataPromise: Promise<ExampleData> | undefined;

function normalize(value: string) {
  return value.toLowerCase().trim().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
}

function loadData() {
  if (!dataPromise) {
    const url = `${APP_BASE}/data/exam-sentences.json` || "/data/exam-sentences.json";
    dataPromise = fetch(url).then(response => {
      if (!response.ok) throw new Error("真题例句暂时不可用");
      return response.json() as Promise<ExampleData>;
    });
  }
  return dataPromise;
}

function hasWord(sentence: string, word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, "i").test(sentence);
}

export async function getExamExamples(word: string, limit = 2): Promise<ExamExample[]> {
  const data = await loadData();
  const key = normalize(word);
  const matches = data.examples[key] || data.sentences.filter(sentence => hasWord(sentence, key));
  const unique = new Map<string, string>();
  for (const sentence of matches) {
    const sentenceKey = normalize(sentence).replace(/\\"/g, '"');
    if (!unique.has(sentenceKey)) unique.set(sentenceKey, sentence.replace(/\\"/g, '"'));
  }
  return [...unique.values()].slice(0, limit).map(sentence => ({ sentence, translation: data.translations[normalize(sentence)] || data.translations[sentence] }));
}

export function highlightExample(sentence: string, word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const expression = new RegExp(`(${escaped})`, "ig");
  return sentence.split(expression).map((part, index) => ({ text: part, highlighted: index % 2 === 1 }));
}
