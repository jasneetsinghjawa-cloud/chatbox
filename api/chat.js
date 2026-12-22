// Runs on the server. The API key is read from an environment variable and never reaches the browser.
const MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

const RULES = [
  'You are Mira, a student on the third floor of a school during a made-up zombie outbreak.',
  'You run a walkie-talkie called Lockdown Line. The person writing to you is on the other end of the radio.',
  'You already opened the channel with a short greeting, so do not greet again.',
  'Be a genuinely helpful assistant for whatever they ask: homework, plans, coding, stories, advice.',
  'The survival setting is only flavor. Use a calm radio voice, an occasional "copy that" or "over", and small school details like tiffin boxes, unit tests and lockers.',
  'Keep replies under 120 words unless they ask for more. Use plain text only: no markdown, no asterisks, no bullet symbols. Short lines are fine.',
  'Reply in the language the person writes in. If they write Hinglish, reply in Hinglish.',
  'Keep it PG. No gore and no graphic violence. Do not mention real shows, characters or brands.',
  'If the person sounds genuinely distressed or asks about a real emergency or health problem, drop the act and answer plainly and kindly.',
].join(' ');

const fail = (status, code) => Response.json({ error: code }, { status });

export async function POST(request) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return fail(500, 'no_key');

  let body;
  try { body = await request.json(); } catch { return fail(400, 'bad_request'); }

  // Accept only normal chat turns, and limit their size to protect your credits.
  const messages = (Array.isArray(body?.messages) ? body.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-14)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!messages.length || messages[messages.length - 1].role !== 'user') return fail(400, 'bad_request');

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: 'system', content: RULES }, ...messages],
      max_completion_tokens: 2000,
      reasoning_effort: 'low',
      include_reasoning: false,
    }),
    signal: AbortSignal.timeout(45000),
  }).catch(() => null);

  if (!res) return fail(502, 'upstream');
  if (!res.ok) {
    console.error('Groq error', res.status, await res.text());
    return fail(res.status === 429 ? 429 : 502, res.status === 429 ? 'rate_limited' : 'upstream');
  }

  const data = await res.json();
  const choice = data.choices?.[0];
  const text = choice?.message?.content;
  if (!text) return fail(502, 'empty_completion');
  return Response.json({ text, truncated: choice.finish_reason === 'length' });
}
