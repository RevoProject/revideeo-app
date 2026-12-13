import { animateClip } from './keyframes.js';
import { useRef, useEffect, forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import type { NativePlayerProps, NativePlayerHandle, PlayerClip, OutgoingTransition } from './types.js';
import { ClipRenderer } from './ClipRenderer.js';
import { trackGain } from './audio/mixer.js';
import { previewMixer } from './audio/previewMixer.js';

const PREWARM_FRAMES = 30;
const REPORT_INTERVAL_MS = 60;

const groupByTrack = (clips: readonly PlayerClip[]): Map<number, PlayerClip[]> => {
  const grouped = new Map<number, PlayerClip[]>();
  for (const clip of clips) {
    const existing = grouped.get(clip.trackIndex);
    if (existing) {
      existing.push(clip);
    } else {
      grouped.set(clip.trackIndex, [clip as PlayerClip]);
    }
  }
  for (const [, trackClips] of grouped) {
    trackClips.sort((a, b) => a.offsetInTimeline - b.offsetInTimeline);
  }
  return grouped;
};

function getMountedClipIds(clips: readonly PlayerClip[], displayFrame: number): Set<string> {
  const mounted = new Set<string>();
  for (const clip of clips) {
    const end = clip.offsetInTimeline + clip.durationInFrames;
    const isActive = displayFrame >= clip.offsetInTimeline && displayFrame < end;
    const isPrewarm = displayFrame >= clip.offsetInTimeline - PREWARM_FRAMES && displayFrame < clip.offsetInTimeline;
    if (isActive || isPrewarm) {
      mounted.add(clip.id);
    }
  }
  return mounted;
}

export const NativePlayer = forwardRef<NativePlayerHandle, NativePlayerProps>(
  (
    {
      clips,
      trackSettings,
      masterVolume = 1,
      compositionWidth,
      compositionHeight,
      durationInFrames,
      fps,
      currentFrame,
      onFrameChange,
      onPlayStateChange,
      style,
    },
    ref,
  ) => {
    const [playing, setPlaying] = useState(false);
    const playingRef = useRef(false);
    const rafRef = useRef(0);
    const lastTimeRef = useRef(0);
    const frameRef = useRef(currentFrame);
    const [displayFrame, setDisplayFrame] = useState(currentFrame);
    const [seekVersion, setSeekVersion] = useState(0);

    if (!playingRef.current) {
      frameRef.current = currentFrame;
    }

    useEffect(() => {
      previewMixer.update(trackSettings, masterVolume);
    }, [trackSettings, masterVolume]);

    const tracks = useMemo(() => groupByTrack(clips), [clips]);
    const mountedClipIds = useMemo(() => getMountedClipIds(clips, displayFrame), [clips, displayFrame]);

    const isPortrait = compositionHeight > compositionWidth;
    const clipScale = isPortrait ? 1.2 : 1.15;

    const updateDOM = (frame: number, total: number) => {
      const seekbar = document.querySelector<HTMLInputElement>('[data-testid="timeline-seekbar"]');
      if (seekbar) seekbar.value = String(frame);
      for (const playhead of document.querySelectorAll<HTMLElement>('[data-testid="timeline-playhead"], [data-testid="timeline-playhead-handle"]')) {
        playhead.style.left = `${(frame / total) * 100}%`;
      }
      const frameLabel = document.querySelector<HTMLSpanElement>('[data-testid="timeline-frame-label"]');
      if (frameLabel) frameLabel.textContent = String(frame);
    };

    useEffect(() => {
      if (!playing) {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        return;
      }

      lastTimeRef.current = performance.now();
      let shownFrame = Math.floor(frameRef.current);
      let reportedAt = 0;

      const loop = () => {
        if (!playingRef.current) return;
        const now = performance.now();
        const delta = now - lastTimeRef.current;
        lastTimeRef.current = now;
        const framesElapsed = (delta / 1000) * fps;
        const next = frameRef.current + framesElapsed;

        if (next >= durationInFrames) {
          playingRef.current = false;
          setPlaying(false);
          frameRef.current = durationInFrames;
          setDisplayFrame(durationInFrames);
          updateDOM(durationInFrames, durationInFrames);
          onFrameChange(durationInFrames);
          onPlayStateChange(false);
          return;
        }

        const newFrame = Math.floor(next);
        frameRef.current = next;

        // Screens refresh more often than the film changes: touch the page only for a new frame.
        if (newFrame !== shownFrame) {
          shownFrame = newFrame;
          updateDOM(newFrame, durationInFrames);
          setDisplayFrame(newFrame);
          // The rest of the editor re-renders as a whole, so it follows less often.
          if (now - reportedAt >= REPORT_INTERVAL_MS) {
            reportedAt = now;
            onFrameChange(newFrame);
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(rafRef.current);
    }, [playing, fps, durationInFrames, onFrameChange, onPlayStateChange]);

    useImperativeHandle(
      ref,
      () => ({
        toggle() {
          if (playingRef.current) {
            playingRef.current = false;
            setPlaying(false);
            const f = Math.round(frameRef.current);
            setDisplayFrame(f);
            updateDOM(f, durationInFrames);
            onFrameChange(f);
            onPlayStateChange(false);
          } else {
            previewMixer.resume();
            playingRef.current = true;
            setPlaying(true);
            lastTimeRef.current = performance.now();
            onPlayStateChange(true);
          }
        },
        seekTo(frame: number) {
          const clamped = Math.max(0, Math.min(frame, durationInFrames));
          frameRef.current = clamped;
          setDisplayFrame(clamped);
          setSeekVersion((v) => v + 1);
          updateDOM(clamped, durationInFrames);
          onFrameChange(clamped);
        },
        getCurrentFrame() {
          return Math.round(frameRef.current);
        },
        isPlaying() {
          return playingRef.current;
        },
      }),
      [durationInFrames, onFrameChange, onPlayStateChange],
    );

    const sortedEntries = useMemo(
      () => [...tracks.entries()].sort(([a], [b]) => a - b),
      [tracks],
    );

    if (clips.length === 0) {
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            backgroundColor: '#000',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            position: 'relative',
            overflow: 'hidden',
            ...style,
          }}
        >
          <p
            className={`${isPortrait ? 'text-3xl' : 'text-lg'} font-bold text-gray-500`}
          >
            Brak mediów
          </p>
        </div>
      );
    }

    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: '#000',
          position: 'relative',
          overflow: 'hidden',
          containerType: 'size',
          ...style,
        }}
      >
        {sortedEntries.map(([trackIndex, trackClips]) => {
          const track = trackSettings[trackIndex];
          const hidden = track?.hidden ?? false;
          return (
            <div
              key={trackIndex}
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: trackIndex,
                ['--px' as string]: `calc(100cqw / ${compositionWidth})`,
                opacity: hidden ? 0 : 1,
                pointerEvents: hidden ? 'none' : undefined,
              }}
            >
              {trackClips.map((clip, index) => {
                const isMounted = mountedClipIds.has(clip.id);
                if (!isMounted) return null;

                const isActive =
                  displayFrame >= clip.offsetInTimeline &&
                  displayFrame < clip.offsetInTimeline + clip.durationInFrames;

                const next = trackClips[index + 1];
                const shown = animateClip(clip, displayFrame - clip.offsetInTimeline);
                const outgoing: OutgoingTransition | undefined =
                  next &&
                  next.offsetInTimeline < clip.offsetInTimeline + clip.durationInFrames
                    ? {
                        transitionIn: next.transitionIn,
                        durationInFrames: next.transitionDurationInFrames,
                      }
                    : undefined;

                const isMedia = clip.type !== 'text' && clip.type !== 'audio';
                const scaledClip: PlayerClip = isMedia
                  ? { ...shown, scale: (shown.scale ?? 1) * clipScale }
                  : shown;

                const localFrame = displayFrame - clip.offsetInTimeline;

                return (
                  <div
                    key={clip.id}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      // A layer smaller than the frame is placed around its centre, as in the export.
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: isActive ? 1 : 0,
                      pointerEvents: 'none',
                    }}
                  >
                    <ClipRenderer
                      clip={scaledClip}
                      outgoing={outgoing}
                      muted={trackGain(trackSettings, trackIndex) === 0}
                      frame={localFrame}
                      playing={isActive && playingRef.current}
                      fps={fps}
                      seekVersion={seekVersion}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    );
  },
);

NativePlayer.displayName = 'NativePlayer';
