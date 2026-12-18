/**
 * Multi-Provider AI Audio Integration Layer (Server-Side Only)
 * - ElevenLabs Text-to-Sound-Effects API (/v1/sound-generation)
 * - Stability AI Stable Audio v2beta REST API (/v2beta/audio/stable-audio/text-to-audio + polling)
 * - Lossless PCM-to-WAV encapsulation for 44.1kHz / 48kHz raw PCM responses
 */

export interface ProviderStatusPayload {
  geminiScene: {
    configured: boolean;
    model: string;
    label: string;
  };
  geminiTts: {
    configured: boolean;
    models: string[];
    nativeFormat: string;
    nativeSampleRate: number;
    label: string;
  };
  elevenlabsSfx: {
    configured: boolean;
    models: string[];
    maxDurationSec: number;
    preferredFormat: string;
    label: string;
  };
  stableAudio: {
    configured: boolean;
    models: string[];
    maxDurationSec: number;
    preferredFormat: string;
    label: string;
  };
  localDsp: {
    configured: true;
    internalPrecision: string;
    exportSampleRates: number[];
    exportBitDepths: number[];
    label: string;
  };
}

export function getProviderStatuses(): ProviderStatusPayload {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  const hasEleven = Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_API_KEY.trim());
  const hasStability = Boolean(process.env.STABILITY_API_KEY && process.env.STABILITY_API_KEY.trim());

  return {
    geminiScene: {
      configured: hasGemini,
      model: 'gemini-4-hydrogen',
      label: 'Gemini Scene Intelligence',
    },
    geminiTts: {
      configured: hasGemini,
      models: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
      nativeFormat: 'WAV (16-bit PCM)',
      nativeSampleRate: 24000,
      label: 'Gemini TTS Voice Acting',
    },
    elevenlabsSfx: {
      configured: hasEleven,
      models: ['eleven_text_to_sound_v3', 'eleven_text_to_sound_v2'],
      maxDurationSec: 30,
      preferredFormat: 'pcm_48000 / pcm_44100 / mp3_44100_192',
      label: 'ElevenLabs Sound Effects',
    },
    stableAudio: {
      configured: hasStability,
      models: ['stable-audio-3', 'stable-audio-2'],
      maxDurationSec: 180,
      preferredFormat: 'wav / mp3',
      label: 'Stability AI Stable Audio',
    },
    localDsp: {
      configured: true,
      internalPrecision: '32-bit float Web Audio',
      exportSampleRates: [44100, 48000],
      exportBitDepths: [16, 24],
      label: 'Local Web Audio DSP & Mastering',
    },
  };
}

/**
 * Wraps raw little-endian 16-bit signed PCM bytes into a clean RIFF WAV container.
 */
export function wrapRawPcm16ToWav(pcmBuffer: Buffer, sampleRate: number, channels = 1): Buffer {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // BitsPerSample
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

export interface GeneratedSoundResult {
  audioBase64: string;
  mimeType: string;
  sourceFormat: string;
  sampleRate: number;
  provider: 'elevenlabs_sfx' | 'stable_audio';
  modelUsed: string;
  promptUsed: string;
}

/**
 * Official ElevenLabs Text-to-Sound-Effects API (POST /v1/sound-generation).
 * Requests lossless 48kHz PCM first, gracefully stepping to 44.1kHz PCM or 192kbps MP3 only if tier rejects PCM.
 */
export async function generateElevenLabsSfx(params: {
  prompt: string;
  durationSeconds?: number | null;
  promptInfluence?: number;
  loop?: boolean;
  modelId?: 'eleven_text_to_sound_v3' | 'eleven_text_to_sound_v2';
  preferredQuality?: '48000' | '44100' | 'mp3_192';
}): Promise<GeneratedSoundResult> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('ELEVENLABS_API_KEY is not configured in server environment secrets.');
    (err as any).status = 503;
    (err as any).code = 'missing_provider_key';
    throw err;
  }

  const candidateFormats =
    params.preferredQuality === 'mp3_192'
      ? ['mp3_44100_192']
      : params.preferredQuality === '44100'
      ? ['pcm_44100', 'mp3_44100_192', 'mp3_44100_128']
      : ['pcm_48000', 'pcm_44100', 'mp3_44100_192', 'mp3_44100_128'];

  const modelId =
    params.modelId === 'eleven_text_to_sound_v2'
      ? 'eleven_text_to_sound_v2'
      : 'eleven_text_to_sound_v3';

  const bodyPayload: Record<string, any> = {
    text: params.prompt.trim().slice(0, 1000),
    model_id: modelId,
    prompt_influence:
      typeof params.promptInfluence === 'number'
        ? Math.max(0, Math.min(1, params.promptInfluence))
        : 0.45,
    loop: Boolean(params.loop),
  };

  if (typeof params.durationSeconds === 'number' && params.durationSeconds >= 0.5) {
    bodyPayload.duration_seconds = Math.max(0.5, Math.min(30, Number(params.durationSeconds.toFixed(2))));
  }

  let lastErrorMsg = 'ElevenLabs sound generation failed.';
  let lastStatus = 500;

  for (const outputFormat of candidateFormats) {
    const url = `https://api.elevenlabs.io/v1/sound-generation?output_format=${encodeURIComponent(outputFormat)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    });

    if (response.ok) {
      const arrayBuf = await response.arrayBuffer();
      const rawBuf = Buffer.from(arrayBuf);
      if (rawBuf.length < 128) {
        throw new Error('ElevenLabs returned an empty audio buffer.');
      }

      if (outputFormat.startsWith('pcm_')) {
        const rate = outputFormat === 'pcm_48000' ? 48000 : 44100;
        // ElevenLabs PCM output is mono 16-bit little-endian; if already RIFF header, keep as-is
        const isAlreadyWav = rawBuf.toString('ascii', 0, 4) === 'RIFF';
        const wavBuf = isAlreadyWav ? rawBuf : wrapRawPcm16ToWav(rawBuf, rate, 1);
        return {
          audioBase64: wavBuf.toString('base64'),
          mimeType: 'audio/wav',
          sourceFormat: `WAV (${rate / 1000} kHz 16-bit PCM)`,
          sampleRate: rate,
          provider: 'elevenlabs_sfx',
          modelUsed: modelId,
          promptUsed: bodyPayload.text,
        };
      }

      const bitrate = outputFormat.split('_')[2] || '128';
      return {
        audioBase64: rawBuf.toString('base64'),
        mimeType: 'audio/mpeg',
        sourceFormat: `MP3 (${bitrate} kbps · 44.1 kHz)`,
        sampleRate: 44100,
        provider: 'elevenlabs_sfx',
        modelUsed: modelId,
        promptUsed: bodyPayload.text,
      };
    }

    const errText = await response.text().catch(() => '');
    lastStatus = response.status;
    lastErrorMsg = `ElevenLabs API error (${response.status}): ${errText || response.statusText}`;

    // Only retry next format if ElevenLabs explicitly rejected the requested output_format tier
    const formatRejected =
      response.status === 403 ||
      response.status === 400 ||
      errText.toLowerCase().includes('output_format');
    if (!formatRejected) {
      break;
    }
  }

  const err = new Error(lastErrorMsg);
  (err as any).status = lastStatus;
  throw err;
}

/**
 * Official Stability AI v2beta Stable Audio Text-to-Audio REST API
 * Submits multipart/form-data to POST /v2beta/audio/stable-audio/text-to-audio
 * and handles both immediate 200 audio bytes and async 202 polling (/v2beta/audio/results/:id).
 */
export async function generateStableAudio(params: {
  prompt: string;
  durationSeconds?: number;
  model?: 'stable-audio-3' | 'stable-audio-2';
  outputFormat?: 'wav' | 'mp3';
  steps?: number;
  cfgScale?: number;
  seed?: number;
}): Promise<GeneratedSoundResult> {
  const apiKey = process.env.STABILITY_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('STABILITY_API_KEY is not configured in server environment secrets.');
    (err as any).status = 503;
    (err as any).code = 'missing_provider_key';
    throw err;
  }

  const model = params.model === 'stable-audio-2' ? 'stable-audio-2' : 'stable-audio-3';
  const outputFormat = params.outputFormat === 'mp3' ? 'mp3' : 'wav';
  const duration = Math.max(1, Math.min(180, Math.round(params.durationSeconds || 20)));

  const form = new FormData();
  form.append('prompt', params.prompt.trim().slice(0, 1200));
  form.append('model', model);
  form.append('duration', String(duration));
  form.append('output_format', outputFormat);
  if (typeof params.steps === 'number') {
    form.append('steps', String(Math.max(4, Math.min(100, Math.round(params.steps)))));
  }
  if (typeof params.cfgScale === 'number') {
    form.append('cfg_scale', String(Math.max(1, Math.min(15, params.cfgScale))));
  }
  if (typeof params.seed === 'number' && params.seed > 0) {
    form.append('seed', String(Math.floor(params.seed)));
  }

  const submitRes = await fetch('https://api.stability.ai/v2beta/audio/stable-audio/text-to-audio', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'audio/*',
    },
    body: form,
  });

  let finalBytes: Buffer | null = null;
  let finalMime = outputFormat === 'wav' ? 'audio/wav' : 'audio/mpeg';

  if (submitRes.status === 200) {
    finalMime = submitRes.headers.get('content-type') || finalMime;
    finalBytes = Buffer.from(await submitRes.arrayBuffer());
  } else if (submitRes.status === 202) {
    const json = await submitRes.json().catch(() => ({}));
    const genId = json.id;
    if (!genId) {
      throw new Error('Stability AI returned 202 Accepted without a generation ID.');
    }

    const maxAttempts = 28;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise((r) => setTimeout(r, 3000));
      const pollRes = await fetch(`https://api.stability.ai/v2beta/audio/results/${encodeURIComponent(genId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'audio/*',
        },
      });
      if (pollRes.status === 200) {
        finalMime = pollRes.headers.get('content-type') || finalMime;
        finalBytes = Buffer.from(await pollRes.arrayBuffer());
        break;
      } else if (pollRes.status !== 202) {
        const pollErr = await pollRes.text().catch(() => '');
        const e = new Error(`Stability AI polling error (${pollRes.status}): ${pollErr || pollRes.statusText}`);
        (e as any).status = pollRes.status;
        throw e;
      }
    }

    if (!finalBytes) {
      throw new Error('Stability AI audio generation timed out while waiting for result.');
    }
  } else {
    const errText = await submitRes.text().catch(() => '');
    const e = new Error(`Stability AI error (${submitRes.status}): ${errText || submitRes.statusText}`);
    (e as any).status = submitRes.status;
    throw e;
  }

  if (!finalBytes || finalBytes.length < 128) {
    throw new Error('Stability AI returned empty audio bytes.');
  }

  return {
    audioBase64: finalBytes.toString('base64'),
    mimeType: finalMime,
    sourceFormat: outputFormat === 'wav' ? 'WAV (44.1 kHz PCM)' : 'MP3 (44.1 kHz)',
    sampleRate: 44100,
    provider: 'stable_audio',
    modelUsed: model,
    promptUsed: params.prompt.trim(),
  };
}
