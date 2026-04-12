import { useRef, useEffect, useState } from 'react';

interface BodyData {
  id: number;
  mass: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  trail: [number, number][];
  active?: boolean;
}

interface SimulationCanvasProps {
  bodies: BodyData[];
  onCanvasClick: (x: number, y: number) => void;
  fps: number;
  bodyCount: number;
  connected: boolean;
}

interface Camera {
  x: number;
  y: number;
  zoom: number;
}

function SimulationCanvas({ bodies, onCanvasClick, fps, bodyCount, connected }: SimulationCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [camera, setCamera] = useState<Camera>({ x: 2, y: 0, zoom: 150 });
  const isDragging = useRef(false);
  const lastMouse = useRef({ x: 0, y: 0 });
  const frameRef = useRef(0);

  // World to screen coordinates
  const worldToScreen = (wx: number, wy: number, width: number, height: number) => {
    const sx = width / 2 + (wx - camera.x) * camera.zoom;
    const sy = height / 2 - (wy - camera.y) * camera.zoom; // Flip Y
    return { sx, sy };
  };

  // Screen to world coordinates
  const screenToWorld = (sx: number, sy: number, width: number, height: number) => {
    const wx = (sx - width / 2) / camera.zoom + camera.x;
    const wy = -(sy - height / 2) / camera.zoom + camera.y;
    return { wx, wy };
  };

  // Draw simulation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const width = canvas.width;
    const height = canvas.height;
    frameRef.current++;
    
    console.log(`🎨 Drawing ${bodies.length} bodies, frame ${frameRef.current}`);
    
    // Background with subtle gradient
    const gradient = ctx.createRadialGradient(width/2, height/2, 0, width/2, height/2, width/2);
    gradient.addColorStop(0, '#0a0a1a');
    gradient.addColorStop(1, '#000005');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    
    // Draw subtle grid
    ctx.strokeStyle = 'rgba(50, 50, 100, 0.1)';
    ctx.lineWidth = 1;
    const gridSize = camera.zoom * 2;
    const offsetX = (-camera.x * camera.zoom) % gridSize;
    const offsetY = (camera.y * camera.zoom) % gridSize;
    
    for (let x = offsetX; x < width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = offsetY; y < height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    
    // Clear with slight fade for motion blur effect
    // (This is handled by the background fill above)
    
    // Draw trails (from backend data)
    bodies.forEach(body => {
      if (!body.trail || body.trail.length < 2) return;
      
      ctx.beginPath();
      ctx.lineWidth = 1.5;
      
      for (let i = 1; i < body.trail.length; i++) {
        const { sx: sx1, sy: sy1 } = worldToScreen(body.trail[i-1][0], body.trail[i-1][1], width, height);
        const { sx: sx2, sy: sy2 } = worldToScreen(body.trail[i][0], body.trail[i][1], width, height);
        
        const alpha = i / body.trail.length;
        ctx.strokeStyle = `hsla(${(body.id * 60) % 360}, 70%, 60%, ${alpha * 0.6})`;
        
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
      }
    });
    
    // Draw bodies
    bodies.forEach(body => {
      const { sx, sy } = worldToScreen(body.x, body.y, width, height);
      const radius = Math.max(body.radius * camera.zoom, 3);
      
      // Strong glow effect
      const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius * 4);
      const hue = (body.id * 60) % 360;
      gradient.addColorStop(0, `hsla(${hue}, 100%, 90%, 1)`);
      gradient.addColorStop(0.2, `hsla(${hue}, 90%, 60%, 0.8)`);
      gradient.addColorStop(0.5, `hsla(${hue}, 80%, 50%, 0.3)`);
      gradient.addColorStop(1, `hsla(${hue}, 60%, 30%, 0)`);
      
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 4, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();
      
      // Core (bright center)
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = `hsl(${hue}, 100%, 95%)`;
      ctx.fill();
      
      // Body label
      if (camera.zoom > 20) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.font = '10px monospace';
        ctx.fillText(`#${body.id}`, sx + radius * 2, sy - radius * 2);
      }
    });
    
    // Show message if no bodies
    if (bodies.length === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Click ▶ Play or select a preset to start', width / 2, height / 2);
      ctx.textAlign = 'left';
    }
    
    // Draw FPS and body count
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = '12px monospace';
    ctx.fillText(`FPS: ${fps}`, 10, 20);
    ctx.fillText(`Bodies: ${bodyCount}`, 10, 35);
    ctx.fillText(`Zoom: ${camera.zoom.toFixed(0)}`, 10, 50);
    
    // Connection status
    const statusColor = connected ? '#0f0' : '#f00';
    ctx.fillStyle = statusColor;
    ctx.beginPath();
    ctx.arc(15, 70, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillText(connected ? 'Connected' : 'Disconnected', 25, 74);
  }, [bodies, camera, fps, bodyCount, worldToScreen]);

  // Handle resize
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight - 80; // Leave space for controls
    };
    
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  // Mouse handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    isDragging.current = true;
    lastMouse.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current) return;
    
    const dx = e.clientX - lastMouse.current.x;
    const dy = e.clientY - lastMouse.current.y;
    
    setCamera(prev => ({
      ...prev,
      x: prev.x - dx / prev.zoom,
      y: prev.y + dy / prev.zoom,
    }));
    
    lastMouse.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const handleClick = (e: React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    
    const { wx, wy } = screenToWorld(sx, sy, canvas.width, canvas.height);
    onCanvasClick(wx, wy);
  };

  const handleWheel = (e: React.WheelEvent) => {
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    setCamera(prev => ({
      ...prev,
      zoom: Math.max(5, Math.min(500, prev.zoom * zoomFactor)),
    }));
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%', cursor: isDragging.current ? 'grabbing' : 'crosshair' }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onClick={handleClick}
      onWheel={handleWheel}
    />
  );
}

export default SimulationCanvas;
