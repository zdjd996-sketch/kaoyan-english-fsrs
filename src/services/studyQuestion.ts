export type QuestionWord = { id: string; word: string; meaning: string };
export type QuestionDirection = "en2cn" | "cn2en";
export type StudyOption = { id: string; label: string; counterpart: string };

function shuffle<T>(values: T[], random = Math.random) {
  const copy = values.slice();
  for (let index = copy.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [copy[index], copy[target]] = [copy[target], copy[index]];
  }
  return copy;
}

export function buildStudyOptions(current: QuestionWord, pool: QuestionWord[], direction: QuestionDirection, random = Math.random): StudyOption[] {
  const unique = new Map<string, QuestionWord>();
  for (const word of pool) {
    const key = direction === "cn2en" ? word.word.trim().toLowerCase() : word.meaning.trim().toLowerCase();
    if (key && !unique.has(key)) unique.set(key, word);
  }
  const distractors = shuffle([...unique.values()].filter(word => word.id !== current.id), random).slice(0, 3);
  return shuffle([current, ...distractors], random).map(word => ({
    id: word.id,
    label: direction === "cn2en" ? word.word : word.meaning,
    counterpart: direction === "cn2en" ? word.meaning : word.word,
  }));
}

export function directionFor(wordId: string, position: number): QuestionDirection {
  const score = [...wordId].reduce((sum, character) => sum + character.charCodeAt(0), position);
  return score % 2 ? "cn2en" : "en2cn";
}
