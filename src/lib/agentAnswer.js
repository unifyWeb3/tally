// Read the triage call(s) out of an agent's free-text answer: the first JSON array or object that holds an issueKey.
export function extractCalls(text) {
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '[' && s[i] !== '{') continue;
    const end = closing(s, i);
    if (end < 0) continue;
    let v;
    try { v = JSON.parse(s.slice(i, end + 1)); } catch { continue; }
    const list = (Array.isArray(v) ? v : v.calls || [v]).filter((c) => c && typeof c === 'object' && c.issueKey);
    if (list.length) return list;
  }
  return [];
}

function closing(s, start) {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '\\') i += 1; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === '[' || c === '{') depth += 1;
    else if (c === ']' || c === '}') { depth -= 1; if (!depth) return i; }
  }
  return -1;
}
