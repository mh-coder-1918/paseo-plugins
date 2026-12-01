import { type Document, isMap, isScalar, isSeq, parseDocument, Scalar, YAMLSeq } from "yaml";

/**
 * Form edits go through the YAML document, not a re-serialised object, so comments, key order and
 * the parts of the file the form does not show survive a save.
 */
export type PlaybookDoc = Document.Parsed;
export type Path = readonly (string | number)[];

export function parse(text: string): { doc: PlaybookDoc; error: string | null } {
  const doc = parseDocument(text, { keepSourceTokens: false });
  const error = doc.errors[0]?.message ?? null;
  return { doc, error };
}

export function print(doc: PlaybookDoc): string {
  return doc.toString({ lineWidth: 0 });
}

/** Sets a string at `path`; a blank removes the key. Multi-line text is written as a `|` block. */
export function setText(doc: PlaybookDoc, path: Path, value: string): void {
  if (value.trim() === "") {
    doc.deleteIn(path);
    return;
  }
  const multiline = value.includes("\n");
  const node = doc.getIn(path, true);
  if (isScalar(node)) {
    node.value = value;
    if (multiline) node.type = Scalar.BLOCK_LITERAL;
    else if (node.type === Scalar.BLOCK_LITERAL || node.type === Scalar.BLOCK_FOLDED) node.type = Scalar.PLAIN;
    return;
  }
  const scalar = new Scalar(value);
  if (multiline) scalar.type = Scalar.BLOCK_LITERAL;
  ensureParent(doc, path);
  doc.setIn(path, scalar);
}

/** Sets a list of strings at `path`, one per non-blank line; none removes the key. */
export function setLines(doc: PlaybookDoc, path: Path, lines: readonly string[], flow = false): void {
  const items = lines.map((line) => line.trim()).filter((line) => line !== "");
  if (items.length === 0) {
    doc.deleteIn(path);
    return;
  }
  const seq = doc.createNode(items) as YAMLSeq;
  seq.flow = flow;
  ensureParent(doc, path);
  doc.setIn(path, seq);
}

function ensureParent(doc: PlaybookDoc, path: Path): void {
  if (doc.contents === null || !isMap(doc.contents)) doc.contents = doc.createNode({}) as never;
  if (path.length > 1 && doc.getIn(path.slice(0, -1), true) === undefined) {
    doc.setIn(path.slice(0, -1), doc.createNode({}));
  }
}

function seqAt(doc: PlaybookDoc, key: string): YAMLSeq {
  const node = doc.get(key, true);
  if (isSeq(node)) return node;
  const seq = new YAMLSeq();
  ensureParent(doc, [key]);
  doc.set(key, seq);
  return seq;
}

export function appendItem(doc: PlaybookDoc, key: string, value: Record<string, unknown>): void {
  seqAt(doc, key).items.push(doc.createNode(value));
}

export function removeItem(doc: PlaybookDoc, key: string, index: number): void {
  const seq = seqAt(doc, key);
  seq.items.splice(index, 1);
  if (seq.items.length === 0 && key !== "steps") doc.delete(key);
}

export function moveItem(doc: PlaybookDoc, key: string, index: number, delta: -1 | 1): void {
  const items = seqAt(doc, key).items;
  const target = index + delta;
  if (target < 0 || target >= items.length) return;
  [items[index], items[target]] = [items[target], items[index]];
}

/** Renames a step and every `needs` entry that points at it. */
export function renameStep(doc: PlaybookDoc, index: number, from: string, to: string): void {
  setText(doc, ["steps", index, "id"], to);
  if (!from || !to) return;
  const steps = doc.get("steps", true);
  if (!isSeq(steps)) return;
  steps.items.forEach((_, i) => {
    const needs = doc.getIn(["steps", i, "needs"], true);
    if (!isSeq(needs)) return;
    for (const item of needs.items) {
      if (isScalar(item) && item.value === from) item.value = to;
    }
  });
}

export const NEW_PLAYBOOK = `playbook: 1
title: New playbook
summary: What this playbook gets done, in one line.
when: When to reach for it.
inputs:
  - name: target
    description: What the run needs from you.
steps:
  - id: first-step
    title: First step
    kind: agent
    detail: What to do.
    done_when: How you know it is done.
guardrails:
  - Anything that must never happen during a run.
`;
