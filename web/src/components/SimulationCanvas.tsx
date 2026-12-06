import { useEffect, useRef, useState, type Dispatch, type KeyboardEvent, type PointerEvent, type SetStateAction } from 'react';
import type { BodyData } from '../../../server/src/physics/simulation.ts';

type Point = [number, number];
type Camera = { x: number; y: number; span: number };
type Gesture = { id: number; x: number; y: number; start: Point; launch: boolean };

interface Props {
  bodies: BodyData[];
  guide: Point[];
  camera: Camera;
  launchMode: boolean;
  enabled: boolean;
  onCamera: Dispatch<SetStateAction<Camera>>;
  onLaunch: (x: number, y: number, vx: number, vy: number) => void;
  onFrame: () => void;
}

const COLORS = ['#eac583', '#81c7ba', '#aebbec', '#e19c87', '#c8a4d5'];
const GRID_STEPS = [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];

export default function SimulationCanvas({ bodies, guide, camera, launchMode, enabled, onCamera, onLaunch, onFrame }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [box, setBox] = useState({ width: 800, height: 500, dpr: 1 });
  const [aim, setAim] = useState<{ from: Point; to: Point } | null>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const { width, height } = element.getBoundingClientRect();
      setBox({ width, height, dpr: Math.min(window.devicePixelRatio || 1, 2) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    function wheel(event: WheelEvent) {
      if (!element) return;
      event.preventDefault();
      const bounds = element.getBoundingClientRect();
      const size = Math.min(bounds.width, bounds.height);
      if (!size) return;
      const offsetX = event.clientX - bounds.left - bounds.width / 2;
      const offsetY = event.clientY - bounds.top - bounds.height / 2;
      const unit = event.deltaMode === 1 ? 12 : event.deltaMode === 2 ? bounds.height : 1;
      const factor = Math.exp(Math.max(-0.65, Math.min(0.65, event.deltaY * unit / 500)));
      onCamera((view) => {
        const span = Math.max(0.15, Math.min(900, view.span * factor));
        const shift = (view.span - span) / size;
        return { x: view.x + offsetX * shift, y: view.y - offsetY * shift, span };
      });
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [onCamera]);

  const scale = Math.min(box.width, box.height) / camera.span;

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context || !scale) return;
    const { width, height, dpr } = box;
    const project = (x: number, y: number): Point => [
      width / 2 + (x - camera.x) * scale,
      height / 2 - (y - camera.y) * scale,
    ];
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.fillStyle = '#141d26';
    context.fillRect(0, 0, width, height);

    const unit = GRID_STEPS.find((step) => step * scale >= 44) ?? 200;
    const spacing = unit * scale;
    const [originX, originY] = project(0, 0);
    context.beginPath();
    context.strokeStyle = '#2a3846';
    context.lineWidth = 1;
    for (let x = originX % spacing; x < width; x += spacing) {
      context.moveTo(x, 0);
      context.lineTo(x, height);
    }
    for (let y = originY % spacing; y < height; y += spacing) {
      context.moveTo(0, y);
      context.lineTo(width, y);
    }
    context.stroke();

    context.beginPath();
    context.strokeStyle = '#415463';
    context.moveTo(0, originY);
    context.lineTo(width, originY);
    context.moveTo(originX, 0);
    context.lineTo(originX, height);
    context.stroke();

    if (guide.length) {
      context.strokeStyle = '#6b818e';
      context.setLineDash([3, 6]);
      context.beginPath();
      guide.forEach(([x, y], index) => {
        const [sx, sy] = project(x, y);
        if (index) context.lineTo(sx, sy);
        else context.moveTo(sx, sy);
      });
      context.stroke();
      context.setLineDash([]);
    }

    for (const body of bodies) {
      if (body.trail.length < 2) continue;
      context.strokeStyle = COLORS[body.id % COLORS.length];
      context.lineWidth = bodies.length > 32 ? 0.9 : 1.7;
      context.globalAlpha = bodies.length > 32 ? 0.28 : 0.63;
      context.beginPath();
      body.trail.forEach(([x, y], index) => {
        const [sx, sy] = project(x, y);
        if (index) context.lineTo(sx, sy);
        else context.moveTo(sx, sy);
      });
      context.stroke();
    }

    context.globalAlpha = 1;
    for (const body of bodies) {
      if (!Number.isFinite(body.x) || !Number.isFinite(body.y)) continue;
      const [x, y] = project(body.x, body.y);
      const radius = Math.max(bodies.length > 32 ? 1.8 : 5, Math.min(16, body.radius * scale));
      context.fillStyle = COLORS[body.id % COLORS.length];
      context.beginPath();
      context.arc(x, y, radius, 0, 2 * Math.PI);
      context.fill();
      if (bodies.length <= 6) {
        context.font = '12px Consolas, monospace';
        context.fillStyle = '#d8e0e5';
        context.fillText(String(body.id + 1), x + radius + 6, y - radius - 2);
      }
    }

    if (aim) {
      const [x, y] = project(...aim.from);
      const [endX, endY] = project(...aim.to);
      const angle = Math.atan2(endY - y, endX - x);
      context.strokeStyle = '#f1d19d';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, 5, 0, 2 * Math.PI);
      context.moveTo(x, y);
      context.lineTo(endX, endY);
      if (Math.hypot(endX - x, endY - y) > 8) {
        context.lineTo(endX - Math.cos(angle - 0.45) * 8, endY - Math.sin(angle - 0.45) * 8);
        context.moveTo(endX, endY);
        context.lineTo(endX - Math.cos(angle + 0.45) * 8, endY - Math.sin(angle + 0.45) * 8);
      }
      context.stroke();
    }

    context.fillStyle = '#acbac3';
    context.font = '11px Consolas, monospace';
    const startX = 18;
    const baseline = height - 21;
    context.strokeStyle = '#acbac3';
    context.beginPath();
    context.moveTo(startX, baseline - 4);
    context.lineTo(startX, baseline);
    context.lineTo(startX + spacing, baseline);
    context.lineTo(startX + spacing, baseline - 4);
    context.stroke();
    context.fillText(unit + ' length units', startX, baseline + 13);
  }, [aim, bodies, box, camera, guide, scale]);

  function position(event: PointerEvent<HTMLCanvasElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect();
    return [camera.x + (event.clientX - bounds.left - box.width / 2) / scale,
      camera.y - (event.clientY - bounds.top - box.height / 2) / scale];
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0 || !scale) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = position(event);
    const launch = launchMode && enabled;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: point, launch };
    if (launch) setAim({ from: point, to: point });
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    if (active.launch) {
      setAim({ from: active.start, to: position(event) });
    } else {
      const dx = (event.clientX - active.x) / scale;
      const dy = (event.clientY - active.y) / scale;
      onCamera((view) => ({ ...view, x: view.x - dx, y: view.y + dy }));
      active.x = event.clientX;
      active.y = event.clientY;
    }
  }

  function finish(event: PointerEvent<HTMLCanvasElement>, placed: boolean) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    gesture.current = null;
    setAim(null);
    if (placed && active.launch) {
      const to = position(event);
      const speedFactor = 1.25;
      onLaunch(...active.start, (to[0] - active.start[0]) * speedFactor, (to[1] - active.start[1]) * speedFactor);
    }
  }

  function handleKey(event: KeyboardEvent<HTMLCanvasElement>) {
    const pan = camera.span / 10;
    const keys: Record<string, Camera> = {
      ArrowLeft: { ...camera, x: camera.x - pan }, ArrowRight: { ...camera, x: camera.x + pan },
      ArrowUp: { ...camera, y: camera.y + pan }, ArrowDown: { ...camera, y: camera.y - pan },
      '+': { ...camera, span: Math.max(0.15, camera.span / 1.25) },
      '-': { ...camera, span: Math.min(900, camera.span * 1.25) },
    };
    if (keys[event.key]) { event.preventDefault(); onCamera(keys[event.key]); }
    if (event.key === 'Home') { event.preventDefault(); onFrame(); }
    if (event.key === 'Enter' && launchMode && enabled) {
      event.preventDefault();
      onLaunch(camera.x, camera.y, 0, 0);
    }
  }

  return (
    <canvas
      ref={canvas}
      className={launchMode ? 'orbital-field launch-field' : 'orbital-field'}
      width={Math.round(box.width * box.dpr)}
      height={Math.round(box.height * box.dpr)}
      tabIndex={0}
      role="application"
      aria-label="Simulation field"
      aria-describedby="field-help"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={(event) => finish(event, true)}
      onPointerCancel={(event) => finish(event, false)}
      onLostPointerCapture={(event) => finish(event, false)}
      onKeyDown={handleKey}
    />
  );
}
