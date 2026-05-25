// @ts-check
/**
 * @file Groq LLM client — single public function.
 */

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

/**
 * @param {{ apiKey: string, model: string, prompt: string }} opts
 * @returns {Promise<string>}
 */
export async function requestCoachReview({ apiKey, model, prompt }) {
  if (!apiKey?.trim()) {
    throw new Error('Add your Groq API key in Coach Review settings.');
  }

  const resp = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: model || 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
    }),
  });

  if (!resp.ok) {
    let detail = `Groq returned ${resp.status}`;
    try {
      const body = await resp.json();
      if (body?.error?.message) detail = body.error.message;
    } catch {
      // keep status message
    }
    throw new Error(detail);
  }

  const data = await resp.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Groq returned an empty response.');
  }
  return text.trim();
}
