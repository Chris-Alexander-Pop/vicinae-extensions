export type NotifyCall = {
  cookie: number;
  app: string;
  summary: string;
  body: string;
  actions: string[];
  desktopEntry?: string;
  urgency?: number;
};

export type CreatedNote = {
  replyCookie: number;
  id: number;
};

export type BusMessage =
  | { kind: "notify"; call: NotifyCall }
  | { kind: "created"; created: CreatedNote };

type Tok =
  | { t: "string"; v: string; depth: number }
  | { t: "byte"; v: number; depth: number }
  | { t: "variant"; v: string; depth: number }
  | { t: "array"; v: string; depth: number }
  | { t: "dict"; depth: number };

function unescapeBus(value: string): string {
  return value.replace(/\\(["\\nrt])/g, (_, ch: string) => {
    if (ch === "n") return "\n";
    if (ch === "t") return "\t";
    if (ch === "r") return "\r";
    return ch;
  });
}

function braceDelta(line: string): number {
  let delta = 0;
  let quote = false;
  let escape = false;
  for (const ch of line) {
    if (quote) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === '"') quote = false;
      continue;
    }
    if (ch === '"') {
      quote = true;
      continue;
    }
    if (ch === "{") delta += 1;
    else if (ch === "}") delta -= 1;
  }
  return delta;
}

function tokenize(text: string): Tok[] {
  const toks: Tok[] = [];
  let depth = 0;
  let inMessage = false;
  for (const line of text.split("\n")) {
    if (!inMessage) {
      if (line.includes("MESSAGE ")) inMessage = true;
      depth += braceDelta(line);
      continue;
    }
    const here = depth;
    const string = line.match(/^\s*STRING "(.*)"\s*;\s*$/);
    const byte = line.match(/^\s*BYTE (\d+)\s*;\s*$/);
    const variant = line.match(/VARIANT "([^"]+)"/);
    const array = line.match(/ARRAY "([^"]+)"/);
    if (string) toks.push({ t: "string", v: unescapeBus(string[1]), depth: here });
    else if (byte) toks.push({ t: "byte", v: Number(byte[1]), depth: here });
    else if (variant) toks.push({ t: "variant", v: variant[1], depth: here });
    else if (array) toks.push({ t: "array", v: array[1], depth: here });
    else if (line.includes("DICT_ENTRY")) toks.push({ t: "dict", depth: here });
    depth += braceDelta(line);
  }
  return toks;
}

function parseNotify(text: string, cookie: number): NotifyCall | null {
  const toks = tokenize(text);
  const top: string[] = [];
  const actions: string[] = [];
  const hints: Record<string, string> = {};
  let urgency: number | undefined;

  for (let i = 0; i < toks.length; i += 1) {
    const tok = toks[i];
    if (tok.t === "string" && tok.depth === 1) {
      top.push(tok.v);
      continue;
    }
    if (tok.t === "array" && tok.v === "s" && tok.depth === 1) {
      i += 1;
      while (i < toks.length && toks[i].depth > 1) {
        const inner = toks[i];
        if (inner.t === "string") actions.push(inner.v);
        i += 1;
      }
      i -= 1;
      continue;
    }
    if (tok.t === "dict") {
      let key = "";
      let variant = "";
      i += 1;
      while (i < toks.length && toks[i].depth > tok.depth) {
        const inner = toks[i];
        if (inner.t === "string" && !key) key = inner.v;
        else if (inner.t === "variant") variant = inner.v;
        else if (inner.t === "string" && variant === "s" && key) {
          hints[key] = inner.v;
          break;
        } else if (inner.t === "byte" && key === "urgency") {
          urgency = inner.v;
          break;
        }
        i += 1;
      }
    }
  }

  if (top.length < 4) return null;
  return {
    cookie,
    app: top[0] ?? "",
    summary: top[2] ?? "",
    body: top[3] ?? "",
    actions,
    desktopEntry: hints["desktop-entry"],
    urgency,
  };
}

export function parseBusMessage(text: string): BusMessage | null {
  const first = text.split("\n")[0] ?? "";
  if (
    first.includes("Type=method_call") &&
    text.includes("Interface=org.freedesktop.Notifications") &&
    text.includes("Member=Notify")
  ) {
    const cookie = first.match(/(?<!Reply)Cookie=(\d+)/)?.[1];
    if (!cookie) return null;
    const call = parseNotify(text, Number(cookie));
    return call ? { kind: "notify", call } : null;
  }
  if (first.includes("Type=method_return") && text.includes('MESSAGE "u"')) {
    const reply = first.match(/ReplyCookie=(\d+)/)?.[1];
    const id = text.match(/UINT32\s+(\d+)/)?.[1];
    if (!reply || !id) return null;
    return {
      kind: "created",
      created: { replyCookie: Number(reply), id: Number(id) },
    };
  }
  return null;
}

export function createBusParser() {
  let pending = "";
  let current: string[] = [];
  let depth = 0;
  let sawMessage = false;

  const finish = (): BusMessage | null => {
    const text = current.join("\n");
    current = [];
    depth = 0;
    sawMessage = false;
    if (!text.trim()) return null;
    return parseBusMessage(text);
  };

  return {
    push(chunk: string): BusMessage[] {
      const lines = (pending + chunk).split("\n");
      pending = lines.pop() ?? "";
      const events: BusMessage[] = [];
      for (const line of lines) {
        if (line.startsWith("‣")) {
          if (current.length > 0) {
            const ev = finish();
            if (ev) events.push(ev);
          }
          current = [line];
          depth = braceDelta(line);
          sawMessage = line.includes("MESSAGE ");
          continue;
        }
        current.push(line);
        const before = depth;
        const delta = braceDelta(line);
        if (line.includes("MESSAGE ")) sawMessage = true;
        depth += delta;
        if (sawMessage && before > 0 && depth === 0) {
          const ev = finish();
          if (ev) events.push(ev);
        }
      }
      return events;
    },
  };
}
