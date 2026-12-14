export function completionAt(text: string, caret: number) {
  const before = text.slice(0, caret);
  const afterPair = before.match(/\[\]([^\[\]\n]+)$/);
  if (afterPair) {
    return { kind: "event", query: afterPair[1].trim(), start: caret - afterPair[0].length, end: caret } as const;
  }
  const event = before.match(/\[{1,2}([^\[\]\n]*)(\]{0,2})$/);
  if (event) {
    const start = caret - event[0].length;
    const closing = text[start + 1] === "[" ? "]]" : "]";
    const missing = closing.slice(event[2].length);
    return { kind: "event", query: event[1].trim(), start,
      end: caret + (text.startsWith(missing, caret) ? missing.length : 0) } as const;
  }
  const mention = before.match(/(?:^|\s)@([^@\s\[\]]*)$/);
  return mention ? { kind: "person", query: mention[1], start: before.lastIndexOf("@"), end: caret } as const : null;
}

export function replaceCompletion(text: string, range: { start: number; end: number }, label: string) {
  const prefix = text.slice(0, range.start) + label;
  const rest = text.slice(range.end);
  const space = /^[\s.,!?;:]/.test(rest) ? "" : " ";
  return { text: prefix + space + rest, caret: prefix.length + space.length };
}

export function encodeReferences(text: string, references: Map<string, string>) {
  return text.replace(/\[([^\[\]\n]+)\]/g, (token, label) => {
    const id = references.get(token);
    return id ? `[[${label}|${id}]]` : token;
  });
}

export function readableReferences(text = "", references?: Map<string, string>) {
  return text.replace(/\[\[([^\[\]\n]+)\|([\w-]+)\]\]/g, (_, label, id) => {
    const token = `[${label}]`;
    references?.set(token, id);
    return token;
  });
}
