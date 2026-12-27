// Audio playback utilities for Lainie's voice (base64 PCM) and Web Speech API fallback

let audioCtx: AudioContext | null = null;
let currentSourceNode: AudioBufferSourceNode | null = null;
let analyserNode: AnalyserNode | null = null;

export function getAudioContext(): AudioContext {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    audioCtx = new AudioContextClass({ sampleRate: 24000 });
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

export function getAnalyser(): AnalyserNode {
  const ctx = getAudioContext();
  if (!analyserNode) {
    analyserNode = ctx.createAnalyser();
    analyserNode.fftSize = 64;
    analyserNode.smoothingTimeConstant = 0.8;
  }
  return analyserNode;
}

// Convert base64 PCM 16-bit LE (24kHz, 1 channel) into AudioBuffer
export function base64PcmToAudioBuffer(base64Data: string, sampleRate = 24000): AudioBuffer {
  const ctx = getAudioContext();
  const binaryString = window.atob(base64Data);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const int16Array = new Int16Array(bytes.buffer);
  const float32Array = new Float32Array(int16Array.length);
  for (let i = 0; i < int16Array.length; i++) {
    float32Array[i] = int16Array[i] / 32768.0;
  }

  const audioBuffer = ctx.createBuffer(1, float32Array.length, sampleRate);
  audioBuffer.copyToChannel(float32Array, 0, 0);
  return audioBuffer;
}

export function stopCurrentAudio() {
  if (currentSourceNode) {
    try {
      currentSourceNode.stop();
      currentSourceNode.disconnect();
    } catch {
      // ignore
    }
    currentSourceNode = null;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function playVoiceBuffer(
  audioBuffer: AudioBuffer,
  onEnded?: () => void
): () => void {
  stopCurrentAudio();
  const ctx = getAudioContext();
  const analyser = getAnalyser();

  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(analyser);
  analyser.connect(ctx.destination);

  currentSourceNode = source;

  source.onended = () => {
    if (currentSourceNode === source) {
      currentSourceNode = null;
    }
    if (onEnded) onEnded();
  };

  source.start(0);

  return () => {
    try {
      source.stop();
      source.disconnect();
    } catch {}
  };
}

// Lainie is female. Devices don't label a voice's gender, so go by the names
// Apple, Microsoft and Google give their voices.
const FEMALE_VOICE = /\b(female|samantha|victoria|ava|allison|susan|zoe|karen|moira|tessa|fiona|kathy|zira|aria|jenny|michelle|hazel|sonia|libby|monica|paulina|marisol|angelica|sabina|helena|laura|dalia|elvira|amelie|audrey|aurelie|marie|hortense|julie|denise|eloise)\b/;
const MALE_VOICE = /\b(male|alex|daniel|fred|tom|aaron|arthur|gordon|rishi|oliver|ralph|albert|junior|reed|rocko|eddy|grandpa|david|mark|guy|ryan|christopher|eric|roger|steffan|jorge|juan|diego|carlos|pablo|raul|alvaro|thomas|nicolas|jacques|paul|claude|henri)\b/;

/** A female voice in the member's language, or the least likely to be male. */
export function pickFemaleVoice<V extends { name: string; lang: string }>(voices: V[], language: string): V | undefined {
  const plain = (v: V) => v.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const spoken = voices.filter(v => v.lang.toLowerCase().startsWith(language.toLowerCase()));
  const notMale = spoken.filter(v => !MALE_VOICE.test(plain(v)));
  // Google's voices are female unless named "Male".
  const female = notMale.filter(v => FEMALE_VOICE.test(plain(v)) || plain(v).startsWith('google'));
  return female.find(v => /natural|google|samantha/.test(plain(v))) || female[0] || notMale[0] || spoken[0];
}

export function speakWithBrowserSpeech(
  text: string,
  language = 'en',
  onEnded?: () => void
): () => void {
  stopCurrentAudio();
  if (!('speechSynthesis' in window)) {
    if (onEnded) onEnded();
    return () => {};
  }

  const cleanText = text.replace(/[*_#`~\[\]]/g, '').trim();
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = language;
  utterance.rate = 1.05;
  utterance.pitch = 1.0;

  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    const preferred = pickFemaleVoice(voices, language);
    if (preferred) {
      utterance.voice = preferred;
    }
  }

  utterance.onend = () => {
    if (onEnded) onEnded();
  };
  utterance.onerror = () => {
    if (onEnded) onEnded();
  };

  window.speechSynthesis.speak(utterance);

  return () => {
    window.speechSynthesis.cancel();
  };
}
