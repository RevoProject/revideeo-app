/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NativePlayerHandle } from '@revideeo/player';
import { ArrowRightLeft } from 'lucide-react';
import type { StoredClip, TimelineMarker, TrackSettings } from '../../types';
import { keyframeFrames } from '@revideeo/player';
import { RangeInput } from '../../components/shared/RangeInput';
import { useTranslation } from '../../i18n';
import { getMaxTracks } from '../../capabilities';
import { TimelineControls } from './components/TimelineControls';
import { TimelineRuler } from './components/TimelineRuler';
import { TimelineClip } from './components/TimelineClip';
import { TrackHeader } from './components/TrackHeader';
import { useTimelineZoom } from './hooks/useTimelineZoom';
import type { TimelineDrag } from './utils/timelineInteraction';
import { shouldFollowPlayhead } from './utils/timelineGeometry';
import type { NewTrackPosition } from './utils/timelineMutations';

export interface TimelineAsset {
  sourceId: string;
  name: string;
  durationInFrames: number;
  thumbnails?: string[];
  waveform?: number[];
}

const ROW_H = 88;
const COMPACT_ROW_H = 60;
const MOBILE_ROW_H = 64;
const MOBILE_COMPACT_ROW_H = 48;
const TRACK_GAP = 8;
const MIN_TRANSITION_DURATION = 5;
const MAX_TRANSITION_DURATION = 30;

const TRANSITION_NAMES: Record<string, string> = {
  fade: 'Fade', slide: 'Slide', wipe: 'Wipe', push: 'Push', 'cross-zoom': 'CrossZoom', 'dreamy-zoom': 'DreamZoom', 'linear-blur': 'Blur', 'film-burn': 'FilmBurn',
};

// Only clips from a single track can move to a new one together.
const canMoveToNewTrack = (drag: TimelineDrag): boolean => drag.kind === 'clip' && new Set(drag.originals.map((original) => original.track)).size === 1;

const groupByTrack = (clips: StoredClip[]): Map<number, StoredClip[]> => {
  const grouped = new Map<number, StoredClip[]>();
  for (const clip of clips) {
    const track = grouped.get(clip.trackIndex);
    if (track) track.push(clip);
    else grouped.set(clip.trackIndex, [clip]);
  }
  grouped.forEach((trackClips) => trackClips.sort((a, b) => a.offsetInTimeline - b.offsetInTimeline));
  return grouped;
};

interface ClipActions {
  contextMenu: (event: React.MouseEvent, clip: StoredClip) => void;
  doubleClick: (event: React.MouseEvent, clip: StoredClip) => void;
  pointerDown: (event: React.PointerEvent, clip: StoredClip) => void;
  trim: (event: React.PointerEvent, clip: StoredClip, kind: 'trim-left' | 'trim-right', sourceDuration: number) => void;
  transitionPointerDown: (event: React.PointerEvent, next: StoredClip) => void;
  transitionDoubleClick: (event: React.MouseEvent, next: StoredClip) => void;
  transitionContextMenu: (event: React.MouseEvent, next: StoredClip) => void;
}

interface TrackClipsProps {
  clips: StoredClip[];
  assetsById: ReadonlyMap<string, TimelineAsset>;
  selectedClipIds: string[];
  locked: boolean;
  touch: boolean;
  totalFrames: number;
  areaWidth: number;
  withTransitionMenu: boolean;
  actions: ClipActions;
}

const NO_CLIPS: StoredClip[] = [];

// The clips of one track. Memoised: the playhead moves 30 times a second, the clips do not.
const TrackClips = memo(({ clips, assetsById, selectedClipIds, locked, touch, totalFrames, areaWidth, withTransitionMenu, actions }: TrackClipsProps) => {
  const { t } = useTranslation();
  const pct = (value: number) => `${(value / totalFrames) * 100}%`;
  const selected = new Set(selectedClipIds);
  return clips.map((clip, index) => {
    const next = clips[index + 1];
    const transition = next && next.transitionIn !== 'none' ? next : undefined;
    const asset = assetsById.get(clip.sourceId);
    const sourceDuration = asset?.durationInFrames ?? clip.startFrame + clip.durationInFrames;
    return (
      <TimelineClip
        key={clip.id}
        clip={clip}
        index={index}
        assetName={asset?.name ?? t('media.videoDefault')}
        thumbnails={asset?.thumbnails ?? []}
        showName={areaWidth > 0 && (clip.durationInFrames / totalFrames) * areaWidth > 56}
        trimStart={asset ? Math.max(0, Math.min(1, clip.startFrame / asset.durationInFrames)) : 0}
        trimEnd={asset ? Math.max(0.001, Math.min(1, (clip.startFrame + clip.durationInFrames) / asset.durationInFrames)) : 1}
        isSelected={selected.has(clip.id)}
        locked={locked}
        touch={touch}
        hasTransition={Boolean(transition)}
        left={pct(clip.offsetInTimeline)}
        width={pct(clip.durationInFrames)}
        transitionLeft={pct(clip.offsetInTimeline + clip.durationInFrames - (transition?.transitionDurationInFrames ?? 0))}
        transitionWidth={pct(transition?.transitionDurationInFrames ?? 0)}
        transitionType={transition?.transitionIn}
        transitionTitle={transition ? t('timeline.transitionHint', { name: TRANSITION_NAMES[transition.transitionIn] ?? '', frames: transition.transitionDurationInFrames }) : ''}
        transitionLabel={transition ? `${TRANSITION_NAMES[transition.transitionIn]} ${transition.transitionDurationInFrames} ${t('timeline.framesShort')}` : undefined}
        onContextMenu={(event) => actions.contextMenu(event, clip)}
        onDoubleClick={(event) => actions.doubleClick(event, clip)}
        onPointerDown={(event) => actions.pointerDown(event, clip)}
        onClick={(event) => event.stopPropagation()}
        onTrimLeftPointerDown={(event) => actions.trim(event, clip, 'trim-left', sourceDuration)}
        onTrimRightPointerDown={(event) => actions.trim(event, clip, 'trim-right', sourceDuration)}
        onTransitionPointerDown={(event) => { if (transition) actions.transitionPointerDown(event, transition); }}
        onTransitionDoubleClick={(event) => { if (transition) actions.transitionDoubleClick(event, transition); }}
        onTransitionContextMenu={withTransitionMenu && transition ? (event) => actions.transitionContextMenu(event, transition) : undefined}
        keyframes={clip.keyframes ? keyframeFrames(clip).map((local) => (local / clip.durationInFrames) * 100) : undefined}
      />
    );
  });
});

interface TimelineProps {
  clips: StoredClip[];
  markers: TimelineMarker[];
  assets: TimelineAsset[];
  totalFrames: number;
  currentFrame: number;
  fps: number;
  selectedClipIds: string[];
  selectedTrack: number;
  trackCount: number;
  trackSettings: TrackSettings[];
  playerRef: React.RefObject<NativePlayerHandle | null>;
  isPlaying: boolean;
  onSeek: (frame: number) => void;
  onSelectClip: (id: string, additive?: boolean) => void;
  onSelectClips: (ids: string[]) => void;
  onSelectTrack: (track: number) => void;
  onSplit: () => void;
  onQuickTransition: () => void;
  onAddTrack: () => void;
  onBeginEdit: () => void;
  onUpdateClipFromDrag: (id: string, patch: Partial<StoredClip>) => void;
  onTransitionResize: (id: string, frames: number) => void;
  onTransitionDrop: (id: string, frame: number) => void;
  onSelectTransition: (clipId: string, trackIndex: number) => void;
  onMediaDrop: (sourceId: string, trackIndex: number, frame: number) => void;
  onMediaDropOnNewTrack: (sourceId: string, position: NewTrackPosition, frame: number) => void;
  // Returns false when no track could be added.
  onClipsDropOnNewTrack: (ids: string[], position: NewTrackPosition) => boolean;
  onToggleTrackSetting: (trackIndex: number, key: keyof TrackSettings) => void;
  onRenameTrack: (trackIndex: number, name: string) => void;
  onContextMenuClip: (event: React.MouseEvent, clipId: string) => void;
  onContextMenuTrack: (event: React.MouseEvent, trackIndex: number) => void;
  onContextMenuEmpty: (event: React.MouseEvent, trackIndex: number) => void;
  onContextMenuTransition?: (event: React.MouseEvent, clipId: string, trackIndex: number) => void;
  onClearSelection: () => void;
  onOpenProperties: () => void;
  onOpenTransitions: () => void;
  onClipDragEnd?: (id: string) => void;
  height?: number;
  mobile?: boolean;
}

/** How close to a side of the timeline a dragged playhead starts to scroll it, and how fast. */
const EDGE_PX = 24;
const EDGE_STEP_PX = 10;
/** A finger that moved less than this tapped. */
const TAP_SLOP_PX = 8;
/** Empty time after the last clip on a phone, so that its end can be grabbed and pulled further. */
const TOUCH_TAIL = 1.2;
/** Room before frame 0 on a phone, for the trim handle of a clip that starts there. */
const TOUCH_LEAD_PX = 24;

export const Timeline = ({
  clips, markers, assets, totalFrames: endFrame, currentFrame, fps, selectedClipIds, selectedTrack, trackCount, trackSettings,
  playerRef, isPlaying, onSeek, onSelectClip, onSelectClips, onSelectTrack, onSplit, onQuickTransition, onAddTrack,
  onBeginEdit, onUpdateClipFromDrag, onTransitionResize, onTransitionDrop, onSelectTransition, onMediaDrop, onMediaDropOnNewTrack, onClipsDropOnNewTrack,
  onToggleTrackSetting, onRenameTrack, onContextMenuClip, onContextMenuTrack, onContextMenuEmpty, onContextMenuTransition, onClearSelection,
  onOpenProperties, onOpenTransitions, onClipDragEnd, height, mobile = false,
}: TimelineProps) => {
  const { t } = useTranslation();
  const areaRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<TimelineDrag | null>(null);
  const pinchingRef = useRef(false);
  const tapRef = useRef<{ x: number; y: number } | null>(null);
  // The scale stays as it was while a clip is trimmed, or its edge would run away from the finger.
  const [heldFrames, setHeldFrames] = useState<number | null>(null);
  const trimRef = useRef({ framesPerPixel: 0, scrollLeft: 0 });
  // What the timeline spans. Everything that turns pixels into frames uses this.
  const totalFrames = mobile ? Math.max(endFrame, heldFrames ?? Math.ceil(endFrame * TOUCH_TAIL)) : endFrame;
  const pinchRef = useRef<{ startDist: number; startZoom: number; startAreaWidth: number; playheadViewportX: number } | null>(null);
  const pendingScrollRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const [dropZone, setDropZone] = useState<NewTrackPosition | null>(null);
  const zoomRef = useRef(1);
  const previousFollowStateRef = useRef<{ frame: number; zoom: number } | null>(null);
  const MIN_ZOOM = mobile ? 0.125 : 0.25;
  const { zoom: timelineZoom, setZoom } = useTimelineZoom(MIN_ZOOM);
  zoomRef.current = timelineZoom;
  const [areaWidth, setAreaWidth] = useState(0);
  const [selectionBox, setSelectionBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [transitionDragLabel, setTransitionDragLabel] = useState<{ x: number; y: number; td: number } | null>(null);
  const [snapGuideFrame, setSnapGuideFrame] = useState<number | null>(null);
  const trackClips = useMemo(() => groupByTrack(clips), [clips]);
  // Render the highest layer at the top while keeping Track 1 at the bottom.
  const tracks = useMemo(() => Array.from({ length: trackCount }, (_, index) => trackCount - 1 - index), [trackCount]);
  const assetsById = useMemo(() => new Map(assets.map((asset) => [asset.sourceId, asset])), [assets]);
  const defaultRowHeight = mobile ? MOBILE_ROW_H : ROW_H;
  const compactRowHeight = mobile ? MOBILE_COMPACT_ROW_H : COMPACT_ROW_H;
  const trackLayouts = useMemo(() => {
    let top = 0;
    return tracks.map((trackIndex) => {
      const clipsOnTrack = trackClips.get(trackIndex) ?? [];
      const hasClips = clipsOnTrack.length > 0;
      const hasVisualMedia = clipsOnTrack.some((clip) => clip.type === 'video' || clip.type === 'image' || clip.type === undefined);
      const isCollapsed = trackSettings[trackIndex]?.collapsed;
      const rowHeight = isCollapsed ? 40 : hasClips && !hasVisualMedia ? compactRowHeight : defaultRowHeight;
      const layout = { trackIndex, top, height: rowHeight };
      top += rowHeight + TRACK_GAP;
      return layout;
    });
  }, [compactRowHeight, defaultRowHeight, trackClips, trackSettings, tracks]);
  const totalTrackHeight = useMemo(() => {
    if (trackLayouts.length === 0) return 0;
    const lastLayout = trackLayouts[trackLayouts.length - 1];
    return lastLayout.top + lastLayout.height;
  }, [trackLayouts]);
  const pct = useCallback((value: number) => `${(value / totalFrames) * 100}%`, [totalFrames]);
  const getTrackAtY = useCallback((y: number) => {
    const clampedY = Math.max(0, Math.min(totalTrackHeight, y));
    for (const layout of trackLayouts) {
      if (clampedY < layout.top + layout.height + TRACK_GAP) return layout.trackIndex;
    }
    return trackLayouts[trackLayouts.length - 1]?.trackIndex ?? 0;
  }, [totalTrackHeight, trackLayouts]);

  // The ruler above the tracks and the empty space below them stand for a new track.
  const newTrackZoneAt = useCallback((clientX: number, clientY: number): NewTrackPosition | null => {
    const scroll = scrollRef.current?.getBoundingClientRect();
    const ruler = rulerRef.current?.getBoundingClientRect();
    const area = areaRef.current?.getBoundingClientRect();
    if (!scroll || !ruler || !area) return null;
    if (clientX < scroll.left || clientX > scroll.right || clientY < scroll.top || clientY > scroll.bottom) return null;
    if (clientY < ruler.bottom) return 'top';
    return clientY > area.top + totalTrackHeight ? 'bottom' : null;
  }, [totalTrackHeight]);
  const seekFromEvent = (event: React.MouseEvent<HTMLElement> | React.PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(endFrame, Math.round(((event.clientX - rect.left) / rect.width) * totalFrames))));
  };
  const seekFromClientX = useCallback((clientX: number) => {
    const area = areaRef.current;
    if (!area) return;
    const rect = area.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(endFrame, Math.round(((clientX - rect.left) / rect.width) * totalFrames))));
  }, [endFrame, onSeek, totalFrames]);
  const beginPlayheadDrag = (event: React.PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    dragRef.current = { kind: 'playhead', startX: event.clientX, moved: false };
    seekFromClientX(event.clientX);
  };
  const fitZoom = useCallback(() => {
    setZoom(1);
    if (scrollRef.current) scrollRef.current.scrollLeft = 0;
  }, [setZoom]);
  const getSnapFrame = useCallback((clipId: string, targetTrack: number, proposedOffset: number) => {
    const movingIds = new Set((dragRef.current?.kind === 'clip' ? dragRef.current.clipIds : [clipId]));
    const candidates = clips
      .filter((clip) => clip.trackIndex === targetTrack && !movingIds.has(clip.id))
      .flatMap((clip) => [clip.offsetInTimeline, clip.offsetInTimeline + clip.durationInFrames, currentFrame]);
    let best: number | null = null;
    let bestDistance = 12;
    for (const candidate of candidates) {
      const distance = Math.abs(candidate - proposedOffset);
      if (distance <= bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
    return best;
  }, [clips, currentFrame]);

  const beginMarquee = (event: React.PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    if (mobile) {
      // Decided when the finger lifts: a swipe scrolls the timeline and must leave the playhead alone.
      tapRef.current = { x: event.clientX, y: event.clientY };
      return;
    }
    onSelectClips([]);
    dragRef.current = { kind: 'marquee', startX: event.clientX, startY: event.clientY, moved: false };
    setSelectionBox(null);
    seekFromEvent(event);
  };

  const endTap = (event: React.PointerEvent<HTMLElement>) => {
    const tap = tapRef.current;
    tapRef.current = null;
    if (!tap || pinchingRef.current || Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > TAP_SLOP_PX) return;
    seekFromEvent(event);
    onClearSelection();
  };

  useEffect(() => {
    const node = areaRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setAreaWidth(node.clientWidth));
    observer.observe(node);
    setAreaWidth(node.clientWidth);
    return () => observer.disconnect();
  }, []);

  const pinchDistance = (event: React.TouchEvent) => {
    const [a, b] = [event.touches[0], event.touches[1]];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };

  const onTouchStart = (event: React.TouchEvent) => {
    if (event.touches.length !== 2) return;
    const container = scrollRef.current;
    const area = areaRef.current;
    if (!container || !area) return;
    const parentWidth = (area.parentElement?.clientWidth ?? area.clientWidth) - TOUCH_LEAD_PX;
    const areaWidthFor = (z: number) => Math.max(parentWidth, z * parentWidth);
    const startAreaWidth = areaWidthFor(zoomRef.current);
    const playheadContentX = (currentFrame / totalFrames) * startAreaWidth;
    const playheadViewportX = playheadContentX - container.scrollLeft;
    pinchingRef.current = true;
    pinchRef.current = {
      startDist: pinchDistance(event),
      startZoom: zoomRef.current,
      startAreaWidth,
      playheadViewportX,
    };
    dragRef.current = null;
    setSelectionBox(null);
  };

  const onTouchMove = (event: React.TouchEvent) => {
    if (!pinchingRef.current || !pinchRef.current || event.touches.length !== 2) return;
    event.preventDefault();
    const ratio = pinchDistance(event) / (pinchRef.current.startDist || 1);
    const newZoom = Math.max(MIN_ZOOM, Math.min(4, pinchRef.current.startZoom * ratio));
    setZoom(newZoom);
    const parentWidth = (areaRef.current?.parentElement?.clientWidth ?? areaRef.current?.clientWidth ?? 1) - TOUCH_LEAD_PX;
    const newAreaWidth = Math.max(parentWidth, newZoom * parentWidth);
    pendingScrollRef.current = (currentFrame / totalFrames) * newAreaWidth - pinchRef.current.playheadViewportX;
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    if (event.touches.length < 2) {
      pinchingRef.current = false;
      pinchRef.current = null;
    }
  };

  useLayoutEffect(() => {
    if (pinchingRef.current && pendingScrollRef.current !== null && scrollRef.current) {
      scrollRef.current.scrollLeft = pendingScrollRef.current;
      pendingScrollRef.current = null;
    }
  }, [timelineZoom]);

  useLayoutEffect(() => {
    const shouldFollow = shouldFollowPlayhead(previousFollowStateRef.current, currentFrame, timelineZoom);
    previousFollowStateRef.current = { frame: currentFrame, zoom: timelineZoom };
    // While the playhead is dragged the view must not run away from the finger.
    if (!shouldFollow || dragRef.current?.kind === 'playhead') return;
    const scroll = scrollRef.current;
    const area = areaRef.current;
    if (!scroll || !area || totalFrames <= 0) return;
    const scrollRect = scroll.getBoundingClientRect();
    const areaRect = area.getBoundingClientRect();
    const areaStartX = areaRect.left - scrollRect.left + scroll.scrollLeft;
    const playheadX = areaStartX + (currentFrame / totalFrames) * area.scrollWidth;
    const margin = scroll.clientWidth * 0.2;
    const leftEdge = scroll.scrollLeft + margin;
    const rightEdge = scroll.scrollLeft + scroll.clientWidth - margin;
    if (playheadX < leftEdge) scroll.scrollLeft = Math.max(0, playheadX - scroll.clientWidth * 0.3);
    else if (playheadX > rightEdge) scroll.scrollLeft = Math.min(Math.max(0, scroll.scrollWidth - scroll.clientWidth), playheadX - scroll.clientWidth * 0.7);
  }, [currentFrame, timelineZoom, totalFrames]);

  // At the sides the timeline moves along, so that the rest of it can be reached.
  const scrollAtEdge = useCallback((clientX: number) => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const view = scroll.getBoundingClientRect();
    if (clientX > view.right - EDGE_PX) scroll.scrollLeft += EDGE_STEP_PX;
    else if (clientX < view.left + EDGE_PX) scroll.scrollLeft -= EDGE_STEP_PX;
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const area = areaRef.current;
      if (!drag || !area || pinchingRef.current) return;
      const rect = area.getBoundingClientRect();
      const framesPerPixel = totalFrames / areaWidth;
      const dx = event.clientX - drag.startX;
      if (drag.kind === 'marquee') {
        drag.moved = true;
        const startX = drag.startX - rect.left;
        const startY = drag.startY - rect.top;
        const currentX = event.clientX - rect.left;
        const currentY = event.clientY - rect.top;
        const left = Math.max(0, Math.min(startX, currentX));
        const top = Math.max(0, Math.min(startY, currentY));
        const right = Math.min(rect.width, Math.max(startX, currentX));
        const bottom = Math.min(rect.height, Math.max(startY, currentY));
        setSelectionBox({ left, top, width: right - left, height: bottom - top });
        const minFrame = Math.round((left / rect.width) * totalFrames);
        const maxFrame = Math.round((right / rect.width) * totalFrames);
        const selectedTracks = trackLayouts
          .filter((layout) => bottom > layout.top && top < layout.top + layout.height)
          .map((layout) => layout.trackIndex);
        onSelectClips(clips.filter((clip) => selectedTracks.includes(clip.trackIndex) && clip.offsetInTimeline < maxFrame && clip.offsetInTimeline + clip.durationInFrames > minFrame).map((clip) => clip.id));
        return;
      }
      if (drag.kind === 'clip') {
        if (!drag.moved) { drag.moved = true; onBeginEdit(); }
        setDropZone(canMoveToNewTrack(drag) ? newTrackZoneAt(event.clientX, event.clientY) : null);
        const newTrack = getTrackAtY(event.clientY - rect.top);
        const trackDelta = newTrack - drag.originalTrack;
        drag.originals.forEach((original, index) => {
          const targetTrack = Math.max(0, Math.min(trackCount - 1, original.track + trackDelta));
          const proposedOffset = Math.max(0, Math.round(original.offset + dx * framesPerPixel));
          const snappedOffset = index === 0 ? getSnapFrame(original.id, targetTrack, proposedOffset) ?? proposedOffset : proposedOffset;
          if (index === 0) setSnapGuideFrame(snappedOffset !== proposedOffset ? snappedOffset : null);
          onUpdateClipFromDrag(original.id, { offsetInTimeline: snappedOffset, trackIndex: targetTrack });
        });
      } else if (drag.kind === 'transition') {
        if (!drag.moved) { drag.moved = true; onBeginEdit(); }
        const td = Math.max(MIN_TRANSITION_DURATION, Math.min(MAX_TRANSITION_DURATION, Math.round(drag.originalTd + dx * framesPerPixel)));
        onTransitionResize(drag.clipId, td);
        setTransitionDragLabel({ x: event.clientX, y: event.clientY, td });
      } else if (drag.kind === 'playhead') {
        drag.moved = true;
        scrollAtEdge(event.clientX);
        seekFromClientX(event.clientX);
      } else if (drag.kind === 'fade-in' || drag.kind === 'fade-out' || drag.kind === 'audio-fade-in' || drag.kind === 'audio-fade-out') {
        if (!drag.moved) { drag.moved = true; onBeginEdit(); }
        const fadeFrames = Math.max(0, Math.min(300, Math.round(drag.originalFrames + dx * framesPerPixel)));
        if (drag.kind === 'fade-in') onUpdateClipFromDrag(drag.clipId, { fadeInFrames: fadeFrames });
        else if (drag.kind === 'fade-out') onUpdateClipFromDrag(drag.clipId, { fadeOutFrames: fadeFrames });
        else if (drag.kind === 'audio-fade-in') onUpdateClipFromDrag(drag.clipId, { audioFadeInFrames: fadeFrames });
        else onUpdateClipFromDrag(drag.clipId, { audioFadeOutFrames: fadeFrames });
      } else if (drag.kind === 'trim-left' || drag.kind === 'trim-right') {
        if (!drag.moved) { drag.moved = true; onBeginEdit(); }
        if (mobile) scrollAtEdge(event.clientX);
        const scrolled = (scrollRef.current?.scrollLeft ?? 0) - trimRef.current.scrollLeft;
        const delta = Math.round((dx + scrolled) * trimRef.current.framesPerPixel);
        if (drag.kind === 'trim-left') {
          const earliest = drag.still ? -drag.originalOffset : -drag.originalStartFrame;
          const trimDelta = Math.max(earliest, Math.min(drag.originalDuration - 1, delta));
          onUpdateClipFromDrag(drag.clipId, { offsetInTimeline: Math.max(0, drag.originalOffset + trimDelta), startFrame: Math.max(0, drag.originalStartFrame + trimDelta), durationInFrames: drag.originalDuration - trimDelta });
        } else {
          const longest = drag.still ? Infinity : drag.sourceDuration - drag.originalStartFrame;
          onUpdateClipFromDrag(drag.clipId, { durationInFrames: Math.max(1, Math.min(longest, drag.originalDuration + delta)) });
        }
      }
    };
    const onUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || pinchingRef.current) return;
      if (drag.kind === 'clip' && drag.moved) {
        const zone = canMoveToNewTrack(drag) ? newTrackZoneAt(event.clientX, event.clientY) : null;
        // A new track has nothing to overlap, so the usual clean-up is only needed otherwise.
        if (!zone || !onClipsDropOnNewTrack(drag.clipIds, zone)) onClipDragEnd?.(drag.clipId);
        setDropZone(null);
      }
      if (drag.kind === 'transition' && drag.moved && areaRef.current) {
        const rect = areaRef.current.getBoundingClientRect();
        onTransitionDrop(drag.clipId, Math.round(((event.clientX - rect.left) / rect.width) * totalFrames));
      }
      if (drag.kind === 'marquee') setSelectionBox(null);
      setSnapGuideFrame(null);
      setTransitionDragLabel(null);
      setHeldFrames(null);
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    // A touch that the browser turns into scrolling ends with a cancel instead.
    window.addEventListener('pointercancel', onUp);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); };
  }, [areaWidth, clips, getSnapFrame, getTrackAtY, newTrackZoneAt, onBeginEdit, onClipDragEnd, onClipsDropOnNewTrack, onSelectClips, onTransitionDrop, onTransitionResize, onUpdateClipFromDrag, seekFromClientX, totalFrames, trackCount, trackLayouts, mobile, scrollAtEdge]);

  // The actions keep one identity, so that tracks are not rebuilt on every frame of playback.
  // They read the current props through this ref.
  const latest = useRef({ totalFrames, clips, selectedClipIds, trackSettings, onSelectClip, onSelectTrack, onSelectTransition, onOpenProperties, onOpenTransitions, onContextMenuClip, onContextMenuTransition });
  useLayoutEffect(() => {
    latest.current = { totalFrames, clips, selectedClipIds, trackSettings, onSelectClip, onSelectTrack, onSelectTransition, onOpenProperties, onOpenTransitions, onContextMenuClip, onContextMenuTransition };
  });
  const clipActions = useMemo<ClipActions>(() => ({
    contextMenu: (event, clip) => latest.current.onContextMenuClip(event, clip.id),
    doubleClick: (event, clip) => {
      event.stopPropagation();
      latest.current.onSelectClip(clip.id);
      latest.current.onSelectTrack(clip.trackIndex);
      latest.current.onOpenProperties();
    },
    pointerDown: (event, clip) => {
      event.stopPropagation();
      if (event.button !== 0) return;
      const { clips: all, selectedClipIds: selected, trackSettings: settings, onSelectClip: select, onSelectTrack: selectTrack } = latest.current;
      select(clip.id, event.ctrlKey || event.metaKey);
      selectTrack(clip.trackIndex);
      if (settings[clip.trackIndex]?.locked) return;
      const movingIds = selected.includes(clip.id) ? selected : clip.groupId ? all.filter((item) => item.groupId === clip.groupId).map((item) => item.id) : [clip.id];
      const byId = new Map(all.map((item) => [item.id, item]));
      dragRef.current = { kind: 'clip', clipId: clip.id, clipIds: movingIds, originals: movingIds.map((id) => { const original = byId.get(id); return { id, offset: original?.offsetInTimeline ?? clip.offsetInTimeline, track: original?.trackIndex ?? clip.trackIndex }; }), startX: event.clientX, startY: event.clientY, originalTrack: clip.trackIndex, moved: false };
    },
    trim: (event, clip, kind, sourceDuration) => {
      event.stopPropagation();
      const frames = latest.current.totalFrames;
      trimRef.current = { framesPerPixel: frames / Math.max(1, areaRef.current?.clientWidth ?? 1), scrollLeft: scrollRef.current?.scrollLeft ?? 0 };
      setHeldFrames(frames);
      dragRef.current = { kind, still: clip.type === 'text' || clip.type === 'image', clipId: clip.id, startX: event.clientX, originalOffset: clip.offsetInTimeline, originalStartFrame: clip.startFrame, originalDuration: clip.durationInFrames, sourceDuration, moved: false };
    },
    transitionPointerDown: (event, next) => {
      event.stopPropagation();
      latest.current.onSelectTransition(next.id, next.trackIndex);
      if (latest.current.trackSettings[next.trackIndex]?.locked) return;
      dragRef.current = { kind: 'transition', clipId: next.id, startX: event.clientX, startY: event.clientY, originalTd: next.transitionDurationInFrames, moved: false };
    },
    transitionDoubleClick: (event, next) => {
      event.stopPropagation();
      latest.current.onSelectTransition(next.id, next.trackIndex);
      latest.current.onOpenTransitions();
    },
    transitionContextMenu: (event, next) => {
      event.preventDefault();
      event.stopPropagation();
      latest.current.onContextMenuTransition?.(event, next.id, next.trackIndex);
    },
  }), []);

  const handleMediaDrop = (event: React.DragEvent, trackIndex: number) => {
    event.preventDefault();
    if (trackSettings[trackIndex]?.locked) return;
    const sourceId = event.dataTransfer.getData('application/x-revideeo');
    if (!sourceId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    onMediaDrop(sourceId, trackIndex, Math.max(0, Math.round(((event.clientX - rect.left) / rect.width) * totalFrames)));
  };

  const handleNewTrackDragOver = (event: React.DragEvent) => {
    if (!event.dataTransfer.types.includes('application/x-revideeo')) return;
    const zone = newTrackZoneAt(event.clientX, event.clientY);
    setDropZone(zone);
    if (!zone) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };
  const handleNewTrackDrop = (event: React.DragEvent) => {
    setDropZone(null);
    const zone = newTrackZoneAt(event.clientX, event.clientY);
    const sourceId = event.dataTransfer.getData('application/x-revideeo');
    const rect = areaRef.current?.getBoundingClientRect();
    if (!zone || !sourceId || !rect) return;
    event.preventDefault();
    onMediaDropOnNewTrack(sourceId, zone, Math.max(0, Math.round(((event.clientX - rect.left) / rect.width) * totalFrames)));
  };

  const beginFadeDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const fadeHandle = target?.closest<HTMLElement>('[data-fade-handle]');
    if (!fadeHandle) return;
    const clipNode = fadeHandle.closest<HTMLElement>('[data-clip-id]');
    const clipId = clipNode?.dataset.clipId;
    if (!clipId) return;
    const clip = clips.find((item) => item.id === clipId);
    if (!clip) return;
    event.stopPropagation();
    const handleKind = fadeHandle.dataset.fadeHandle === 'out' ? 'out' : 'in';
    dragRef.current = {
      kind: clip.type === 'audio'
        ? handleKind === 'in' ? 'audio-fade-in' : 'audio-fade-out'
        : handleKind === 'in' ? 'fade-in' : 'fade-out',
      clipId: clip.id,
      startX: event.clientX,
      originalFrames: clip.type === 'audio'
        ? handleKind === 'in' ? (clip.audioFadeInFrames ?? 0) : (clip.audioFadeOutFrames ?? 0)
        : handleKind === 'in' ? (clip.fadeInFrames ?? 0) : (clip.fadeOutFrames ?? 0),
      moved: false,
    };
  }, [clips]);

  return (
    <div className={`${mobile ? 'h-full' : 'shrink-0'} bg-[#18191c] flex flex-col`} style={!mobile && height ? { height } : undefined}>
      {!mobile && (
        <TimelineControls mobile={mobile} playerRef={playerRef} isPlaying={isPlaying} trackCount={trackCount} maxTracks={getMaxTracks()} currentFrame={currentFrame} totalFrames={endFrame} fps={fps} onSeek={onSeek} onSplit={onSplit} onAddTrack={onAddTrack} onFitZoom={fitZoom} />
      )}
      {mobile && <div className="flex shrink-0 items-center gap-2 border-b border-[#222429] bg-[#18191c] px-3 py-1.5"><span className="text-[10px] text-gray-500">Zoom</span><RangeInput min={MIN_ZOOM} max={4} step={0.05} value={timelineZoom} onChange={(event) => setZoom(Number(event.target.value))} aria-label={t('timeline.zoomAria')} /><span className="w-8 text-right font-mono text-[10px] text-gray-500">{timelineZoom.toFixed(1)}x</span></div>}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-auto bg-[#141517] p-3"
        style={{ touchAction: mobile ? 'pan-x pan-y' : undefined }}
        onDragOver={handleNewTrackDragOver}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropZone(null); }}
        onDrop={handleNewTrackDrop}
        onTouchStart={mobile ? onTouchStart : undefined}
        onTouchMove={mobile ? onTouchMove : undefined}
        onTouchEnd={mobile ? onTouchEnd : undefined}
      >
        <div className={mobile ? 'flex min-w-0 w-full' : 'flex min-w-[560px]'} style={{ height: totalTrackHeight + 32 + 48 }}>
           <div className={`flex flex-col gap-2 shrink-0 ${mobile ? 'w-12 mr-1' : 'w-40 mr-1.5'}`}>
             <div className="sticky -top-3 z-[45] flex h-8 shrink-0 items-center justify-end bg-[#141517]"><button type="button" onClick={onQuickTransition} title={t('timeline.insertTransition')} className="flex h-8 w-8 items-center justify-center rounded-md bg-[#202124] text-gray-400 transition-colors hover:bg-[#2a2b30] hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><ArrowRightLeft size={14} /></button></div>
            {trackLayouts.map((layout) => <TrackHeader key={layout.trackIndex} trackIndex={layout.trackIndex} height={layout.height} mobile={mobile} showControls={!mobile} settings={trackSettings[layout.trackIndex]} selected={selectedTrack === layout.trackIndex} onSelect={() => onSelectTrack(layout.trackIndex)} onToggle={(key) => onToggleTrackSetting(layout.trackIndex, key)} onRename={(name) => onRenameTrack(layout.trackIndex, name)} onContextMenu={(event) => onContextMenuTrack(event, layout.trackIndex)} />)}
          </div>
          <div className="relative min-w-0 flex-1" style={mobile ? { paddingLeft: TOUCH_LEAD_PX } : undefined}>
            <div ref={rulerRef} className="sticky -top-3 z-[45]">
              {dropZone === 'top' && <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-md border border-dashed border-blue-400 bg-[#16233f] text-[11px] font-semibold text-blue-200">{t('timeline.newTrack')}</div>}
              <TimelineRuler totalFrames={totalFrames} fps={fps} zoom={timelineZoom} scrub={mobile} onPointerDown={mobile ? beginPlayheadDrag : () => onClearSelection()} onDoubleClick={(event) => { seekFromEvent(event); onClearSelection(); }}>
                {clips.filter((clip) => clip.keyframes && selectedClipIds.includes(clip.id)).flatMap((clip) => keyframeFrames(clip).map((local) => (
                  <button key={`${clip.id}:${local}`} type="button" aria-label={t('timeline.keyframeAt', { frame: String(clip.offsetInTimeline + local) })} title={t('timeline.keyframeAt', { frame: String(clip.offsetInTimeline + local) })} onPointerDown={(event) => { event.stopPropagation(); onSeek(clip.offsetInTimeline + local); }} onDoubleClick={(event) => event.stopPropagation()} className="absolute bottom-0 z-[5] flex h-3 w-3 -translate-x-1/2 cursor-pointer items-center justify-center" style={{ left: pct(clip.offsetInTimeline + local) }}><span className="h-[7px] w-[7px] rotate-45 rounded-[1px] bg-amber-300" /></button>
                )))}
                <button type="button" data-testid="timeline-playhead-handle" aria-label={t('timeline.playhead')} onPointerDown={beginPlayheadDrag} className={`absolute bottom-0 z-10 flex -translate-x-1/2 cursor-ew-resize touch-none items-end justify-center ${mobile ? 'h-8 w-11' : 'h-6 w-5'}`} style={{ left: pct(currentFrame) }}><span className="h-4 w-[13px] bg-[#ff5a5f] [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" /></button>
              </TimelineRuler>
            </div>
            <div ref={areaRef} className="relative" style={{ height: totalTrackHeight, minWidth: `${timelineZoom * 100}%`, width: timelineZoom < 1 ? `${timelineZoom * 100}%` : undefined }} onPointerDown={beginMarquee} onPointerUp={endTap} onPointerCancel={() => { tapRef.current = null; }}>
                <div className="flex flex-col gap-2">
                 {trackLayouts.map((layout) => <div key={layout.trackIndex} style={{ height: layout.height }} className={`relative ${mobile ? '' : 'overflow-hidden'} rounded-lg border ${selectedTrack === layout.trackIndex ? 'border-[#34466e] bg-[#1c202c]' : 'border-transparent bg-[#1a1b1f]'}`} onPointerDownCapture={beginFadeDrag} onPointerDown={beginMarquee} onDoubleClick={(event) => { if (event.target !== event.currentTarget) return; seekFromEvent(event); onClearSelection(); }} onContextMenu={(event) => { if (event.target === event.currentTarget) onContextMenuEmpty(event, layout.trackIndex); }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }} onDrop={(event) => handleMediaDrop(event, layout.trackIndex)}>
                  <TrackClips clips={trackClips.get(layout.trackIndex) ?? NO_CLIPS} assetsById={assetsById} selectedClipIds={selectedClipIds} locked={Boolean(trackSettings[layout.trackIndex]?.locked)} touch={mobile} totalFrames={totalFrames} areaWidth={areaWidth} withTransitionMenu={Boolean(onContextMenuTransition)} actions={clipActions} />
                </div>)}
              </div>
              {markers.map((marker) => <button key={marker.id} type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => onSeek(marker.frame)} title={t('timeline.marker', { frame: String(marker.frame) })} className="absolute top-0 bottom-0 z-20 w-4 -translate-x-1/2" style={{ left: pct(marker.frame) }}><span className="absolute top-0 left-1/2 h-4 w-0.5 -translate-x-1/2 bg-amber-400" /><span className="absolute top-0 left-1/2 -translate-x-1/2 rounded-b bg-amber-400 px-1 text-[9px] font-bold text-black">T</span></button>)}
              {snapGuideFrame !== null && <div className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-blue-300/80" style={{ left: pct(snapGuideFrame) }} />}
              <div data-testid="timeline-playhead" className="pointer-events-none absolute top-0 bottom-0 z-30 w-px -translate-x-1/2 bg-[#ff5a5f]" style={{ left: pct(currentFrame) }} />
              {dropZone === 'bottom' && <div className="pointer-events-none absolute inset-x-0 z-20 flex h-10 items-center justify-center rounded-lg border border-dashed border-blue-400 bg-blue-500/15 text-[11px] font-semibold text-blue-200" style={{ top: totalTrackHeight + TRACK_GAP }}>{t('timeline.newTrack')}</div>}
              {!mobile && selectionBox && <div className="pointer-events-none absolute z-40 border border-blue-400 bg-blue-500/15" style={selectionBox} />}
              {transitionDragLabel && (
                <div
                  className="pointer-events-none fixed z-50 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-mono text-white shadow-lg"
                  style={{ left: transitionDragLabel.x + 12, top: transitionDragLabel.y - 20 }}
                >
                  {transitionDragLabel.td} {t('timeline.framesShort')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
