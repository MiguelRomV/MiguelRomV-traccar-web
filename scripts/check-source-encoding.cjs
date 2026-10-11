const fs = require("node:fs");
const path = require("node:path");
const { TextDecoder } = require("node:util");

const utf8 = new TextDecoder("utf-8", { fatal: true });
const western = new TextDecoder("windows-1252");
const bytes = new Map();
for (let i = 0; i < 256; i += 1) {
  bytes.set(western.decode(Uint8Array.of(i)), i);
}
const extensions = new Set([
  ".js",
  ".jsx",
  ".json",
  ".css",
  ".html",
  ".svg",
  ".ts",
  ".tsx",
]);

function inspect(buffer) {
  const problems = [];
  if (buffer.subarray(0, 3).equals(Buffer.from([239, 187, 191]))) {
    problems.push("BOM UTF-8");
  }
  let text;
  try {
    text = utf8.decode(buffer);
  } catch {
    return [...problems, "UTF-8 inválido"];
  }
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (/[\u0080-\u009f\ufffd]/u.test(line)) {
      problems.push(`línea ${index + 1}: carácter perdido o control C1`);
    }
    // Decode only complete, valid UTF-8 sequences misread as Western text.
    // A standalone Portuguese Ã, French â or ï is legitimate Unicode.
    for (let i = 0; i < line.length; i += 1) {
      const first = bytes.get(line[i]);
      const length =
        first >= 194 && first <= 223
          ? 2
          : first >= 224 && first <= 239
            ? 3
            : first >= 240 && first <= 244
              ? 4
              : 0;
      if (!length || i + length > line.length) continue;
      const segment = [...line.slice(i, i + length)].map((c) => bytes.get(c));
      if (segment.some((b) => b === undefined)) continue;
      try {
        if ([...utf8.decode(Uint8Array.from(segment))].length === 1) {
          problems.push(`línea ${index + 1}: secuencia de mojibake`);
          break;
        }
      } catch {
        // An invalid sequence is ordinary text, not a reversible mojibake.
      }
    }
    if (/veh\u00c3culo|cr\u00c3tica|\u00c3\u0161selo/u.test(line)) {
      problems.push(`línea ${index + 1}: palabra española corrupta`);
    }
  }
  return problems;
}

function scan(root) {
  const failures = [];
  let count = 0;
  function visit(directory) {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const filename = path.join(directory, item.name);
      if (item.isDirectory()) visit(filename);
      else if (extensions.has(path.extname(filename))) {
        count += 1;
        const problems = inspect(fs.readFileSync(filename));
        if (problems.length) failures.push({ file: filename, problems });
      }
    }
  }
  visit(root);
  return { count, failures };
}

if (require.main === module) {
  const result = scan(path.resolve(__dirname, "../src"));
  for (const failure of result.failures) {
    console.error(
      path.relative(process.cwd(), failure.file),
      failure.problems.join("; "),
    );
  }
  console.log(
    `UTF-8: ${result.count} archivos, ${result.failures.length} errores`,
  );
  process.exitCode = result.failures.length ? 1 : 0;
}
module.exports = { inspect, scan };
