// A fast drop-in for csv-reader 1.0.0, make.fun's own CSV reader: run(input) returns
// exactly csv-reader's answer {columns, rows, errors} for the input {text, header}.
//
// Policy (csv-reader's own, restated from the competition rules): the text is read once,
// left to right, with commas and double quotes. A U+FEFF at its very start is dropped.
// A record ends at LF or CRLF, and a line left with no characters is no record. Outside
// quotes a CR not followed by LF is dropped (error stray_cr). A field that opens with a
// quote runs to the next quote that is not doubled, "" inside it one quote and each CRLF
// or lone CR inside it read as LF; what follows its closing quote, up to the next comma
// or line break, is appended as it stands (quote_junk, when the field ends); a quote that
// never closes is a literal character, and the text after it is read again as unquoted
// (unterminated_quote). A quote inside an unquoted field is a literal character. Fields
// stay strings, never trimmed or converted. columns is the first record when header is
// true, else null; rows holds the records after it (every record when header is false),
// each padded with empty strings (short_row, with fields: its field count) or cut
// (long_row, with extra: the cut fields) to the first record's width. Each error is
// {code, line, row}, in the order met, a record's short_row or long_row when it ends:
// line the 1-based line its record starts on, counting every LF, CRLF and lone CR inside
// quotes, and row its record's index in rows, null for the header.
//
// Speed: the reference builds every field one character at a time. This reader instead
// takes a whole clean record line at a time (String split, which V8 does natively) when
// the line holds no quote and no stray CR, and otherwise reads each field as one slice
// between delimiters found with indexOf, so a quoted field is usually a single slice
// too. No allocation per character, no per-character loop on the hot path.

/** How a field ended: at a comma (the record goes on), at a line break or at the end of the text (the record ends). */
const COMMA = 'comma';
const LINE_BREAK = 'line break';
const END = 'end';

/** csv-reader 1.0.0's answer for one case's input, {text, header}. */
export function run(input) {
  const text = String(input.text);
  const header = input.header === true;
  const errors = [];
  const rows = [];
  let columns = null;
  let width = -1;

  const len = text.length;
  let pos = 0; // the next character to read
  let line = 1; // the line that character is on
  if (text.charCodeAt(0) === 0xfeff) pos = 1;

  // The record being read: the line it starts on and the index in rows it takes (null: the header).
  let recordLine = 1;
  let recordRow = null;

  function error(code) {
    errors.push({ code, line: recordLine, row: recordRow });
  }

  // One native scan for the next delimiter, instead of three indexOf calls.
  const DELIM = /[,\n\r]/g;

  // Reads unquoted characters onto `value` up to the next comma or line break: a CR not
  // followed by LF is dropped (stray_cr). Returns the field and how it ended; `added`
  // counts the characters kept.
  function readUnquoted(value) {
    let added = 0;
    for (;;) {
      DELIM.lastIndex = pos;
      const m = DELIM.exec(text);
      if (m === null) {
        if (pos < len) {
          value += text.slice(pos);
          added += len - pos;
        }
        pos = len;
        return { value, ended: END, added };
      }
      const end = m.index;
      const code = text.charCodeAt(end);
      if (end > pos) {
        value += text.slice(pos, end);
        added += end - pos;
      }
      pos = end;
      if (code === 44) {
        pos += 1;
        return { value, ended: COMMA, added };
      }
      if (code === 10) {
        pos += 1;
        line += 1;
        return { value, ended: LINE_BREAK, added };
      }
      if (text.charCodeAt(pos + 1) === 10) {
        pos += 2;
        line += 1;
        return { value, ended: LINE_BREAK, added };
      }
      error('stray_cr');
      pos += 1;
    }
  }

  // Reads a quoted field whose opening quote is at pos.
  function readQuoted() {
    const open = pos;
    const openLine = line;
    let search = pos + 1;
    let contentStart = search;
    let parts = null; // chunks joined only when a doubled quote appears
    for (;;) {
      const q = text.indexOf('"', search);
      if (q === -1) {
        // The quote never closes: it is a literal character, and the text after it is
        // read again as an unquoted field (unterminated_quote).
        pos = open + 1;
        line = openLine;
        error('unterminated_quote');
        return readUnquoted('"');
      }
      if (text.charCodeAt(q + 1) === 34) {
        // A doubled quote: one literal quote inside the field.
        if (parts === null) parts = [];
        parts.push(text.slice(contentStart, q), '"');
        search = q + 2;
        contentStart = q + 2;
        continue;
      }
      // The closing quote is at q.
      let value;
      if (parts === null) value = text.slice(contentStart, q);
      else {
        parts.push(text.slice(contentStart, q));
        value = parts.join('');
      }
      pos = q + 1;
      // Each LF, CRLF and lone CR inside the quotes is one line, and each CR or CRLF
      // inside them is read as LF.
      if (value.indexOf('\n') !== -1 || value.indexOf('\r') !== -1) {
        let extra = 0;
        let hasCR = false;
        for (let i = 0; i < value.length; i++) {
          const c = value.charCodeAt(i);
          if (c === 10) extra += 1;
          else if (c === 13) {
            extra += 1;
            hasCR = true;
            if (value.charCodeAt(i + 1) === 10) i += 1;
          }
        }
        line += extra;
        if (hasCR) value = value.replace(/\r\n?/g, '\n');
      }
      if (pos >= len) return { value, ended: END };
      const c = text.charCodeAt(pos);
      if (c === 44) {
        pos += 1;
        return { value, ended: COMMA };
      }
      if (c === 10) {
        pos += 1;
        line += 1;
        return { value, ended: LINE_BREAK };
      }
      if (c === 13 && text.charCodeAt(pos + 1) === 10) {
        pos += 2;
        line += 1;
        return { value, ended: LINE_BREAK };
      }
      // What follows the closing quote is appended as it stands, up to the next comma
      // or line break.
      const junk = readUnquoted(value);
      if (junk.added > 0) error('quote_junk');
      return junk;
    }
  }

  // Finishes one record: the header, or a row padded/cut to the first record's width.
  function finishRecord(fields) {
    if (width < 0) width = fields.length;
    if (header && columns === null) {
      columns = fields;
      return;
    }
    if (fields.length < width) {
      errors.push({ code: 'short_row', line: recordLine, row: recordRow, fields: fields.length });
      while (fields.length < width) fields.push('');
    } else if (fields.length > width) {
      errors.push({ code: 'long_row', line: recordLine, row: recordRow, extra: fields.splice(width) });
    }
    rows.push(fields);
  }

  while (true) {
    // Lines with no characters are no records.
    while (pos < len) {
      if (text.charCodeAt(pos) === 10) {
        pos += 1;
        line += 1;
      } else if (text.charCodeAt(pos) === 13 && text.charCodeAt(pos + 1) === 10) {
        pos += 2;
        line += 1;
      } else {
        break;
      }
    }
    if (pos >= len) break;

    recordLine = line;
    recordRow = header && columns === null ? null : rows.length;

    // Fast path: a whole record on one clean line (no quote, no stray CR) is split
    // at once. A trailing CR is the CRLF line break itself, not a stray CR.
    const le = text.indexOf('\n', pos);
    const segEnd = le === -1 ? len : le;
    const qPos = text.indexOf('"', pos);
    if (qPos === -1 || qPos >= segEnd) {
      const rPos = text.indexOf('\r', pos);
      if (rPos === -1 || rPos >= segEnd) {
        const fields = text.slice(pos, segEnd).split(',');
        pos = le === -1 ? len : le + 1;
        line += 1;
        finishRecord(fields);
        continue;
      }
      if (le !== -1 && rPos === segEnd - 1) {
        const fields = text.slice(pos, segEnd - 1).split(',');
        pos = le + 1;
        line += 1;
        finishRecord(fields);
        continue;
      }
    }

    // Slow path: the record holds a quote or a stray CR (or a quoted newline spans
    // lines), so read it field by field.
    const fields = [];
    let field;
    let quoted;
    do {
      quoted = text.charCodeAt(pos) === 34;
      field = quoted ? readQuoted() : readUnquoted('');
      fields.push(field.value);
    } while (field.ended === COMMA);

    // A line that held only stray CRs is left with no characters: no record (its
    // stray_cr errors stay).
    if (fields.length === 1 && fields[0] === '' && !quoted) continue;

    finishRecord(fields);
  }
  return { columns: header ? (columns ?? []) : null, rows, errors };
}
