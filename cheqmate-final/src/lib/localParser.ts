import { ReceiptItem } from "./types";

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "with",
  "for",
  "of",
  "to",
  "had",
  "ordered",
  "got",
  "ate",
  "drank",
  "shared",
  "share",
  "split",
  "splits",
  "splitted",
  "took",
  "take",
  "has",
  "have",
  "was",
  "were",
  "is",
  "are",
  "large",
  "small",
  "medium",
  "fresh",
]);

function tokenize(str: string): string[] {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function capitalize(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Local fallback parser for Demo/Manual mode (no API key required).
 * Understands sentences like:
 * - "Ahmed had the smash burger and mango juice"
 * - "Omar and Sara shared the pizza"
 * - "Everyone split the sparkling water"
 */
export function parseAssignmentsLocally(
  text: string,
  items: ReceiptItem[],
  knownPeople: string[]
): {
  assignments: Record<string, string[]>;
  matchedCount: number;
  discoveredPeople: string[];
} {
  const assignments: Record<string, string[]> = {};
  for (const item of items) {
    assignments[item.id] = [...item.assignedTo];
  }

  const discovered = new Set<string>(knownPeople.map((p) => p.trim()).filter(Boolean));
  let matchedCount = 0;

  // Split by sentence terminators or newlines
  const clauses = text
    .split(/[.!?\n;]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  // First pass: collect explicit person names from subjects
  const parsedClauses: { isEveryone: boolean; people: string[]; rest: string }[] = [];

  for (const clause of clauses) {
    const verbMatch = clause.match(
      /^(.+?)\s+(?:had|ordered|got|ate|drank|shared|share|split|splits|took|wants|takes|paid\s+for)\s+(.+)$/i
    );
    if (!verbMatch) continue;

    const subjectRaw = verbMatch[1].trim();
    const restRaw = verbMatch[2].trim();

    if (/^(everyone|everybody|all|all of us|we all)$/i.test(subjectRaw)) {
      parsedClauses.push({ isEveryone: true, people: [], rest: restRaw });
      continue;
    }

    const people = subjectRaw
      .split(/\s*(?:,|&|\band\b|\bwith\b|\+)\s*/i)
      .map((p) => p.replace(/^(my friend|only|just)\s+/i, "").trim())
      .filter((p) => p.length > 0 && p.length <= 24)
      .map((p) => (p.toLowerCase() === "i" || p.toLowerCase() === "me" ? "Me" : capitalize(p)));

    for (const p of people) discovered.add(p);
    parsedClauses.push({ isEveryone: false, people, rest: restRaw });
  }

  const allPeople = Array.from(discovered);

  // Second pass: match items in each clause
  for (const clause of parsedClauses) {
    const targetPeople = clause.isEveryone ? allPeople : clause.people;
    if (targetPeople.length === 0) continue;

    const clauseTokens = tokenize(clause.rest);
    if (clauseTokens.length === 0) continue;

    for (const item of items) {
      const itemTokens = tokenize(item.name);
      if (itemTokens.length === 0) continue;

      const lowerRest = clause.rest.toLowerCase();
      const lowerItem = item.name.toLowerCase();

      const directSubstring = lowerRest.includes(lowerItem);
      const tokenMatches = itemTokens.filter((t) =>
        clauseTokens.some((ct) => ct === t || (t.length >= 4 && ct.includes(t)) || (ct.length >= 4 && t.includes(ct)))
      );

      // Match if full name appears or at least 1 strong distinctive token matches
      if (directSubstring || tokenMatches.length > 0) {
        const current = new Set(assignments[item.id] ?? []);
        for (const person of targetPeople) {
          current.add(person);
        }
        assignments[item.id] = Array.from(current);
        matchedCount++;
      }
    }
  }

  return {
    assignments,
    matchedCount,
    discoveredPeople: Array.from(discovered),
  };
}
