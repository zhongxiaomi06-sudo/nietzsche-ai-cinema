export const ACTS = 12;
export const CHOICE_LIMIT = 600;
export const QUESTION_LIMIT = 400;
export type Choices = Record<number, string>;

export function isChapter(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < ACTS;
}

export function validChoices(value: unknown): value is Choices {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.entries(value).every(([key, text]) => String(Number(key)) === key && isChapter(Number(key))
      && typeof text === "string" && text.length <= CHOICE_LIMIT && text.trim().length > 0);
}

export const validScore = (score: unknown): score is number =>
  typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 5;

export type Fb = { role: string; score: number; text: string; chapter: number; _t?: number };

export function displayFeedback(value: unknown): Fb[] {
  if (!Array.isArray(value)) return [];
  return value.filter(r => r && typeof r.text === "string").map(r => ({
    text: r.text.slice(0, 500),
    role: typeof r.role === "string" ? r.role.slice(0, 60) : "读者",
    score: validScore(Number(r.score)) ? Number(r.score) : 0,
    chapter: isChapter(Number(r.chapter)) ? Number(r.chapter) : 0,
    _t: Number.isFinite(Number(r._t)) ? Number(r._t) : 0,
  })).sort((a, b) => b._t - a._t).slice(0, 12);
}
