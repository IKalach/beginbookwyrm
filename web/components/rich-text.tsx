/* Light formatting in a reading. Project Gutenberg's plain-text files (and many pasted texts) mark italics as
   _word_, so the reader shows those as italics instead of the underscores. Nothing else is interpreted. */
import React from "react";

// _like this_, at word edges only, so snake_case or a lone underscore stays as it is; may run over a line break
const ITALIC = /(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]*?[^\s_])_(?![\p{L}\p{N}_])/gu;

/** Splits `text` into plain and italic runs; `inner` renders each run's own text (for example to mark study terms). */
export function richText(text: string, inner: (s: string, key: string) => React.ReactNode = (s) => s): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0, n = 0;
  for (const m of text.matchAll(ITALIC)) {
    if (m.index! > last) out.push(<React.Fragment key={`t${n}`}>{inner(text.slice(last, m.index), `t${n}`)}</React.Fragment>);
    out.push(<em key={`i${n}`}>{inner(m[1], `i${n}`)}</em>);
    last = m.index! + m[0].length; n++;
  }
  if (last < text.length) out.push(<React.Fragment key="end">{inner(text.slice(last), "end")}</React.Fragment>);
  return out;
}
