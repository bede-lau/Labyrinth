// Plain-words help for newcomers (D-063, design/help): a closed "What do these words mean?" expander with one line per term, and
// `Term`, a word with a short hover tooltip. Used by Advance plasma, Forecast replay and Spatial parallelism.
import type { ReactNode } from 'react';
import './help.css';

export interface GlossaryEntry {
  term: string;
  meaning: string;
}

export function Glossary({ entries, summary = 'What do these words mean?' }: { entries: readonly GlossaryEntry[]; summary?: string }) {
  return (
    <details className="gl-glossary" data-testid="glossary">
      <summary>{summary}</summary>
      <dl>
        {entries.map((e) => (
          <div key={e.term} className="gl-glossary__row">
            <dt>{e.term}</dt>
            <dd>{e.meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** A word with a short plain-language tooltip (dotted underline). The glossary carries the same words for keyboard users. */
export function Term({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <span className="gl-term" title={tip}>
      {children}
    </span>
  );
}
