import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Heart,
  ImageOff,
  Info,
  Loader2,
  Pause,
  Play,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { MediaItem, PhotoApi } from '../../shared/types';
import { rootColor } from '../lib/colors';
import { formatBytes, formatDateTime, formatDisplayPath, formatNumber, formatShortDate } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { ToastKind } from './Toasts';

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const SLIDESHOW_INTERVAL_MS = 4000;

const FORMAT_LABELS: Record<string, string> = {
  '.jpg': 'JPEG image',
  '.jpeg': 'JPEG image',
  '.png': 'PNG image',
  '.webp': 'WebP image',
  '.gif': 'GIF image',
  '.bmp': 'Bitmap image',
  '.tif': 'TIFF image',
  '.tiff': 'TIFF image',
  '.heic': 'HEIC image',
  '.heif': 'HEIF image',
  '.avif': 'AVIF image',
  '.mp4': 'MP4 video',
  '.m4v': 'M4V video',
  '.mov': 'QuickTime video',
  '.webm': 'WebM video',
  '.mkv': 'Matroska video',
  '.avi': 'AVI video',
  '.wmv': 'Windows Media video',
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '';
}

function clampPan(pan: { x: number; y: number }, zoom: number, rect: DOMRect | null): { x: number; y: number } {
  if (!rect || zoom <= 1) return pan;
  const maxX = (rect.width * (zoom - 1)) / 2;
  const maxY = (rect.height * (zoom - 1)) / 2;
  return { x: clamp(pan.x, -maxX, maxX), y: clamp(pan.y, -maxY, maxY) };
}

function mediaUrl(item: MediaItem): string {
  return `pt-media://${item.id}?v=${Math.round(item.mtimeMs)}`;
}

function thumbUrl(item: MediaItem): string {
  return `pt-thumb://${item.id}?v=${Math.round(item.mtimeMs)}&s=320`;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  panX: number;
  panY: number;
  rect: DOMRect;
}

interface PhotoViewerProps {
  items: MediaItem[];
  initialIndex: number;
  initialSlideshow?: boolean;
  favorites: ReadonlySet<string>;
  rootNames: ReadonlyMap<string, string>;
  api: PhotoApi;
  menuOpen: boolean;
  onToggleFavorite: (id: string, value: boolean) => void;
  onItemContextMenu: (id: string, x: number, y: number) => void;
  onClose: () => void;
  onToast: (kind: ToastKind, message: string) => void;
}

export function PhotoViewer({
  items,
  initialIndex,
  initialSlideshow = false,
  favorites,
  rootNames,
  api,
  menuOpen,
  onToggleFavorite,
  onItemContextMenu,
  onClose,
  onToast,
}: PhotoViewerProps) {
  const { t } = useI18n();
  const [index, setIndex] = useState(() => clamp(initialIndex, 0, Math.max(0, items.length - 1)));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [slideshow, setSlideshow] = useState(initialSlideshow);
  const [mediaLoaded, setMediaLoaded] = useState(false);
  const [mediaError, setMediaError] = useState(false);

  const viewerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef<DragState | null>(null);
  const activeStripRef = useRef<HTMLButtonElement>(null);

  const safeIndex = clamp(index, 0, Math.max(0, items.length - 1));
  const current = items[safeIndex];
  const favorite = current ? favorites.has(current.id) : false;

  useEffect(() => {
    // Move keyboard focus off the grid card that opened the viewer so Space controls the slideshow.
    viewerRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (index > items.length - 1) setIndex(Math.max(0, items.length - 1));
  }, [items.length, index]);

  useEffect(() => {
    if (items.length === 0) onClose();
  }, [items.length, onClose]);

  const commitView = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    zoomRef.current = nextZoom;
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  }, []);

  const resetView = useCallback(() => {
    commitView(1, { x: 0, y: 0 });
  }, [commitView]);

  // Reset transient view state whenever the visible item changes.
  useEffect(() => {
    if (!current) return;
    dragRef.current = null;
    setDragging(false);
    setMediaLoaded(false);
    setMediaError(false);
    resetView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, resetView]);

  const go = useCallback(
    (delta: number) => {
      if (items.length === 0) return;
      setIndex((previous) => (previous + delta + items.length) % items.length);
    },
    [items.length],
  );

  const jump = useCallback(
    (target: number) => {
      if (items.length === 0) return;
      setIndex(clamp(target, 0, items.length - 1));
    },
    [items.length],
  );

  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const previous = zoomRef.current;
      const next = clamp(previous * factor, MIN_ZOOM, MAX_ZOOM);
      if (next === previous && previous === 1) return;
      const rect = stageRef.current?.getBoundingClientRect() ?? null;
      if (next <= 1) {
        commitView(1, { x: 0, y: 0 });
        return;
      }
      let nextPan = panRef.current;
      if (rect && typeof clientX === 'number' && typeof clientY === 'number' && previous > 0) {
        const focalX = clientX - (rect.left + rect.width / 2);
        const focalY = clientY - (rect.top + rect.height / 2);
        const ratio = next / previous;
        nextPan = {
          x: focalX - (focalX - panRef.current.x) * ratio,
          y: focalY - (focalY - panRef.current.y) * ratio,
        };
      }
      commitView(next, clampPan(nextPan, next, rect));
    },
    [commitView],
  );

  // Zoom with the mouse wheel (non-passive so Ctrl+wheel does not zoom the whole window).
  useEffect(() => {
    if (!current || current.kind !== 'image') return;
    const stage = stageRef.current;
    if (!stage) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.0032 : 0.0017));
      zoomAt(factor, event.clientX, event.clientY);
    };
    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, [current, zoomAt]);

  // Slideshow auto-advance over images only.
  useEffect(() => {
    if (!slideshow || items.length === 0) return;
    const timer = window.setInterval(() => {
      setIndex((previous) => {
        for (let step = 1; step <= items.length; step++) {
          const candidate = (previous + step) % items.length;
          if (items[candidate]?.kind === 'image') return candidate;
        }
        return previous;
      });
    }, SLIDESHOW_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [slideshow, items]);

  const toggleSlideshow = useCallback(() => {
    setSlideshow((playing) => {
      const next = !playing;
      if (next && current?.kind === 'video') {
        for (let step = 1; step <= items.length; step++) {
          const candidate = (safeIndex + step) % items.length;
          if (items[candidate]?.kind === 'image') {
            setIndex(candidate);
            break;
          }
        }
      }
      return next;
    });
  }, [current?.kind, items, safeIndex]);

  // A preloaded/cached image can finish before React's onLoad fires, especially when the
  // slideshow advances to a preloaded neighbor. Re-check the mounted <img> so the viewer
  // never sticks on the loading spinner.
  useEffect(() => {
    if (!current || current.kind !== 'image' || mediaLoaded || mediaError) return;
    const image = imageRef.current;
    if (!image || !image.complete) return;
    if (image.naturalWidth > 0) setMediaLoaded(true);
    else if (image.currentSrc || image.src) setMediaError(true);
  }, [current, current?.id, current?.kind, mediaLoaded, mediaError]);

  // Preload the neighboring full-size images for snappy navigation.
  useEffect(() => {
    if (items.length < 2) return;
    for (const offset of [1, -1, 2, -2]) {
      const neighbor = items[(safeIndex + offset + items.length) % items.length];
      if (neighbor && neighbor.kind === 'image' && neighbor.id !== current?.id) {
        const preload = new Image();
        preload.decoding = 'async';
        preload.src = mediaUrl(neighbor);
      }
    }
  }, [safeIndex, items, current?.id]);

  // Keyboard shortcuts.
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (menuOpen) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const onControl = Boolean(target?.closest('button, video, input, [role="button"]'));

      switch (event.key) {
        case 'Escape':
          event.preventDefault();
          onClose();
          break;
        case 'ArrowRight':
          event.preventDefault();
          go(1);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          go(-1);
          break;
        case 'Home':
          event.preventDefault();
          jump(0);
          break;
        case 'End':
          event.preventDefault();
          jump(items.length - 1);
          break;
        case 'f':
        case 'F':
          if (current) onToggleFavorite(current.id, !favorite);
          break;
        case 'i':
        case 'I':
          setInfoOpen((open) => !open);
          break;
        case ' ':
          if (onControl) return;
          event.preventDefault();
          toggleSlideshow();
          break;
        case '+':
        case '=':
          event.preventDefault();
          zoomAt(1.25);
          break;
        case '-':
        case '_':
          event.preventDefault();
          zoomAt(0.8);
          break;
        case '0':
          event.preventDefault();
          resetView();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [current, favorite, go, items.length, jump, menuOpen, onClose, onToggleFavorite, resetView, toggleSlideshow, zoomAt]);

  // Keep the active filmstrip item centered.
  useEffect(() => {
    activeStripRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [safeIndex]);

  const filmItems = useMemo(() => {
    const from = Math.max(0, safeIndex - 25);
    const to = Math.min(items.length, safeIndex + 26);
    return items.slice(from, to).map((item, offset) => ({ item, index: from + offset }));
  }, [items, safeIndex]);

  if (!current) return null;

  const tone = rootColor(current.rootId);
  const dateLabel = formatShortDate(current.mtimeMs);
  const isImage = current.kind === 'image';
  const formatLabel = t(FORMAT_LABELS[current.ext] ?? '{ext} file', {
    ext: current.ext.replace('.', '').toUpperCase(),
  });

  const toastError = (error: unknown) => onToast('error', errorMessage(error) || t('Something went wrong.'));
  const openDefault = () => {
    api.openInDefaultApp(current.id).catch(toastError);
  };
  const showInFolder = () => {
    api.showInFolder(current.id).catch(toastError);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isImage || zoomRef.current <= 1 || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
      rect,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const candidate = {
      x: drag.panX + (event.clientX - drag.startX),
      y: drag.panY + (event.clientY - drag.startY),
    };
    panRef.current = clampPan(candidate, zoomRef.current, drag.rect);
    setPan(panRef.current);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      className="viewer"
      role="dialog"
      aria-modal="true"
      aria-label={t('Viewing {name}', { name: current.name })}
      data-testid="photo-viewer"
      ref={viewerRef}
      tabIndex={-1}
    >
      <div className="viewer-topbar">
        <div className="viewer-top-left">
          <button type="button" className="viewer-icon-btn" onClick={onClose} aria-label={t('Close viewer')} title={t('Back (Esc)')}>
            <ArrowLeft size={20} />
          </button>
          <div className="viewer-title">
            <span className="viewer-filename" title={current.name}>
              {current.name}
            </span>
            <span className="viewer-meta">
              {t('{current} of {total} · {date}', {
                current: safeIndex + 1,
                total: formatNumber(items.length),
                date: dateLabel,
              })}
            </span>
          </div>
        </div>

        <div className="viewer-top-actions">
          <button
            type="button"
            className={`viewer-icon-btn ${favorite ? 'active-fav' : ''}`}
            onClick={() => onToggleFavorite(current.id, !favorite)}
            aria-label={favorite ? t('Remove from favorites') : t('Add to favorites')}
            aria-pressed={favorite}
            title={favorite ? t('Remove from favorites (F)') : t('Add to favorites (F)')}
          >
            <Heart size={19} fill={favorite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className={`viewer-icon-btn ${infoOpen ? 'active' : ''}`}
            onClick={() => setInfoOpen((open) => !open)}
            aria-label={t('Photo information')}
            aria-pressed={infoOpen}
            title={t('Info (I)')}
          >
            <Info size={19} />
          </button>

          {isImage && (
            <div className="zoom-controls" role="group" aria-label={t('Zoom')}>
              <button
                type="button"
                className="viewer-icon-btn small"
                onClick={() => zoomAt(0.8)}
                disabled={zoom <= MIN_ZOOM + 0.001}
                aria-label={t('Zoom out')}
                title={`${t('Zoom out')} (−)`}
              >
                <ZoomOut size={17} />
              </button>
              <button type="button" className="zoom-readout" onClick={resetView} title={t('Reset zoom (0)')}>
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                className="viewer-icon-btn small"
                onClick={() => zoomAt(1.25)}
                disabled={zoom >= MAX_ZOOM - 0.001}
                aria-label={t('Zoom in')}
                title={`${t('Zoom in')} (+)`}
              >
                <ZoomIn size={17} />
              </button>
            </div>
          )}

          <button
            type="button"
            className={`viewer-pill-btn ${slideshow ? 'active' : ''}`}
            onClick={toggleSlideshow}
            aria-pressed={slideshow}
            title={t('Slideshow (Space)')}
          >
            {slideshow ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            <span>{slideshow ? t('Pause') : t('Slideshow')}</span>
          </button>

          <button
            type="button"
            className="viewer-icon-btn"
            onClick={openDefault}
            aria-label={t('Open in default app')}
            title={t('Open in default app')}
          >
            <ExternalLink size={19} />
          </button>
        </div>
      </div>

      <div className="viewer-main">
        <div className="viewer-stage-wrap">
          <div
            className={`viewer-stage ${dragging ? 'is-dragging' : ''} ${zoom > 1 ? 'is-zoomed' : ''} ${
              isImage ? '' : 'is-video'
            }`}
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onDoubleClick={(event) => {
              if (!isImage) return;
              if (zoomRef.current > 1.01) resetView();
              else zoomAt(2, event.clientX, event.clientY);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              onItemContextMenu(current.id, event.clientX, event.clientY);
            }}
            data-testid="viewer-stage"
          >
            {mediaError ? (
              <div className="viewer-fallback" role="alert">
                <span className="viewer-fallback-icon">
                  <ImageOff size={30} />
                </span>
                <h3>{isImage ? t("This image can't be previewed") : t("This video can't be played here")}</h3>
                <p>
                  {isImage
                    ? t('The file may be damaged or use a codec that is not available on this PC. You can still open it with another app.')
                    : t('This video may use a codec that Windows Photos-style playback does not support (for example HEVC or some MOV files). Open it with your default player instead.')}
                </p>
                <div className="viewer-fallback-actions">
                  <button type="button" className="primary-btn" onClick={openDefault}>
                    <ExternalLink size={16} />
                    {t('Open in default app')}
                  </button>
                  <button type="button" className="ghost-btn light" onClick={showInFolder}>
                    <FolderOpen size={16} />
                    {t('Show in File Explorer')}
                  </button>
                </div>
              </div>
            ) : isImage ? (
              <>
                <img
                  key={current.id}
                  ref={imageRef}
                  className={`viewer-image ${mediaLoaded ? 'loaded' : ''}`}
                  src={mediaUrl(current)}
                  alt={current.name}
                  draggable={false}
                  decoding="async"
                  style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
                  onLoad={() => setMediaLoaded(true)}
                  onError={() => setMediaError(true)}
                />
                {!mediaLoaded && (
                  <span className="viewer-loading" aria-hidden="true">
                    <Loader2 size={26} className="spin" />
                  </span>
                )}
              </>
            ) : (
              <>
                <video
                  key={current.id}
                  className="viewer-video"
                  src={mediaUrl(current)}
                  controls
                  autoPlay={!slideshow}
                  playsInline
                  onLoadedData={() => setMediaLoaded(true)}
                  onError={() => setMediaError(true)}
                />
                {!mediaLoaded && (
                  <span className="viewer-loading" aria-hidden="true">
                    <Loader2 size={26} className="spin" />
                  </span>
                )}
              </>
            )}
          </div>

          {items.length > 1 && (
            <>
              <button
                type="button"
                className="viewer-nav prev"
                onClick={() => go(-1)}
                aria-label={t('Previous item')}
                title={t('Previous (←)')}
              >
                <ChevronLeft size={26} />
              </button>
              <button
                type="button"
                className="viewer-nav next"
                onClick={() => go(1)}
                aria-label={t('Next item')}
                title={t('Next (→)')}
              >
                <ChevronRight size={26} />
              </button>
            </>
          )}
        </div>

        {infoOpen && (
          <aside className="viewer-info" aria-label={t('Info')} data-testid="viewer-info">
            <div className="viewer-info-head">
              <h2>{t('Info')}</h2>
              <button
                type="button"
                className="viewer-icon-btn small"
                onClick={() => setInfoOpen(false)}
                aria-label={t('Close info panel')}
              >
                <X size={17} />
              </button>
            </div>

            <div className="info-file-card">
              <span className="info-file-icon" style={{ color: tone.color, background: tone.soft }}>
                {isImage ? (
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
                    <rect x="3" y="4.5" width="18" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                    <circle cx="8.5" cy="9.5" r="1.6" fill="currentColor" />
                    <path
                      d="M4.5 17 9.4 12.7a1.1 1.1 0 0 1 1.45.02l2.5 2.45 1.8-1.7a1.1 1.1 0 0 1 1.5.02L19.6 17"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  <Play size={19} fill="currentColor" />
                )}
              </span>
              <div className="info-file-titles">
                <strong title={current.name}>{current.name}</strong>
                <span>
                  {formatLabel} · {isImage ? t('Photo') : t('Video')}
                </span>
              </div>
            </div>

            <dl className="info-list">
              <div>
                <dt>{t('Date modified')}</dt>
                <dd>{formatDateTime(current.mtimeMs)}</dd>
              </div>
              <div>
                <dt>{t('Dimensions')}</dt>
                <dd>
                  {current.width} × {current.height} px
                </dd>
              </div>
              <div>
                <dt>{t('File size')}</dt>
                <dd>
                  {t('{size} ({count} bytes)', { size: formatBytes(current.size), count: formatNumber(current.size) })}
                </dd>
              </div>
              <div>
                <dt>{t('Format')}</dt>
                <dd>{formatLabel}</dd>
              </div>
              <div>
                <dt>{t('Folder')}</dt>
                <dd className="info-path" title={current.folderPath}>
                  {formatDisplayPath(current.folderPath, 38)}
                </dd>
              </div>
              <div>
                <dt>{t('Source')}</dt>
                <dd>{rootNames.get(current.rootId) ?? t('Local library')}</dd>
              </div>
              <div>
                <dt>{t('Favorite')}</dt>
                <dd>{favorite ? t('Yes') : t('No')}</dd>
              </div>
            </dl>

            <div className="info-actions">
              <button type="button" className="info-action-btn" onClick={showInFolder}>
                <FolderOpen size={16} />
                <span>{t('Show in File Explorer')}</span>
              </button>
              <button type="button" className="info-action-btn" onClick={openDefault}>
                <ExternalLink size={16} />
                <span>{t('Open in default app')}</span>
              </button>
            </div>
          </aside>
        )}
      </div>

      <div className="viewer-filmstrip" aria-label={t('Filmstrip')}>
        <div className="filmstrip-track">
          {filmItems.map(({ item, index: itemIndex }) => {
            const active = itemIndex === safeIndex;
            return (
              <button
                key={item.id}
                ref={active ? activeStripRef : undefined}
                type="button"
                className={`film-item ${active ? 'active' : ''}`}
                onClick={() => jump(itemIndex)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onItemContextMenu(item.id, event.clientX, event.clientY);
                }}
                aria-label={t('View {name}', { name: item.name })}
                aria-current={active ? 'true' : undefined}
              >
                <img src={thumbUrl(item)} alt="" loading="lazy" decoding="async" draggable={false} />
                {item.kind === 'video' && (
                  <span className="film-video" aria-hidden="true">
                    <Play size={10} fill="currentColor" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
