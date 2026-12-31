import { Check, Heart, ImageOff, Mouse, Play } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import type { MediaItem } from '../../shared/types';
import { densityLabel } from '../lib/density';
import { formatShortDate } from '../lib/format';
import { buildGalleryLayout, visibleNodeRange } from '../lib/layout';
import type { SortKey } from '../lib/filter';
import { useI18n } from '../lib/i18n';

/**
 * Thumbnails that have already been decoded at least once. When virtualized cards unmount and
 * remount during scrolling they start fully visible immediately, avoiding placeholder flashes
 * and fade-in flicker on rows the user has already seen.
 */
const loadedThumbSources = new Set<string>();
const MAX_REMEMBERED_THUMBS = 60_000;

function markThumbLoaded(src: string): void {
  if (loadedThumbSources.size >= MAX_REMEMBERED_THUMBS) loadedThumbSources.clear();
  loadedThumbSources.add(src);
}

/**
 * Keep the mounted window tight at small row heights (where many more cards fit on screen) and
 * a little taller for large cards so fast flings still have a buffer without bloating the DOM.
 */
function galleryOverscan(density: number): number {
  return Math.max(220, Math.min(420, Math.round(density * 1.45)));
}

/**
 * Pick the smallest cached thumbnail bucket that still covers the card at the current DPI.
 * Small cards no longer decode and hold 720px images, which keeps memory and paint cost low
 * at compact grid sizes.
 */
function thumbEdgeFor(width: number, height: number, dpr: number): number {
  const needed = Math.max(width, height) * Math.min(3, Math.max(1, dpr));
  if (needed <= 320) return 320;
  if (needed <= 480) return 480;
  return 720;
}

interface PhotoCardProps {
  item: MediaItem;
  x: number;
  top: number;
  width: number;
  height: number;
  thumbEdge: number;
  favorite: boolean;
  selected: boolean;
  selectionActive: boolean;
  onOpen: (id: string) => void;
  onToggleFavorite: (id: string, value: boolean) => void;
  onSelectClick: (id: string, range: boolean) => void;
  onCardContextMenu: (id: string, x: number, y: number) => void;
}

const PhotoCard = memo(function PhotoCard({
  item,
  x,
  top,
  width,
  height,
  thumbEdge,
  favorite,
  selected,
  selectionActive,
  onOpen,
  onToggleFavorite,
  onSelectClick,
  onCardContextMenu,
}: PhotoCardProps) {
  const { t } = useI18n();
  const src = `pt-thumb://${item.id}?v=${Math.round(item.mtimeMs)}&s=${thumbEdge}`;
  const [loaded, setLoaded] = useState(() => loadedThumbSources.has(src));
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setFailed(false);
    if (loadedThumbSources.has(src)) {
      setLoaded(true);
      return;
    }
    // Images served from memory cache can finish before React's onLoad listener is attached.
    const image = imgRef.current;
    if (image && image.complete && image.naturalWidth > 0) {
      markThumbLoaded(src);
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  const style = {
    left: x,
    top,
    width,
    height,
  } as CSSProperties;

  const className = `photo-card ${favorite ? 'is-favorite' : ''} ${selected ? 'selected' : ''} ${
    selectionActive ? 'selection-active' : ''
  }`;

  return (
    <article
      className={className}
      style={style}
      data-selected={selected ? 'true' : undefined}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onCardContextMenu(item.id, event.clientX, event.clientY);
      }}
    >
      <button
        type="button"
        className="photo-card-hit"
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) {
            event.preventDefault();
            onSelectClick(item.id, event.shiftKey);
            return;
          }
          onOpen(item.id);
        }}
        aria-label={item.kind === 'video' ? t('Open {name}, video', { name: item.name }) : t('Open {name}', { name: item.name })}
      >
        <span className="thumb-placeholder" aria-hidden="true" />
        {!failed && (
          <img
            ref={imgRef}
            className={`thumb-img ${loaded ? 'loaded' : ''}`}
            src={src}
            alt=""
            decoding="async"
            draggable={false}
            onLoad={() => {
              markThumbLoaded(src);
              setLoaded(true);
            }}
            onError={() => {
              loadedThumbSources.delete(src);
              setLoaded(false);
              setFailed(true);
            }}
          />
        )}
        {failed && (
          <span className="thumb-fallback">
            <ImageOff size={Math.min(28, Math.max(18, width * 0.12))} aria-hidden="true" />
            <span className="thumb-fallback-name">{item.name}</span>
          </span>
        )}

        {item.kind === 'video' && !failed && (
          <span className="video-play" aria-hidden="true">
            <Play size={20} fill="currentColor" />
          </span>
        )}

        <span className="card-hover" aria-hidden="true">
          <span className="card-caption">
            <span className="card-name">{item.name}</span>
            <span className="card-meta">
              {formatShortDate(item.mtimeMs)} · {item.width} × {item.height}
            </span>
          </span>
        </span>
      </button>

      <button
        type="button"
        className={`select-check ${selected ? 'selected' : ''}`}
        onClick={(event) => {
          event.stopPropagation();
          onSelectClick(item.id, event.shiftKey);
        }}
        aria-label={selected ? t('Deselect {name}', { name: item.name }) : t('Select {name}', { name: item.name })}
        aria-pressed={selected}
        title={selected ? t('Deselect (Ctrl+click)') : t('Select (Ctrl+click or Shift+click for a range)')}
      >
        {selected && <Check size={15} strokeWidth={3} aria-hidden="true" />}
      </button>

      <button
        type="button"
        className={`fav-btn ${favorite ? 'active' : ''}`}
        onClick={(event) => {
          event.stopPropagation();
          onToggleFavorite(item.id, !favorite);
        }}
        aria-label={favorite ? t('Remove {name} from favorites', { name: item.name }) : t('Add {name} to favorites', { name: item.name })}
        aria-pressed={favorite}
        title={favorite ? t('Remove from favorites') : t('Add to favorites')}
      >
        <Heart size={17} fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </article>
  );
});

interface GalleryProps {
  items: MediaItem[];
  sort: SortKey;
  density: number;
  favorites: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  selectionActive: boolean;
  wheelScaleEnabled: boolean;
  resetKey: string;
  onOpen: (id: string) => void;
  onToggleFavorite: (id: string, value: boolean) => void;
  onSelectClick: (id: string, range: boolean) => void;
  onCardContextMenu: (id: string, x: number, y: number) => void;
  onWheelScale: (deltaY: number) => void;
  onClearSelection: () => void;
}

export const Gallery = memo(function Gallery({
  items,
  sort,
  density,
  favorites,
  selectedIds,
  selectionActive,
  wheelScaleEnabled,
  resetKey,
  onOpen,
  onToggleFavorite,
  onSelectClick,
  onCardContextMenu,
  onWheelScale,
  onClearSelection,
}: GalleryProps) {
  const { language } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const hudTimerRef = useRef<number | null>(null);
  const scrollEndTimerRef = useRef<number | null>(null);
  const scrollingRef = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [range, setRange] = useState({ start: 0, end: 0 });
  const rangeRef = useRef(range);
  const layoutRef = useRef<ReturnType<typeof buildGalleryLayout> | null>(null);
  const sizeRef = useRef(size);
  const densityRef = useRef(density);
  sizeRef.current = size;
  densityRef.current = density;
  const [hudVisible, setHudVisible] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => {
      const width = Math.round(element.clientWidth);
      const height = Math.round(element.clientHeight);
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = 0;
    const next = visibleNodeRange(
      layoutRef.current?.nodes ?? [],
      0,
      sizeRef.current.height,
      galleryOverscan(densityRef.current),
    );
    rangeRef.current = next;
    setRange(next);
    scrollingRef.current = false;
    setIsScrolling(false);
    if (scrollEndTimerRef.current) window.clearTimeout(scrollEndTimerRef.current);
  }, [resetKey]);

  useEffect(
    () => () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      if (scrollEndTimerRef.current) window.clearTimeout(scrollEndTimerRef.current);
    },
    [],
  );

  const showScaleHud = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHudVisible(false), 950);
  }, []);

  // Ctrl + mouse wheel resizes the grid. The listener is always non-passive so Chromium's
  // whole-window zoom never fires over the gallery, even when grid scaling is switched off.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (!wheelScaleEnabled || event.deltaY === 0) return;
      onWheelScale(event.deltaY);
      showScaleHud();
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [wheelScaleEnabled, onWheelScale, showScaleHud]);

  const handleScroll = useCallback(() => {
    // Hover overlays (captions, shadows, selection circles) are suppressed while scrolling so
    // cards passing under the pointer cannot flicker as the grid moves.
    if (!scrollingRef.current) {
      scrollingRef.current = true;
      setIsScrolling(true);
    }
    if (scrollEndTimerRef.current) window.clearTimeout(scrollEndTimerRef.current);
    scrollEndTimerRef.current = window.setTimeout(() => {
      scrollEndTimerRef.current = null;
      scrollingRef.current = false;
      setIsScrolling(false);
    }, 140);

    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const element = scrollRef.current;
      if (!element) return;
      const next = visibleNodeRange(
        layoutRef.current?.nodes ?? [],
        element.scrollTop,
        sizeRef.current.height,
        galleryOverscan(densityRef.current),
      );
      const previous = rangeRef.current;
      if (next.start !== previous.start || next.end !== previous.end) {
        rangeRef.current = next;
        setRange(next);
      }
    });
  }, []);

  // Native passive scroll listener avoids React's synthetic event dispatch on every scroll frame.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.addEventListener('scroll', handleScroll, { passive: true });
    return () => element.removeEventListener('scroll', handleScroll);
  }, [handleScroll]);

  const handleBackgroundClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      if (target === event.currentTarget || target.classList.contains('gallery-canvas')) onClearSelection();
    },
    [onClearSelection],
  );

  const handleBackgroundContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      if (target === event.currentTarget || target.classList.contains('gallery-canvas')) {
        event.preventDefault();
        onClearSelection();
      }
    },
    [onClearSelection],
  );

  const pad = size.width > 0 && size.width < 840 ? 24 : 36;
  const innerWidth = Math.max(0, size.width - pad * 2);

  const layout = useMemo(
    () => buildGalleryLayout(items, { width: innerWidth, targetRowHeight: density, sort }),
    // `language` changes month headings and date formatting inside the layout.
    [items, innerWidth, density, sort, language],
  );
  layoutRef.current = layout;

  // Recompute the mounted window only when layout, viewport, density or the reset key changes.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const next = visibleNodeRange(
      layout.nodes,
      scroller?.scrollTop ?? 0,
      size.height,
      galleryOverscan(density),
    );
    const previous = rangeRef.current;
    if (next.start !== previous.start || next.end !== previous.end) {
      rangeRef.current = next;
      setRange(next);
    }
  }, [layout, size.height, density]);

  const visibleNodes = layout.nodes.slice(range.start, range.end);
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;

  return (
    <div
      className={`gallery-scroll ${isScrolling ? 'is-scrolling' : ''}`}
      ref={scrollRef}
      onClick={handleBackgroundClick}
      onContextMenu={handleBackgroundContextMenu}
      data-testid="gallery-scroll"
      data-density={density}
    >
      <div className={`scale-hud ${hudVisible ? 'visible' : ''}`} role="status" aria-live="polite" aria-hidden={!hudVisible}>
        <span className="scale-hud-icon" aria-hidden="true">
          <Mouse size={15} />
        </span>
        <span className="scale-hud-label">{densityLabel(density)}</span>
        <span className="scale-hud-value">{density} px</span>
      </div>

      <div
        className="gallery-canvas"
        style={{ height: layout.totalHeight, width: layout.width, marginLeft: pad }}
        data-testid="gallery-canvas"
      >
        {layout.width > 0 &&
          visibleNodes.map((node) =>
            node.kind === 'header' ? (
              <h2 key={node.key} className="group-heading" style={{ top: node.top, height: node.height }}>
                <span>{node.label}</span>
              </h2>
            ) : (
              node.items.map((entry) => (
                <PhotoCard
                  key={entry.item.id}
                  item={entry.item}
                  x={entry.x}
                  top={node.top}
                  width={entry.width}
                  height={entry.height}
                  thumbEdge={thumbEdgeFor(entry.width, entry.height, dpr)}
                  favorite={favorites.has(entry.item.id)}
                  selected={selectedIds.has(entry.item.id)}
                  selectionActive={selectionActive}
                  onOpen={onOpen}
                  onToggleFavorite={onToggleFavorite}
                  onSelectClick={onSelectClick}
                  onCardContextMenu={onCardContextMenu}
                />
              ))
            ),
          )}
      </div>
    </div>
  );
});
