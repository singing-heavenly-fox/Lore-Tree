// O(1) Canvas-backed Radar MiniMap with GPU-composited viewport overlay.
//
// Redraws the DPI-scaled canvas ONLY when node positions, statuses, active
// search filters, trace highlights, theme colors, or radar style actually change.
// Pan and zoom move ONLY the lightweight viewport rectangle via translate3d().
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { Viewport } from "@xyflow/react";
import type { SkillNode } from "../types/tree";
import { NODE_HEIGHT, NODE_WIDTH } from "../utils/layout";
import { getPhaseColor } from "../utils/phaseColors";
import { isNodeRusty } from "../utils/review";
import type { MinimapStylePreset } from "../utils/minimapPrefs";

interface MiniMapPosition {
  x: number;
  y: number;
}

export interface RadarMiniMapHandle {
  updateViewport: (viewport: Viewport) => void;
  setTraceIds: (active: boolean, highlightedIds: Set<string>) => void;
}

interface RadarMiniMapProps {
  nodes: SkillNode[];
  nodePositions: Record<string, MiniMapPosition>;
  phaseColorByNode: Map<string, string>;
  matchingNodeIds: Set<string> | null;
  activeTheme: string;
  width: number;
  height: number;
  marginTop: number;
  stylePreset: MinimapStylePreset;
  bgColor: string;
  maskColor: string;
  maskStrokeColor: string;
  maskStrokeWidth: number;
  nodeBorderRadius: number;
  nodeStrokeWidth: number;
  overlay: "rings" | "grid" | null;
  containerSize: { width: number; height: number };
  initialViewport: Viewport;
  onPanToGraphPoint: (graphX: number, graphY: number) => void;
  onZoomStep: (deltaY: number, graphX: number, graphY: number) => void;
}

function resolveCssColor(expr: string, styles: CSSStyleDeclaration): string {
  const varMatch = expr.match(/var\((--[^,)]+)/);
  if (varMatch) {
    const val = styles.getPropertyValue(varMatch[1]).trim();
    if (val) return val;
  }
  return expr;
}

const RadarMiniMap = memo(
  forwardRef<RadarMiniMapHandle, RadarMiniMapProps>(function RadarMiniMap(
    {
      nodes,
      nodePositions,
      phaseColorByNode,
      matchingNodeIds,
      activeTheme,
      width,
      height,
      marginTop,
      stylePreset,
      bgColor,
      maskStrokeColor,
      maskStrokeWidth,
      nodeBorderRadius,
      nodeStrokeWidth,
      overlay,
      containerSize,
      initialViewport,
      onPanToGraphPoint,
      onZoomStep,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const viewportBoxRef = useRef<HTMLDivElement>(null);
    const lastViewportRef = useRef<Viewport>(initialViewport);
    const draggingRef = useRef(false);
    const traceStateRef = useRef<{ active: boolean; ids: Set<string> }>({
      active: false,
      ids: new Set(),
    });

    const bounds = useMemo(() => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const node of nodes) {
        const pos = nodePositions[node.id];
        if (!pos) continue;
        if (pos.x < minX) minX = pos.x;
        if (pos.y < minY) minY = pos.y;
        if (pos.x + NODE_WIDTH > maxX) maxX = pos.x + NODE_WIDTH;
        if (pos.y + NODE_HEIGHT > maxY) maxY = pos.y + NODE_HEIGHT;
      }
      if (!Number.isFinite(minX)) {
        return { minX: -200, minY: -200, spanX: 600, spanY: 400 };
      }
      const pad = 180;
      const rawW = Math.max(400, maxX - minX + pad * 2);
      const rawH = Math.max(300, maxY - minY + pad * 2);
      const scale = Math.min(width / rawW, height / rawH);
      const offsetX = (width - rawW * scale) / 2;
      const offsetY = (height - rawH * scale) / 2;
      return {
        minX: minX - pad,
        minY: minY - pad,
        spanX: rawW,
        spanY: rawH,
        scale,
        offsetX,
        offsetY,
      };
    }, [nodes, nodePositions, width, height]);

    const applyViewportOverlay = useCallback(
      (vp: Viewport) => {
        lastViewportRef.current = vp;
        const box = viewportBoxRef.current;
        if (!box || !bounds.scale) return;

        const zoom = Math.max(0.05, vp.zoom);
        const viewLeftGraph = -vp.x / zoom;
        const viewTopGraph = -vp.y / zoom;
        const viewWidthGraph = Math.max(100, containerSize.width) / zoom;
        const viewHeightGraph = Math.max(100, containerSize.height) / zoom;

        const px =
          bounds.offsetX + (viewLeftGraph - bounds.minX) * bounds.scale;
        const py = bounds.offsetY + (viewTopGraph - bounds.minY) * bounds.scale;
        const pw = Math.max(12, viewWidthGraph * bounds.scale);
        const ph = Math.max(10, viewHeightGraph * bounds.scale);

        box.style.width = `${pw.toFixed(1)}px`;
        box.style.height = `${ph.toFixed(1)}px`;
        box.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
      },
      [bounds, containerSize.width, containerSize.height]
    );

    const redrawCanvas = useCallback(() => {
      void activeTheme;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const styles = getComputedStyle(document.documentElement);
      const successColor = styles.getPropertyValue("--color-rpg-success").trim() || "#22c55e";
      const accentColor = styles.getPropertyValue("--color-rpg-accent").trim() || "#f59e0b";
      const warnColor = styles.getPropertyValue("--color-rpg-warning").trim() || "#f97316";
      const dimColor = styles.getPropertyValue("--color-rpg-text-dim").trim() || "#64748b";
      const borderColor = styles.getPropertyValue("--color-rpg-border-hover").trim() || "#475569";
      const bgFill = resolveCssColor(bgColor, styles);

      ctx.fillStyle = bgFill;
      ctx.fillRect(0, 0, width, height);

      const scale = bounds.scale ?? 0.05;
      const offX = bounds.offsetX ?? 0;
      const offY = bounds.offsetY ?? 0;
      const rectW = Math.max(3, NODE_WIDTH * scale);
      const rectH = Math.max(2.5, NODE_HEIGHT * scale);
      const radius =
        stylePreset === "constellation"
          ? Math.max(rectW, rectH)
          : Math.min(nodeBorderRadius, rectW * 0.4, rectH * 0.4);

      const { active: traceActive, ids: traceIds } = traceStateRef.current;

      for (const node of nodes) {
        const pos = nodePositions[node.id];
        if (!pos) continue;

        const x = offX + (pos.x - bounds.minX) * scale;
        const y = offY + (pos.y - bounds.minY) * scale;

        let fill = dimColor;
        if (traceActive) {
          fill = traceIds.has(node.id) ? accentColor : borderColor;
        } else if (isNodeRusty(node)) {
          fill = warnColor;
        } else if (node.status === "Completed") {
          fill = successColor;
        } else if (node.status === "Available") {
          fill = accentColor;
        } else {
          const pColor = phaseColorByNode.get(node.id);
          if (pColor) fill = resolveCssColor(pColor, styles) || dimColor;
        }

        const dimmedBySearch =
          matchingNodeIds !== null && !matchingNodeIds.has(node.id);
        ctx.globalAlpha = traceActive
          ? traceIds.has(node.id)
            ? 1
            : 0.25
          : dimmedBySearch
            ? 0.2
            : 0.95;

        ctx.fillStyle = fill;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") {
          ctx.roundRect(x, y, rectW, rectH, radius);
        } else {
          ctx.rect(x, y, rectW, rectH);
        }
        ctx.fill();

        if (nodeStrokeWidth > 0 && rectW >= 4) {
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = Math.min(1, nodeStrokeWidth * 0.5);
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;
    }, [
      nodes,
      nodePositions,
      phaseColorByNode,
      matchingNodeIds,
      activeTheme,
      width,
      height,
      bounds,
      bgColor,
      stylePreset,
      nodeBorderRadius,
      nodeStrokeWidth,
    ]);

    useEffect(() => {
      redrawCanvas();
      applyViewportOverlay(lastViewportRef.current);
    }, [redrawCanvas, applyViewportOverlay]);

    useImperativeHandle(
      ref,
      () => ({
        updateViewport: (vp) => {
          applyViewportOverlay(vp);
        },
        setTraceIds: (active, highlightedIds) => {
          traceStateRef.current = { active, ids: highlightedIds };
          redrawCanvas();
        },
      }),
      [applyViewportOverlay, redrawCanvas]
    );

    const clientToGraphPoint = (clientX: number, clientY: number) => {
      const el = canvasRef.current;
      if (!el || !bounds.scale) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      return {
        x: bounds.minX + (localX - (bounds.offsetX ?? 0)) / bounds.scale,
        y: bounds.minY + (localY - (bounds.offsetY ?? 0)) / bounds.scale,
      };
    };

    const handleMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      draggingRef.current = true;
      const pt = clientToGraphPoint(e.clientX, e.clientY);
      onPanToGraphPoint(pt.x, pt.y);
    };

    const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      const pt = clientToGraphPoint(e.clientX, e.clientY);
      onPanToGraphPoint(pt.x, pt.y);
    };

    const handleMouseUp = () => {
      draggingRef.current = false;
    };

    const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const pt = clientToGraphPoint(e.clientX, e.clientY);
      onZoomStep(e.deltaY, pt.x, pt.y);
    };

    // Keep unused import check happy if getPhaseColor referenced in future overlays
    void getPhaseColor;

    return (
      <div
        role="region"
        aria-label="Tree Radar MiniMap"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        style={{
          position: "absolute",
          top: 0,
          right: 12,
          marginTop,
          width,
          height,
          zIndex: 30,
        }}
        className="overflow-hidden rounded-b-xl border border-t-0 border-rpg-border shadow-xl cursor-crosshair select-none"
      >
        <canvas
          ref={canvasRef}
          style={{ width, height }}
          className="block h-full w-full pointer-events-none"
        />

        {overlay === "rings" && (
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full text-rpg-accent opacity-25"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.35"
          >
            <circle cx="50" cy="50" r="16" />
            <circle cx="50" cy="50" r="29" opacity="0.7" />
            <circle cx="50" cy="50" r="42" opacity="0.4" />
            <path d="M50 4v92M4 50h92" opacity="0.5" />
          </svg>
        )}

        {overlay === "grid" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                "linear-gradient(var(--color-rpg-border) 1px, transparent 1px), linear-gradient(90deg, var(--color-rpg-border) 1px, transparent 1px)",
              backgroundSize: "14px 14px",
            }}
          />
        )}

        <div
          ref={viewportBoxRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            borderColor: maskStrokeColor,
            borderWidth: Math.max(1.5, maskStrokeWidth),
            backgroundColor: "color-mix(in srgb, var(--color-rpg-accent) 10%, transparent)",
            willChange: "transform",
          }}
          className="pointer-events-none rounded-sm border"
        />
      </div>
    );
  })
);

export default RadarMiniMap;
