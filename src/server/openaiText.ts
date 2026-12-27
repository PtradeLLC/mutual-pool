// OpenAI chat calls that answer in JSON: Lainie's answers and courier gear
// photo checks. (Gear Studio, hero campaigns and savings tips have their own.)

/** Fast, low-cost model that reads text and pictures. */
export const OPENAI_FAST_MODEL = () => process.env.OPENAI_FAST_MODEL || 'gpt-6-luna';

export class OpenAITextError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };
export interface ChatMessage { role: 'system' | 'user'; content: string | Part[] }

/** One JSON-mode reply, as text. Throws with the HTTP status when refused. */
export async function openaiJsonReply(messages: ChatMessage[], opts: { model?: string; effort?: 'none' | 'low' | 'medium'; maxTokens?: number; timeoutMs?: number } = {}): Promise<string> {
  if (!process.env.OPENAI_API_KEY) throw new OpenAITextError('OPENAI_API_KEY is not set.');
  const timeoutMs = opts.timeoutMs || 20_000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: opts.model || OPENAI_FAST_MODEL(),
        messages,
        response_format: { type: 'json_object' },
        reasoning_effort: opts.effort || 'none',
        max_completion_tokens: opts.maxTokens || 1500,
      }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new OpenAITextError(`OpenAI ${r.status}: ${String(j?.error?.message || 'request failed').slice(0, 300)}`, r.status);
    const choice = j?.choices?.[0];
    if (choice?.message?.refusal) throw new OpenAITextError(`OpenAI declined: ${String(choice.message.refusal).slice(0, 200)}`);
    if (!choice?.message?.content) throw new OpenAITextError(`OpenAI returned no answer (${choice?.finish_reason || 'empty'}).`);
    return String(choice.message.content);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw new OpenAITextError(`OpenAI took longer than ${Math.round(timeoutMs / 1000)} seconds.`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The JSON object in a model's reply that passes `accept`. Tolerates reasoning
 * text, code fences, and more than one object or prose around it.
 */
export function pickJson(reply: string, accept: (value: any) => boolean): any {
  const text = String(reply || '').replace(/<think>[\s\S]*?<\/think>/gi, '');
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (c === '\\') i++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try {
          const value = JSON.parse(text.slice(start, i + 1));
          if (accept(value)) return value;
        } catch { /* not JSON: try the next one */ }
        break;
      }
    }
  }
  throw new Error('The model did not return the expected JSON.');
}

export interface GearVerdict {
  matched: boolean;
  status: 'VERIFIED' | 'REJECTED';
  confidenceScore: number;
  detectedBrand: string;
  gearItemsDetected: string[];
  visualFindings: string;
  decisionReason: string;
}

/**
 * A gear photo verdict from a model's reply. Gear counts as verified only when
 * the model says both matched and VERIFIED; anything unreadable throws, so the
 * caller never treats it as a pass.
 */
export function parseGearVerdict(reply: string): GearVerdict {
  const v = pickJson(reply, x => typeof x?.matched === 'boolean' && (x.status === 'VERIFIED' || x.status === 'REJECTED'));
  const matched = v.matched === true && v.status === 'VERIFIED';
  const str = (x: unknown) => (typeof x === 'string' ? x.slice(0, 600) : '');
  const score = Number(v.confidenceScore);
  return {
    matched,
    status: matched ? 'VERIFIED' : 'REJECTED',
    confidenceScore: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0,
    detectedBrand: str(v.detectedBrand) || 'Unknown',
    gearItemsDetected: Array.isArray(v.gearItemsDetected) ? v.gearItemsDetected.filter((x: unknown) => typeof x === 'string').slice(0, 12) : [],
    visualFindings: str(v.visualFindings),
    decisionReason: str(v.decisionReason),
  };
}
