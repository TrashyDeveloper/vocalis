import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { ai, ttsAi, ThinkingLevel, Type, hasGeminiKey, classifyGeminiError, withRetry } from './server/gemini.js';
import {
  getProviderStatuses,
  generateElevenLabsSfx,
  generateStableAudio,
} from './server/providers.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

app.use(express.json({ limit: '12mb' }));

// Supported Gemini 3.8 vocal expression tags
const FLASH_TTS_VOCAL_TAGS = new Set([
  'breath',
  'heavy breath',
  'exhales',
  'pant',
  'sigh',
  'laugh',
  'chuckle',
  'giggle',
  'snicker',
  'cackle',
  'gasp',
  'cough',
  'sneeze',
  'throat-clearing',
  'snort',
  'sob',
  'cry',
  'whimper',
  'groan',
  'yawn',
  'tsk',
  'argh',
  'short pause',
  'long pause',
]);

const SFX_TOKEN_MAP: Record<string, string> = {
  CHIME_START: 'chime_start',
  CHIME_END: 'chime_end',
  MIC_CLICK: 'mic_click',
  BZZTT: 'bzztt',
  STATIC_BURST: 'static',
  SQUELCH: 'static',
  GLITCH: 'glitch',
  ALARM_PULSE: 'alarm',
  CASSETTE_PLAY: 'cassette_play',
  CASSETTE_STOP: 'cassette_stop',
  RADIO_SCAN: 'radio_scan',
};

interface ExtractedScriptData {
  cleanTranscript: string;
  sfxMarkers: Array<{
    type: string;
    token: string;
    charRatio: number; // 0.0 to 1.0 relative position in spoken transcript
    isStartOrEnd: 'start' | 'inline' | 'end';
  }>;
  strippedUnsupportedTags: string[];
}

/**
 * Separates Audio Mixer SFX bracket markers from spoken dialogue and validates
 * inline vocal expression tags against the selected model's capabilities so
 * unsupported markup is never spoken aloud.
 */
function prepareTranscriptForModel(rawText: string, model: string): ExtractedScriptData {
  const sfxMarkers: ExtractedScriptData['sfxMarkers'] = [];
  const strippedUnsupportedTags: string[] = [];

  // First extract [SFX] bracket tokens along with their raw character index
  const tokenRegex = /\[([A-Z0-9_ ]+)\]/gi;
  let working = '';
  let lastIndex = 0;
  const rawPositions: Array<{ type: string; token: string; cleanCharPos: number }> = [];

  for (const match of rawText.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    const rawTokenName = match[1].trim().toUpperCase().replace(/\s+/g, '_');
    working += rawText.slice(lastIndex, idx);

    const mappedSfx = SFX_TOKEN_MAP[rawTokenName];
    if (mappedSfx) {
      rawPositions.push({
        type: mappedSfx,
        token: match[0],
        cleanCharPos: working.length,
      });
      // For mid-sentence disruption SFX, insert a short natural breath break
      if (['bzztt', 'static', 'glitch', 'alarm'].includes(mappedSfx) && working.trim().length > 0) {
        working += ' — ';
      }
    } else {
      // Unknown bracketed instruction (e.g. [nervously]) must NOT be spoken aloud!
      strippedUnsupportedTags.push(match[0]);
    }
    lastIndex = idx + match[0].length;
  }
  working += rawText.slice(lastIndex);

  // Validate <...> tags and |...| backchannels by target model
  const isFlagshipTts = model === 'gemini-3.8-flash-tts';
  working = working.replace(/<([^>]+)>/g, (fullMatch, inner) => {
    const normalized = String(inner).trim().toLowerCase();
    if (isFlagshipTts && FLASH_TTS_VOCAL_TAGS.has(normalized)) {
      return `<${normalized}>`;
    }
    strippedUnsupportedTags.push(fullMatch);
    if (normalized.includes('pause') || normalized === 'breath' || normalized === 'sigh') {
      return ' ... ';
    }
    return ' ';
  });

  if (!isFlagshipTts) {
    working = working.replace(/\|([^|]+)\|/g, (fullMatch, inner) => {
      strippedUnsupportedTags.push(fullMatch);
      return inner;
    });
  }

  // Strip stray director stage notes inside parentheses only if clearly non-spoken cues?
  // Note: Do NOT alter user's spoken words unless it's bracketed tag markup.
  const cleanTranscript = working.replace(/\s+/g, ' ').trim();
  const totalLen = Math.max(1, working.length);

  for (const pos of rawPositions) {
    const ratio = Math.max(0, Math.min(1, pos.cleanCharPos / totalLen));
    const isStartOrEnd: 'start' | 'inline' | 'end' =
      pos.cleanCharPos <= 2 ? 'start' : pos.cleanCharPos >= totalLen - 2 ? 'end' : 'inline';
    sfxMarkers.push({
      type: pos.type,
      token: pos.token,
      charRatio: ratio,
      isStartOrEnd,
    });
  }

  return {
    cleanTranscript,
    sfxMarkers,
    strippedUnsupportedTags,
  };
}

function validateWavBase64(base64Audio: string): boolean {
  if (!base64Audio || typeof base64Audio !== 'string' || base64Audio.length < 100) {
    return false;
  }
  try {
    const head = Buffer.from(base64Audio.slice(0, 16), 'base64').toString('ascii', 0, 4);
    return head === 'RIFF' || base64Audio.length > 512;
  } catch {
    return false;
  }
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    hasKey: hasGeminiKey(),
    supportedTtsModels: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
    directorModel: 'gemini-4-hydrogen',
  });
});

// List Voices from Gemini Voices API (Prebuilt Studio + Extended Voice Library + Custom Stored)
app.get('/api/voices', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured.',
      code: 'missing_key',
    });
  }

  try {
    const pageSize = Math.min(1000, Math.max(10, Number(req.query.page_size) || 1000));
    const pageToken = typeof req.query.page_token === 'string' && req.query.page_token ? req.query.page_token : undefined;
    const languageCode = typeof req.query.language_code === 'string' && req.query.language_code ? [req.query.language_code] : undefined;
    const gender = typeof req.query.gender === 'string' && req.query.gender ? [req.query.gender] : undefined;
    const pitch = typeof req.query.pitch === 'string' && req.query.pitch ? [req.query.pitch] : undefined;

    const response = await withRetry(() =>
      ttsAi.voices.list({
        page_size: pageSize,
        page_token: pageToken,
        language_code: languageCode,
        gender,
        pitch: pitch as any,
      })
    );

    const voices = (response.voices || []).map((v) => ({
      id: v.id || '',
      displayName: v.display_name || v.id || 'Unnamed Voice',
      type: v.type === 'prompted' ? 'prompted' : v.type === 'replicated' ? 'replicated' : 'prebuilt',
      gender: (v.gender?.toLowerCase() as any) || 'unknown',
      pitch: (v.pitch?.toLowerCase() as any) || 'unknown',
      accent: v.accent || 'Neutral',
      languageCode: v.language_code || 'en-US',
      regionCode: v.region_code || '',
      context: v.context || '',
      persona: v.persona || '',
      description: v.description || '',
      expireTime: v.expire_time,
      baseVoiceId: v.prompted?.base_voice,
      promptUsed: v.prompted?.input,
      sampleAudioBase64: v.sample_audio?.data,
      sampleMimeType: v.sample_audio?.mime_type,
    }));

    return res.json({
      voices,
      nextPageToken: response.next_page_token || null,
    });
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[Voices List Error]', err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// True Native Voice Design Endpoint (Prompted Voice Creation + Remixing via Voices API)
app.post('/api/voices/design', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is required for native Voice Design.',
      code: 'missing_key',
    });
  }

  try {
    const {
      displayName = 'Custom Character',
      descriptionPrompt,
      languageCode = 'en-US',
      accent,
      gender,
      baseVoice,
      candidateCount = 1,
    } = req.body;

    if (!descriptionPrompt || typeof descriptionPrompt !== 'string' || !descriptionPrompt.trim()) {
      return res.status(400).json({ error: 'A natural-language vocal identity prompt is required.' });
    }

    const count = Math.min(3, Math.max(1, Number(candidateCount) || 1));
    const candidates = [];

    for (let i = 0; i < count; i++) {
      const candidateLabel = count > 1 ? `${String(displayName).trim()} (Take ${i + 1})` : String(displayName).trim();
      const variationHint =
        count > 1 && i > 0
          ? i === 1
            ? ' Slightly drier, quieter vocal edge.'
            : ' Slightly warmer, steadier chest resonance.'
          : '';

      const created = await withRetry(() =>
        ttsAi.voices.create({
          store: true,
          voice: {
            type: 'prompted',
            display_name: candidateLabel.slice(0, 60),
            language_code: languageCode || 'en-US',
            accent: accent || undefined,
            gender: gender || undefined,
            description: descriptionPrompt.trim().slice(0, 480),
            prompted: {
              input: `${descriptionPrompt.trim()}${variationHint}`.slice(0, 800),
              base_voice: baseVoice || undefined,
            },
          },
        })
      );

      if (!created?.id) {
        throw new Error('Voice Design API did not return a voice ID.');
      }

      candidates.push({
        id: created.id,
        displayName: created.display_name || candidateLabel,
        type: 'prompted',
        gender: created.gender || gender || 'unknown',
        pitch: created.pitch || 'medium',
        accent: created.accent || accent || 'Custom',
        languageCode: created.language_code || languageCode,
        description: created.description || descriptionPrompt.trim(),
        expireTime: created.expire_time,
        baseVoiceId: created.prompted?.base_voice || baseVoice,
        promptUsed: created.prompted?.input || descriptionPrompt.trim(),
        sampleAudioBase64: created.sample_audio?.data || null,
        sampleMimeType: created.sample_audio?.mime_type || 'audio/wav',
        createdAt: Date.now(),
      });
    }

    return res.json({ candidates });
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[Voice Design Error]', err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// Delete a stored custom voice (used for candidate cleanup or archive deletion)
app.delete('/api/voices/:id', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.', code: 'missing_key' });
  }

  try {
    const voiceId = String(req.params.id || '').trim();
    if (!voiceId || !voiceId.startsWith('voice_')) {
      return res.status(400).json({ error: 'Only custom stored voice IDs (voice_...) can be deleted.' });
    }
    await ttsAi.voices.delete(voiceId);
    return res.json({ deleted: true, id: voiceId });
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// Single-Speaker & Dual-Speaker Speech Generation Endpoint
app.post('/api/voice/tts', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
      code: 'missing_key',
      browserPreviewAvailable: true,
    });
  }

  try {
    const {
      text,
      style = '',
      voiceId = 'Fenrir',
      voiceName, // Backwards compatibility alias
      model = 'gemini-3.8-flash-tts',
      languageCode,
      // Optional dual-speaker mode: exactly 2 speakers
      multiSpeaker,
    } = req.body;

    const targetModel: string =
      model === 'gemini-3.8-flash-lite-tts' ? 'gemini-3.8-flash-lite-tts' : 'gemini-3.8-flash-tts';

    // Handle native 2-speaker screenplay synthesis
    if (multiSpeaker && Array.isArray(multiSpeaker.turns) && Array.isArray(multiSpeaker.speakers)) {
      if (multiSpeaker.speakers.length !== 2) {
        return res.status(400).json({
          error: 'Gemini native multi-speaker synthesis requires exactly 2 speakers. Use segment stitching for larger casts.',
          code: 'invalid_argument',
        });
      }

      const parts = multiSpeaker.turns.map((turn: any) => {
        const prepared = prepareTranscriptForModel(String(turn.text || ''), targetModel);
        const turnStyle = String(turn.style || '').trim();
        return {
          text: `${turn.speaker}: ${prepared.cleanTranscript}`,
          speechMetadata: {
            speaker: String(turn.speaker),
            ...(turnStyle ? { style: turnStyle } : {}),
          },
        };
      });

      const speakerVoiceConfigs = multiSpeaker.speakers.map((spk: any) => ({
        speaker: String(spk.speaker),
        voiceConfig: {
          voice: String(spk.voiceId || 'Fenrir'),
        },
      }));

      const response = await withRetry(() =>
        ttsAi.models.generateContent({
          model: targetModel,
          contents: [{ role: 'user', parts }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              ...(languageCode ? { languageCode } : {}),
              multiSpeakerVoiceConfig: { speakerVoiceConfigs },
            },
          },
        })
      );

      const part = response.candidates?.[0]?.content?.parts?.[0];
      const audioBase64 = part?.inlineData?.data || '';
      if (!validateWavBase64(audioBase64)) {
        throw new Error('Synthesis returned invalid or empty WAV audio data.');
      }

      return res.json({
        audioBase64,
        mimeType: part?.inlineData?.mimeType || 'audio/wav',
        modelUsed: targetModel,
        mode: 'native_multi_speaker',
        sfxMarkers: [],
        strippedUnsupportedTags: [],
      });
    }

    // Single-speaker synthesis
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Spoken text script is required.', code: 'invalid_argument' });
    }

    const activeVoiceId = String(voiceId || voiceName || 'Fenrir').trim();
    const prepared = prepareTranscriptForModel(text, targetModel);

    if (!prepared.cleanTranscript) {
      return res.status(400).json({
        error: 'Script contains only sound-effect tags with no spoken words.',
        code: 'invalid_argument',
      });
    }

    const response = await withRetry(() =>
      ttsAi.models.generateContent({
        model: targetModel,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: prepared.cleanTranscript,
                ...(style && String(style).trim()
                  ? {
                      speechMetadata: {
                        style: String(style).trim().slice(0, 600),
                      },
                    }
                  : {}),
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            ...(languageCode ? { languageCode } : {}),
            voiceConfig: {
              voice: activeVoiceId,
            },
          },
        },
      })
    );

    const part = response.candidates?.[0]?.content?.parts?.[0];
    const audioBase64 = part?.inlineData?.data || '';

    if (!validateWavBase64(audioBase64)) {
      throw new Error('Speech synthesis returned empty or malformed WAV audio.');
    }

    return res.json({
      audioBase64,
      mimeType: part?.inlineData?.mimeType || 'audio/wav',
      voiceId: activeVoiceId,
      modelUsed: targetModel,
      cleanTranscript: prepared.cleanTranscript,
      sfxMarkers: prepared.sfxMarkers,
      strippedUnsupportedTags: prepared.strippedUnsupportedTags,
    });
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[TTS Error]', err);
    return res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      browserPreviewAvailable: true,
    });
  }
});

async function generateJsonWithFallback(params: {
  contents: string;
  systemInstruction?: string;
  responseSchema: any;
  maxOutputTokens?: number;
}) {
  // Fast, high-quota models first; avoid 20/day free-tier exhaustion and multi-retry gateway timeouts
  const models = [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
  ];
  const overallDeadlineMs = Date.now() + 42000;
  let lastErr: any;

  for (const model of models) {
    const remainingMs = overallDeadlineMs - Date.now();
    if (remainingMs < 4000) break;

    const perAttemptTimeoutMs = Math.min(20000, remainingMs);
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const apiPromise = ai.models.generateContent({
        model,
        contents: params.contents,
        config: {
          ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
          ...(model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : model === 'gemini-3.5-flash'
              ? { thinkingConfig: { thinkingBudget: 0 } }
              : {}),
          maxOutputTokens: params.maxOutputTokens ?? 8192,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Model ${model} timed out after ${perAttemptTimeoutMs}ms`)),
          perAttemptTimeoutMs
        );
      });

      const response = await Promise.race([apiPromise, timeoutPromise]);
      if (timer) clearTimeout(timer);

      const rawText = (response.text || '').trim();
      if (!rawText) {
        throw new Error(`Model ${model} returned empty JSON output.`);
      }
      return JSON.parse(rawText);
    } catch (err: any) {
      if (timer) clearTimeout(timer);
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const isFallbackEligible =
        err instanceof SyntaxError ||
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('504') ||
        msg.includes('unavailable') ||
        msg.includes('overloaded') ||
        msg.includes('quota') ||
        msg.includes('resource_exhausted') ||
        msg.includes('404') ||
        msg.includes('not_found') ||
        msg.includes('timed out') ||
        msg.includes('empty json') ||
        msg.includes('econnreset');

      console.warn(`[generateJsonWithFallback] ${model} failed: ${String(err?.message || err).slice(0, 180)}`);
      if (!isFallbackEligible) {
        throw err;
      }
    }
  }
  throw lastErr;
}

// AI Performance Director Endpoint (Uses gemini-4-hydrogen with automatic fallback to gemini-3.1-flash-lite)
app.post('/api/voice/director', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.', code: 'missing_key' });
  }

  try {
    const {
      sceneDescription,
      characterSummary,
      scriptText = '',
      intendedAudience = '',
      speakingPurpose = '',
    } = req.body;

    if (!sceneDescription || typeof sceneDescription !== 'string') {
      return res.status(400).json({ error: 'Scene and emotional description is required.' });
    }

    const parsed = await generateJsonWithFallback({
      contents: `Analyze this voice acting scene and direct a grounded, believable human performance (not theatrical or cartoonishly exaggerated):

Scene & Emotional Brief: "${sceneDescription}"
${characterSummary ? `Speaker Profile: ${characterSummary}` : ''}
${intendedAudience ? `Intended Audience: ${intendedAudience}` : ''}
${speakingPurpose ? `Speaking Purpose: ${speakingPurpose}` : ''}
${scriptText ? `Draft Dialogue:\n"${scriptText}"` : ''}

Provide concise, model-compatible speech acting direction for Gemini 3.8 TTS speechMetadata.style, choose the best primary emotion, optional blended secondary emotion, physical condition, situational context, and realistic progression beats.`,
      systemInstruction:
        'You are an accomplished voice acting director for grounded horror audio logs, sci-fi documentaries, and institutional thrillers. Favor believable human restraint, natural flaws, and psychological authenticity over dramatic overacting.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          sceneSummary: { type: Type.STRING },
          characterMotivation: { type: Type.STRING },
          recommendedEmotion: {
            type: Type.STRING,
            enum: [
              'neutral', 'calm', 'composed', 'authoritative', 'reassuring', 'confused', 'curious',
              'suspicious', 'uneasy', 'nervous', 'anxious', 'frightened', 'startled', 'distressed',
              'frustrated', 'irritated', 'angry', 'restrained_anger', 'exhausted', 'disappointed',
              'sorrowful', 'relieved', 'excited', 'amused', 'sarcastic', 'cynical', 'detached',
              'solemn', 'compassionate', 'hopeful', 'embarrassed', 'hesitant', 'determined',
            ],
          },
          recommendedSecondaryEmotion: { type: Type.STRING },
          recommendedPhysicalState: {
            type: Type.STRING,
            enum: [
              'rested', 'tired', 'sleep_deprived', 'breathless', 'drowsy', 'dry_throat', 'hoarse',
              'whispering', 'soft_spoken', 'under_stress', 'emotionally_overwhelmed',
              'recovering_composure', 'difficulty_finding_words',
            ],
          },
          recommendedContext: {
            type: Type.STRING,
            enum: [
              'routine_research_log', 'interviewing_entity', 'unexpected_observation',
              'professional_under_pressure', 'confidential_briefing', 'speaking_to_frightened_colleague',
              'archival_statement', 'discussing_unexplained_phenomenon',
              'official_administrative_announcement', 'unreliable_radio_connection',
              'field_reconnaissance', 'interrogation_response', 'late_night_private_reflection',
              'emergency_evacuation_protocol',
            ],
          },
          conciseSpeechStyle: {
            type: Type.STRING,
            description: 'Concise 1-2 sentence acting directive for speechMetadata.style (no acoustic SFX jargon).',
          },
          recommendedAcousticPreset: {
            type: Type.STRING,
            enum: [
              'unprocessed', 'studio_booth', 'portable_recorder', 'interview_room', 'research_lab',
              'observation_chamber', 'empty_office', 'concrete_hallway', 'underground_facility',
              'industrial_chamber', 'facility_intercom', 'handheld_radio', 'telephone',
              'analog_cassette', 'vintage_broadcast_radio', 'cctv_mic', 'archival_recording',
            ],
          },
          performanceAdjustments: {
            type: Type.OBJECT,
            properties: {
              emotionalIntensity: { type: Type.NUMBER },
              stress: { type: Type.NUMBER },
              confidence: { type: Type.NUMBER },
              composure: { type: Type.NUMBER },
              fatigue: { type: Type.NUMBER },
              hesitation: { type: Type.NUMBER },
              emotionalRestraint: { type: Type.NUMBER },
              pacingIntent: { type: Type.NUMBER },
            },
          },
          segmentProgression: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                phase: { type: Type.STRING },
                emotion: { type: Type.STRING },
                physicalState: { type: Type.STRING },
                directionNote: { type: Type.STRING },
              },
            },
          },
          realismWarnings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      },
    });
    return res.json(parsed);
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[Director Error]', err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// Context-Sensitive Human Speech Realism Script Enhancer (Does NOT alter user's spoken words)
app.post('/api/voice/enhance-script', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.', code: 'missing_key' });
  }

  try {
    const {
      script = '',
      emotion = 'composed',
      physicalState = 'rested',
      context = 'routine_research_log',
      model = 'gemini-3.8-flash-tts',
      allowHesitationWords = false,
    } = req.body;

    if (!script || typeof script !== 'string' || !script.trim()) {
      return res.status(400).json({ error: 'Script text is required.' });
    }

    const supportedTags =
      model === 'gemini-3.8-flash-tts'
        ? '<breath>, <short pause>, <long pause>, <sigh>, <exhales>, <throat-clearing>, <chuckle>, <gasp>'
        : 'Natural punctuation only (periods, commas, em-dashes, ellipses)';

    const parsed = await generateJsonWithFallback({
      contents: `Prepare the following spoken transcript for realistic human speech synthesis without altering the meaning or changing any actual words.

Context: ${context}
Emotional State: ${emotion}
Physical Condition: ${physicalState}
Allowed Vocal Tags: ${supportedTags}
Allow organic self-correction / filler words: ${allowHesitationWords ? 'Only sparingly where emotionally justified' : 'NO — keep exact spoken words untouched'}

Transcript:
"${script}"

Rules:
- Place breaths/pauses ONLY where a real human speaker would breathe or think given the emotional/physical state (NEVER mechanically before every sentence).
- Preserve existing [SFX] markers like [CHIME_START], [BZZTT], [MIC_CLICK] if present.
- Do NOT add parenthetical stage directions or spoken instructions.
- Keep every word of the original dialogue intact unless allowHesitationWords is true.`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          enhancedScript: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
      },
    });
    return res.json(parsed);
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[Enhance Script Error]', err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// ============================================================================
// MULTI-PROVIDER AUDIO PRODUCTION & AUTONOMOUS SCENE DIRECTOR ROUTES
// ============================================================================

app.get('/api/audio/providers', (_req, res) => {
  res.json(getProviderStatuses());
});

// Generate Realistic Sound Effect / Ambience via ElevenLabs SFX or Stability Stable Audio
app.post('/api/audio/sfx', async (req, res) => {
  try {
    const {
      provider = 'elevenlabs_sfx',
      prompt,
      durationSeconds,
      promptInfluence,
      loop = false,
      modelId,
      preferredQuality = '48000',
      steps,
      cfgScale,
      seed,
    } = req.body;

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 3) {
      return res.status(400).json({ error: 'A detailed sound effect prompt (at least 3 characters) is required.' });
    }

    if (provider === 'elevenlabs_sfx') {
      const result = await generateElevenLabsSfx({
        prompt,
        durationSeconds: typeof durationSeconds === 'number' ? durationSeconds : null,
        promptInfluence: typeof promptInfluence === 'number' ? promptInfluence : 0.45,
        loop: Boolean(loop),
        modelId,
        preferredQuality,
      });
      return res.json(result);
    }

    if (provider === 'stable_audio') {
      const result = await generateStableAudio({
        prompt,
        durationSeconds: typeof durationSeconds === 'number' ? durationSeconds : 20,
        model: modelId,
        outputFormat: preferredQuality === 'mp3_192' ? 'mp3' : 'wav',
        steps: typeof steps === 'number' ? steps : undefined,
        cfgScale: typeof cfgScale === 'number' ? cfgScale : undefined,
        seed: typeof seed === 'number' ? seed : undefined,
      });
      return res.json(result);
    }

    return res.status(400).json({
      error: `Unsupported sound generation provider "${String(provider)}". Use "elevenlabs_sfx" or "stable_audio".`,
    });
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    console.error('[Multi-Provider SFX Error]', err);
    return res.status(status).json({
      error: err?.message || 'Sound effect generation failed.',
      code: err?.code || 'sfx_generation_failed',
    });
  }
});

// Expand a sparse SFX cue into a photorealistic microphone Foley/ambience prompt
app.post('/api/audio/enhance-sfx-prompt', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.', code: 'missing_key' });
  }

  try {
    const {
      shortCue,
      environment = 'underground concrete research facility',
      category = 'foley_physical',
      distanceMeters = 1.5,
      targetDurationSec = 4,
    } = req.body;

    if (!shortCue || typeof shortCue !== 'string' || !shortCue.trim()) {
      return res.status(400).json({ error: 'A sound description or annotation is required.' });
    }

    const parsed = await generateJsonWithFallback({
      contents: `Transform this brief audio cue into a photorealistic sound design generation prompt suited for film Foley / field-recording AI models (ElevenLabs Sound Effects / Stable Audio).

Brief Cue: "${shortCue.trim()}"
Environment: "${environment}"
Category: ${category}
Microphone Distance: ${distanceMeters} meters
Target Duration: ${targetDurationSec} seconds

Rules:
- Describe physical materials, acoustic reflections, mechanical weight, recording perspective, and subtle natural imperfections.
- Explicitly avoid musical or synthesized video-game tones unless category is electronic interference.
- Always conclude with clear isolation bounds like "Isolated recording, no music, no speech."`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detailedPrompt: { type: Type.STRING },
          recommendedProvider: {
            type: Type.STRING,
            enum: ['elevenlabs_sfx', 'stable_audio'],
          },
          recommendedDurationSec: { type: Type.NUMBER },
          suggestedDistanceMeters: { type: Type.NUMBER },
          rationale: { type: Type.STRING },
        },
      },
    });
    return res.json(parsed);
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[Enhance SFX Prompt Error]', err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// Autonomous AI Scene Director: Parses full SCP audio log / screenplay into structured multitrack production plan
app.post('/api/scene/direct', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.', code: 'missing_key' });
  }

  try {
    const {
      rawScript,
      recordingPerspective = 'digital_voice_recorder',
      environmentSummary = '',
      workflowMode = 'complete_scene',
      defaultPrimarySpeaker = 'Senior Researcher',
      defaultSecondarySpeaker = 'Security Officer',
    } = req.body;

    if (!rawScript || typeof rawScript !== 'string' || rawScript.trim().length < 10) {
      return res.status(400).json({ error: 'Please provide a script or audio log (at least 10 characters).' });
    }

    const parsed = await generateJsonWithFallback({
      contents: `You are an autonomous film sound director and voice acting director. Analyze the raw script / SCP-inspired audio log below and convert it into a structured, continuous layered multitrack audio production plan (NOT isolated sequential clips).

Raw Script / Audio Log:
"""
${rawScript.slice(0, 14000)}
"""

Global Recording Perspective: ${recordingPerspective}
Environment Hint: ${environmentSummary || 'Infer from script'}
Workflow Mode: ${workflowMode}
Primary Speaker Hint: ${defaultPrimarySpeaker}
Secondary Speaker Hint: ${defaultSecondarySpeaker}

CRITICAL PRODUCTION & CONTINUITY RULES:
1. COHERENT DIALOGUE BLOCKS (NO SENTENCE FRAGMENTATION): Keep consecutive uninterrupted sentences by the same speaker in the same emotional state together as ONE coherent "dialogue" element so voice timbre, room resonance, and emotional rhythm stay consistent. Split ONLY on speaker change, major emotional shift, physical interruption, or pause > 1.5s. For long scripts, keep total elements concise (typically 8–32 elements) without splitting every sentence.
2. NEVER place stage directions, sound effects, camera notes, timestamps, or speaker prefixes inside a dialogue element's "spokenText". Stage directions become separate layered tracks (foley_physical, environmental_ambience, mechanical_sounds, radio_recording_fx, anomalous_textures, vocal_expressions, silence).
3. CONTINUOUS LAYERED AMBIENCE & OVERLAPPING FOLEY: Schedule continuous "environmental_ambience" bed(s) starting at 0s spanning the entire scene duration (loop: true, fadeInSec: 1.5-2.5, fadeOutSec: 2.0). Allow subtle Foley, footsteps, paper rustle, clothing movement, or quiet breathing to overlap naturally during dialogue (allowOverlap: true) instead of halting speech for every sound!
4. PERFORMANCE CONTINUITY TRAJECTORY: For every "dialogue" and "vocal_expression" element, output a calibrated "performanceContinuity" object (emotion, confidence, composure, energy, fatigue, speakingIntensity, speakingPace, vocalProjection on 0-100 scales) that progresses smoothly across the scene without abrupt tonal resets.
5. INTENTIONAL SILENCE VS NATURAL PAUSE: Leave normal conversational pauses open over the continuous room-tone bed. Set intentionalSilence: true ONLY when the recording device physically cuts out, loses power, or stops recording.
6. CONCISE PHOTOREALISTIC PROMPTS & RATIONALES: Keep each "rationale" under 12 words, "mixingStrategySummary" to 1-2 sentences, and "soundPrompt" concise (under 25 words, specifying materials, distance, and "Isolated sound effect, no music, no dialogue.").
7. REALISTIC PROVIDERS:
   - Spoken dialogue & vocal reactions -> "gemini_tts"
   - Realistic Foley, footsteps, doors, handling, switches, mechanical bursts (<= 25s) -> "elevenlabs_sfx"
   - Long environmental room tone, HVAC, deep atmospheric drone, anomalous textures -> "stable_audio"
   - Strictly electronic PA chimes, PTT relay clicks, tape deck stop/play clicks -> "local_dsp"`,
      systemInstruction:
        'You direct cinema-grade horror and sci-fi audio logs designed to sound like one continuous physical event captured by a single recording setup. Prioritize continuous acoustic environment, coherent actor performance blocks, overlapping natural Foley, and smooth transitions.',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'sceneTitle',
          'environmentSummary',
          'recommendedPerspective',
          'totalEstimatedDurationSec',
          'detectedCharacters',
          'mixingStrategySummary',
          'elements',
        ],
        properties: {
          sceneTitle: { type: Type.STRING },
          environmentSummary: { type: Type.STRING },
          recommendedPerspective: {
            type: Type.STRING,
            enum: [
              'studio_mic', 'handheld_radio', 'body_worn_mic', 'portable_cassette',
              'digital_voice_recorder', 'facility_intercom', 'cctv_mic', 'telephone',
              'laboratory_rig', 'room_environment',
            ],
          },
          totalEstimatedDurationSec: { type: Type.NUMBER },
          detectedCharacters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['name', 'role', 'trackSlot', 'vocalDirectionSummary'],
              properties: {
                name: { type: Type.STRING },
                role: { type: Type.STRING },
                trackSlot: { type: Type.STRING, enum: ['dialogue_primary', 'dialogue_secondary'] },
                vocalDirectionSummary: { type: Type.STRING },
              },
            },
          },
          mixingStrategySummary: { type: Type.STRING },
          elements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: [
                'id',
                'order',
                'elementType',
                'trackType',
                'provider',
                'startTimeSec',
                'durationSec',
                'volume',
                'pan',
                'distanceMeters',
                'perspective',
                'fadeInSec',
                'fadeOutSec',
                'duckOnDialogue',
                'loop',
                'rationale',
              ],
              properties: {
                id: { type: Type.STRING },
                order: { type: Type.NUMBER },
                elementType: {
                  type: Type.STRING,
                  enum: [
                    'dialogue', 'vocal_expression', 'foley', 'ambience',
                    'mechanical', 'recording_artifact', 'anomalous_texture',
                    'silence', 'transition', 'music',
                  ],
                },
                trackType: {
                  type: Type.STRING,
                  enum: [
                    'dialogue_primary', 'dialogue_secondary', 'vocal_expressions',
                    'foley_physical', 'environmental_ambience', 'mechanical_sounds',
                    'radio_recording_fx', 'anomalous_textures', 'music_optional',
                  ],
                },
                provider: {
                  type: Type.STRING,
                  enum: ['gemini_tts', 'elevenlabs_sfx', 'stable_audio', 'local_dsp'],
                },
                speakerName: { type: Type.STRING },
                spokenText: { type: Type.STRING },
                emotion: { type: Type.STRING },
                physicalState: { type: Type.STRING },
                performanceStyle: { type: Type.STRING },
                soundPrompt: { type: Type.STRING },
                localSfxToken: { type: Type.STRING },
                startTimeSec: { type: Type.NUMBER },
                durationSec: { type: Type.NUMBER },
                volume: { type: Type.NUMBER },
                pan: { type: Type.NUMBER },
                distanceMeters: { type: Type.NUMBER },
                perspective: {
                  type: Type.STRING,
                  enum: [
                    'studio_mic', 'handheld_radio', 'body_worn_mic', 'portable_cassette',
                    'digital_voice_recorder', 'facility_intercom', 'cctv_mic', 'telephone',
                    'laboratory_rig', 'room_environment',
                  ],
                },
                fadeInSec: { type: Type.NUMBER },
                fadeOutSec: { type: Type.NUMBER },
                duckOnDialogue: { type: Type.BOOLEAN },
                loop: { type: Type.BOOLEAN },
                allowOverlap: { type: Type.BOOLEAN },
                intentionalSilence: { type: Type.BOOLEAN },
                performanceContinuity: {
                  type: Type.OBJECT,
                  required: ['emotion', 'confidence', 'composure', 'energy', 'fatigue', 'speakingIntensity', 'speakingPace', 'vocalProjection'],
                  properties: {
                    emotion: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                    composure: { type: Type.NUMBER },
                    energy: { type: Type.NUMBER },
                    fatigue: { type: Type.NUMBER },
                    speakingIntensity: { type: Type.NUMBER },
                    speakingPace: { type: Type.NUMBER },
                    vocalProjection: { type: Type.NUMBER },
                  },
                },
                dependsOnId: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
            },
          },
        },
      },
    });

    return res.json(parsed);
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[Autonomous Scene Director Error]', err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// AI Post-Production Director: Inspects real rendered clip telemetry & optimizes timing, trims, fades, loudness & ambience automation
app.post('/api/scene/post-produce', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.', code: 'missing_key' });
  }

  try {
    const {
      sceneTitle = 'Untitled Scene',
      globalPerspective = 'digital_voice_recorder',
      sharedRoomProfile = 'concrete_corridor',
      clipsMetadata = [],
    } = req.body;

    if (!Array.isArray(clipsMetadata) || clipsMetadata.length === 0) {
      return res.status(400).json({ error: 'At least one timeline clip with signal metrics is required.' });
    }

    const compactClips = clipsMetadata.slice(0, 60).map((c: any) => ({
      clipId: String(c.clipId || ''),
      trackId: String(c.trackId || ''),
      elementType: String(c.elementType || ''),
      label: String(c.label || ''),
      startTimeSec: Number(c.startTimeSec || 0),
      durationSec: Number(c.durationSec || 0),
      rmsDb: Number(c.rmsDb ?? -24),
      peakDb: Number(c.peakDb ?? -6),
      leadingSilenceSec: Number(c.leadingSilenceSec ?? 0),
      trailingSilenceSec: Number(c.trailingSilenceSec ?? 0),
      clippingSamples: Number(c.clippingSamples ?? 0),
      pan: Number(c.pan ?? 0),
      loop: Boolean(c.loop),
      spokenText: c.spokenText ? String(c.spokenText).slice(0, 120) : undefined,
      soundPrompt: c.soundPrompt ? String(c.soundPrompt).slice(0, 100) : undefined,
    }));

    const parsed = await generateJsonWithFallback({
      contents: `You are a senior film audio re-recording mixer and dialogue editor.
Inspect these REAL measured audio metrics from every clip in the multitrack scene "${sceneTitle}" and design a non-destructive post-production edit & mix plan so the scene plays back as ONE continuous believable recording without awkward gaps, abrupt transitions, loudness jumps, or competing foreground elements.

Global Recording Device Perspective: ${globalPerspective}
Shared Room Acoustic Space: ${sharedRoomProfile}
Clips Signal Telemetry:
${JSON.stringify(compactClips, null, 2)}

GOALS:
1. Trim excessive dead silence from speech starts/ends (trimStartSec / trimEndSec) while preserving at least ~0.08s natural breath pre-roll and post-roll.
2. Adjust startTimeSec on dialogue clips to create natural human pacing (0.28s-0.65s between lines unless dramatic beat warrants 0.9-1.4s), while overlapping footsteps/Foley/breaths underneath dialogue naturally rather than forcing dialogue to stop.
3. Balance dialogue rmsDb consistently around -18.5 dBFS using non-destructive gainTrimDb (-8 to +8 dB). Keep ambience beds subtle (-24 to -30 dBFS effective) and Foley tucked cleanly behind voice.
4. Set smooth fadeInSec / fadeOutSec and select the best fadeCurve ('equal_power' for dialogue/ambience crossfades, 's_curve' for dramatic swells, 'exponential' for rapid decays, 'linear' for mechanical cuts).
5. Recommend shared room reverbSend (0.05 to 0.55) and subtle stereo pan (-0.4 to +0.4) for spatial realism.
6. Provide 3-8 ambienceAutomation keyframes (timeSec, volume multiplier 0.5-1.35) to gently breathe ambience up during dialogue pauses and lower during speech.`,
      systemInstruction:
        'You optimize real measured multitrack audio metrics into cohesive cinema-grade post-production decisions. Output exact clipId matches from the input array.',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'summary',
          'recommendedPerspective',
          'recommendedRoomProfile',
          'pacingNotes',
          'clipDecisions',
          'ambienceAutomation',
        ],
        properties: {
          summary: { type: Type.STRING },
          recommendedPerspective: {
            type: Type.STRING,
            enum: [
              'studio_mic', 'handheld_radio', 'body_worn_mic', 'portable_cassette',
              'digital_voice_recorder', 'facility_intercom', 'cctv_mic', 'telephone',
              'laboratory_rig', 'room_environment',
            ],
          },
          recommendedRoomProfile: {
            type: Type.STRING,
            enum: [
              'anechoic', 'booth', 'small_room', 'lab', 'office',
              'chamber', 'concrete_corridor', 'underground_vault', 'industrial_hall',
            ],
          },
          pacingNotes: { type: Type.STRING },
          clipDecisions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: [
                'clipId',
                'startTimeSec',
                'trimStartSec',
                'trimEndSec',
                'fadeInSec',
                'fadeOutSec',
                'fadeCurve',
                'gainTrimDb',
                'reverbSend',
                'pan',
                'duckOnDialogue',
                'reason',
              ],
              properties: {
                clipId: { type: Type.STRING },
                startTimeSec: { type: Type.NUMBER },
                trimStartSec: { type: Type.NUMBER },
                trimEndSec: { type: Type.NUMBER },
                fadeInSec: { type: Type.NUMBER },
                fadeOutSec: { type: Type.NUMBER },
                fadeCurve: {
                  type: Type.STRING,
                  enum: ['linear', 'equal_power', 'exponential', 's_curve'],
                },
                gainTrimDb: { type: Type.NUMBER },
                reverbSend: { type: Type.NUMBER },
                pan: { type: Type.NUMBER },
                duckOnDialogue: { type: Type.BOOLEAN },
                reason: { type: Type.STRING },
              },
            },
          },
          ambienceAutomation: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['timeSec', 'volume'],
              properties: {
                timeSec: { type: Type.NUMBER },
                volume: { type: Type.NUMBER },
                pan: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    });

    return res.json({
      id: `post_plan_${Date.now()}`,
      createdAt: Date.now(),
      ...parsed,
    });
  } catch (err: any) {
    const parsed = classifyGeminiError(err);
    console.error('[Post-Production Director Error]', err);
    return res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
  }
});

// Serve frontend
if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.resolve(__dirname, 'dist')));
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
  });
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Vocalis V4.0 Server listening on http://0.0.0.0:${port}`);
});
