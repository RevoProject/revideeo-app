import { useRef, useEffect, useMemo } from 'react';
import type { PlayerClip, OutgoingTransition } from './types.js';
import { computeClipStyle } from './clipStyle.js';
import { mediaRegistry } from './mediaRegistry.js';
import { previewMixer, type PreviewChannel } from './audio/previewMixer.js';
import { EffectCanvas } from './EffectCanvas.js';
import { activeEffects } from './effects/registry.js';

interface ClipRendererProps {
  clip: PlayerClip;
  outgoing?: OutgoingTransition;
  muted: boolean;
  frame: number;
  playing: boolean;
  fps: number;
  seekVersion: number;
}

export const ClipRenderer = ({ clip, outgoing, muted, frame, playing, fps, seekVersion }: ClipRendererProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const channelRef = useRef<PreviewChannel | null>(null);
  const seekGenerationRef = useRef(0);
  const lastSyncedGenerationRef = useRef(-1);

  useEffect(() => {
    if (clip.type !== 'video') return;
    const el = videoRef.current;
    if (!el) return;
    mediaRegistry.register(clip.id, el);
    return () => { mediaRegistry.unregister(clip.id); };
  }, [clip.id, clip.type]);

  // Sound goes through the mixer, which is where the track's level, balance and EQ apply.
  useEffect(() => {
    const element = videoRef.current ?? audioRef.current;
    if (!element) return;
    const channel = previewMixer.attach(element, clip.trackIndex);
    channelRef.current = channel;
    return () => {
      channel?.detach();
      channelRef.current = null;
    };
  }, [clip.id, clip.type, clip.url, clip.trackIndex]);

  const imgCallbackRef = (el: HTMLImageElement | null) => {
    imageRef.current = el;
    if (clip.type !== 'image') return;
    if (el) {
      mediaRegistry.register(clip.id, el);
    } else {
      mediaRegistry.unregister(clip.id);
    }
  };

  const style = useMemo(() => computeClipStyle(clip, outgoing, frame, 'var(--px, 1px)'), [clip, outgoing, frame]);

  const audioFadeIn = clip.audioFadeInFrames
    ? Math.min(1, frame / clip.audioFadeInFrames)
    : 1;
  const audioFadeOut = clip.audioFadeOutFrames
    ? Math.min(1, (clip.durationInFrames - frame) / clip.audioFadeOutFrames)
    : 1;
  const volume = muted ? 0 : (clip.volume ?? 1) * audioFadeIn * audioFadeOut;

  const desiredTime = (clip.startFrame + frame) / fps;

  useEffect(() => {
    const element = videoRef.current ?? audioRef.current;
    if (!element) return;
    if (channelRef.current) {
      channelRef.current.setGain(volume);
      return;
    }
    element.volume = Math.max(0, Math.min(1, volume));
    element.muted = volume === 0;
  }, [volume, clip.url, clip.trackIndex]);

  useEffect(() => {
    seekGenerationRef.current += 1;
  }, [clip.startFrame, clip.url, seekVersion]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const rate = clip.playbackRate ?? 1;
    if (el.playbackRate !== rate) {
      el.playbackRate = rate;
    }

    const needsSync = lastSyncedGenerationRef.current !== seekGenerationRef.current;

    if (playing) {
      if (needsSync) {
        el.currentTime = desiredTime;
        lastSyncedGenerationRef.current = seekGenerationRef.current;
      }
      el.play().catch(() => {});
    } else {
      el.pause();
      el.currentTime = desiredTime;
      lastSyncedGenerationRef.current = seekGenerationRef.current;
    }
  }, [playing, desiredTime, clip.playbackRate]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const rate = clip.playbackRate ?? 1;
    if (el.playbackRate !== rate) el.playbackRate = rate;
    if (playing) {
      if (Math.abs(el.currentTime - desiredTime) > 0.5) {
        el.currentTime = desiredTime;
      }
      el.play().catch(() => {});
    } else {
      el.pause();
      el.currentTime = desiredTime;
    }
  }, [playing, desiredTime, clip.playbackRate]);

  if (clip.type === 'text') {
    return (
      <div
        style={{
          ...style,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            clip.textAlign === 'left'
              ? 'flex-start'
              : clip.textAlign === 'right'
                ? 'flex-end'
                : 'center',
          color: clip.textColor ?? '#ffffff',
          fontFamily: clip.fontFamily ?? 'Inter, sans-serif',
          // Composition pixels, so that the preview shows the size the export will have.
          fontSize: `calc(var(--px, 1px) * ${clip.fontSize ?? 64})`,
          fontWeight: clip.fontWeight ?? 600,
          textAlign: clip.textAlign ?? 'center',
          backgroundColor: clip.textBackground ?? 'transparent',
          whiteSpace: 'pre-wrap',
          lineHeight: 1.1,
          padding: '0 calc(var(--px, 1px) * 12)',
          // Half of a stroke lies under the letters, so twice the wanted width shows as that width.
          WebkitTextStroke: clip.textStrokeWidth ? `calc(var(--px, 1px) * ${clip.textStrokeWidth * 2}) ${clip.textStrokeColor ?? '#000000'}` : undefined,
          paintOrder: 'stroke fill',
          pointerEvents: 'none',
        }}
      >
        {clip.text ?? 'Tekst'}
      </div>
    );
  }

  // With effects, the element only supplies pictures and the canvas on top of it is shown.
  const effects = activeEffects(clip.effects);
  const stacked: React.CSSProperties = { ...(style as React.CSSProperties), position: 'absolute', inset: 0, margin: 'auto' };
  const mediaStyle: React.CSSProperties = effects.length > 0 ? { ...stacked, opacity: 0 } : (style as React.CSSProperties);

  if (clip.type === 'image') {
    return (
      <>
        <img ref={imgCallbackRef} src={clip.url ?? ''} style={mediaStyle} alt="" />
        {effects.length > 0 && <EffectCanvas mediaRef={imageRef} effects={effects} time={frame / fps} style={stacked} />}
      </>
    );
  }

  if (clip.type === 'audio') {
    return (
      <audio ref={audioRef} src={clip.url} loop={false} style={{ display: 'none' }} />
    );
  }

  if (!clip.url) {
    return <div style={{ width: '100%', height: '100%', backgroundColor: '#111' }} />;
  }

  return (
    <>
      <video
        ref={videoRef}
        src={clip.url}
        loop={false}
        style={mediaStyle}
        preload="auto"
      />
      {effects.length > 0 && <EffectCanvas mediaRef={videoRef} effects={effects} time={frame / fps} style={stacked} />}
    </>
  );
};
