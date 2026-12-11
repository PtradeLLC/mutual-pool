// OpenAI image generation (POST /v1/images/generations), shared by Gear Studio
// illustrations (src/server/gearIllustration.ts) and hero campaign images
// (src/server/heroAi.ts). GPT image models always return base64.
//
// Errors are thrown as OpenAIImageError with the HTTP status and OpenAI's
// error code, so callers can tell billing, rate-limit and content refusals apart.

export const OPENAI_IMAGE_MODEL = () => process.env.OPENAI_IMAGE_MODEL || process.env.GEAR_IMAGE_MODEL || 'gpt-image-2.5-sunburst';
const TIMEOUT_MS = 150_000;

export class OpenAIImageError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
  /** The prompt or picture was refused by OpenAI's content filter. */
  get refused(): boolean { return this.code === 'moderation_blocked' || /safety|policy/i.test(this.message); }
}

export interface OpenAIImageRequest {
  prompt: string;
  /** "1024x1024", "1536x1024", or a custom WIDTHxHEIGHT (multiples of 16). */
  size: string;
  n?: number;
  quality?: 'low' | 'medium' | 'high' | 'auto';
  background?: 'transparent' | 'opaque' | 'auto';
  outputFormat?: 'png' | 'webp' | 'jpeg';
  model?: string;
}

export async function generateOpenAIImages(req: OpenAIImageRequest): Promise<{ images: Buffer[]; model: string; mimeType: string }> {
  if (!process.env.OPENAI_API_KEY) throw new OpenAIImageError('OPENAI_API_KEY is not set.', 0, 'not_configured');
  const model = req.model || OPENAI_IMAGE_MODEL();
  const format = req.outputFormat || 'png';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model,
        prompt: req.prompt,
        size: req.size,
        n: req.n || 1,
        quality: req.quality || 'high',
        background: req.background || 'auto',
        output_format: format,
      }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      const message = String(j?.error?.message || `OpenAI images ${r.status}`).slice(0, 300);
      throw new OpenAIImageError(`OpenAI ${r.status}: ${message}`, r.status, String(j?.error?.code || ''));
    }
    const images = (j?.data || []).map((d: any) => (d?.b64_json ? Buffer.from(d.b64_json, 'base64') : null)).filter(Boolean) as Buffer[];
    if (!images.length) throw new OpenAIImageError('OpenAI returned no image.', 502, 'empty');
    return { images, model, mimeType: `image/${format}` };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw new OpenAIImageError('OpenAI took too long to make the image.', 504, 'timeout');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
