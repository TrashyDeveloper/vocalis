import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Compass, Sparkles } from 'lucide-react';
import {
  CharacterProfile,
  DirectorAnalysisResult,
} from '../types/voice';
import { safeFetchJson } from '../utils/safeFetch';

interface PerformanceDirectorViewProps {
  activeCharacter: CharacterProfile;
  currentScript: string;
  onApplyDirectorResult: (result: DirectorAnalysisResult) => void;
  onGenerateSceneSegmentsFromBeats: (result: DirectorAnalysisResult) => void;
}

export const PerformanceDirectorView: React.FC<PerformanceDirectorViewProps> = ({
  activeCharacter,
  currentScript,
  onApplyDirectorResult,
  onGenerateSceneSegmentsFromBeats,
}) => {
  const [sceneDescription, setSceneDescription] = useState(
    'It is 02:40 AM inside Sub-Level 3 Observation Deck. The researcher is trying to maintain scientific composure while reporting an impossible discrepancy in the telemetry logs to a frightened junior colleague.'
  );
  const [intendedAudience, setIntendedAudience] = useState('Shaken junior research partner across the console');
  const [speakingPurpose, setSpeakingPurpose] = useState('Document objective data while keeping the partner grounded');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DirectorAnalysisResult | null>(null);

  const handleAnalyze = async () => {
    if (!sceneDescription.trim()) return;
    setIsAnalyzing(true);
    setError(null);
    try {
      const { data } = await safeFetchJson<DirectorAnalysisResult>('/api/voice/director', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneDescription: sceneDescription.trim(),
          characterSummary: `${activeCharacter.name} (${activeCharacter.role}): ${activeCharacter.summary}`,
          scriptText: currentScript,
          intendedAudience,
          speakingPurpose,
        }),
      });
      setResult(data);
    } catch (err: any) {
      setError(err.message || 'Director endpoint failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4">
      <div className="border-b border-[#22262e] pb-3">
        <h2 className="font-display text-base font-semibold text-white">
          AI Performance Director
        </h2>
        <p className="text-xs text-[#8891a0] mt-0.5">
          Analyze psychological motivation, emotional subtext, and physical delivery for <strong className="text-[#e1e5ed]">{activeCharacter.name}</strong> before synthesis.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
          <div>
            <label className="block text-[11px] text-[#9aa3b2] mb-1">
              Scene Brief &amp; Emotional Context
            </label>
            <textarea
              rows={5}
              value={sceneDescription}
              onChange={(e) => setSceneDescription(e.target.value)}
              className="w-full p-2.5 bg-[#0b0c0e] border border-[#262b35] rounded-sm text-xs text-white leading-relaxed focus:outline-none focus:border-[#c89b3c]"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#9aa3b2] mb-1">Who is the character speaking to?</label>
            <input
              type="text"
              value={intendedAudience}
              onChange={(e) => setIntendedAudience(e.target.value)}
              className="w-full h-8 px-2.5 bg-[#0b0c0e] border border-[#262b35] rounded-sm text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#9aa3b2] mb-1">Speaking Objective</label>
            <input
              type="text"
              value={speakingPurpose}
              onChange={(e) => setSpeakingPurpose(e.target.value)}
              className="w-full h-8 px-2.5 bg-[#0b0c0e] border border-[#262b35] rounded-sm text-xs text-white"
            />
          </div>

          {error && (
            <div className="p-2.5 bg-[#201616] border border-[#542c2c] rounded-sm text-xs text-[#e39696]">
              {error}
            </div>
          )}

          <button
            onClick={handleAnalyze}
            disabled={isAnalyzing || !sceneDescription.trim()}
            className="w-full h-9 bg-[#c89b3c] hover:bg-[#d8aa4a] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs rounded-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Compass className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
            <span>{isAnalyzing ? 'Analyzing Psychological Direction...' : 'Analyze Scene & Direct Performance'}</span>
          </button>
        </div>

        <div className="xl:col-span-7">
          {!result ? (
            <div className="h-full min-h-64 bg-[#0e1014] border border-[#1f242d] rounded-sm flex flex-col items-center justify-center p-6 text-center text-[#687180]">
              <Sparkles className="w-6 h-6 mb-2 text-[#4c5463]" />
              <div className="text-xs font-medium text-[#9aa3b2]">No Direction Sheet Generated Yet</div>
              <p className="text-[11px] max-w-md mt-1">
                Describe the dramatic situation on the left. Gemini will return non-theatrical vocal acting notes, emotion blends, physical strain, and an exact speechMetadata direction.
              </p>
            </div>
          ) : (
            <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d222b] pb-3">
                <div>
                  <div className="text-xs font-mono uppercase tracking-wider text-[#c89b3c]">
                    Acting Direction Breakdown
                  </div>
                  <div className="text-sm font-medium text-white mt-0.5">{result.sceneSummary}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onApplyDirectorResult(result)}
                    className="h-8 px-3 bg-[#c89b3c] hover:bg-[#d7aa48] text-[#0b0c0e] font-semibold text-xs rounded-sm flex items-center gap-1 cursor-pointer"
                  >
                    <span>Apply to Studio</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-2.5 bg-[#0c0e12] border border-[#222731] rounded-xs">
                  <div className="text-[10px] font-mono text-[#768090]">EMOTION BLEND</div>
                  <div className="text-white font-medium mt-0.5 capitalize">
                    {result.recommendedEmotion}
                    {result.recommendedSecondaryEmotion ? ` + ${result.recommendedSecondaryEmotion}` : ''}
                  </div>
                </div>
                <div className="p-2.5 bg-[#0c0e12] border border-[#222731] rounded-xs">
                  <div className="text-[10px] font-mono text-[#768090]">PHYSICAL CONDITION</div>
                  <div className="text-white font-medium mt-0.5 capitalize">
                    {result.recommendedPhysicalState.replace(/_/g, ' ')}
                  </div>
                </div>
                <div className="p-2.5 bg-[#0c0e12] border border-[#222731] rounded-xs">
                  <div className="text-[10px] font-mono text-[#768090]">SUGGESTED SPACE</div>
                  <div className="text-white font-medium mt-0.5 capitalize">
                    {result.recommendedAcousticPreset.replace(/_/g, ' ')}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] font-mono uppercase text-[#7c8594]">Character Motivation</div>
                <p className="text-xs text-[#ccd2dc] leading-relaxed">{result.characterMotivation}</p>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] font-mono uppercase text-[#7c8594]">Concise speechMetadata.style</div>
                <div className="p-2.5 bg-[#0b0c0e] border border-[#22262e] rounded-xs font-mono text-[11px] text-[#aeb8c7]">
                  {result.conciseSpeechStyle}
                </div>
              </div>

              {result.segmentProgression && result.segmentProgression.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-[#7c8594]">
                      Emotional Progression Beats ({result.segmentProgression.length})
                    </span>
                    <button
                      onClick={() => onGenerateSceneSegmentsFromBeats(result)}
                      className="text-[11px] text-[#5d87b8] hover:text-[#86b1e3] cursor-pointer"
                    >
                      Send Beats to Scene Studio →
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {result.segmentProgression.map((beat, idx) => (
                      <div
                        key={idx}
                        className="p-2 bg-[#0d0f13] border border-[#20252f] rounded-xs text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-mono text-[11px] text-[#c89b3c] mr-2">0{idx + 1}</span>
                          <span className="text-white font-medium">{beat.phase}:</span>{' '}
                          <span className="text-[#b0b8c5]">{beat.directionNote}</span>
                        </div>
                        <span className="font-mono text-[10px] text-[#7c8594]">
                          {beat.emotion} · {beat.physicalState}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.realismWarnings && result.realismWarnings.length > 0 && (
                <div className="p-2.5 bg-[#1b1611] border border-[#473522] rounded-xs space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#d8b35e]">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Realism &amp; Restraint Guardrails</span>
                  </div>
                  <ul className="text-[11px] text-[#c9b389] list-disc pl-4 space-y-0.5">
                    {result.realismWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
