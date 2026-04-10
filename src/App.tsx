import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { debounce } from 'lodash';
import { io } from 'socket.io-client';
import { FloatingDock } from './components/floating-dock';
import { DrawingCanvas } from './components/drawing-canvas';
import { TimeTravelSlider } from './components/time-travel-slider';

type Tool = 'rect' | 'circle' | 'pencil' | 'eraser';
type EventType = 'ADD_SHAPE' | 'UPDATE_SHAPE' | 'DELETE_SHAPE' | 'ADD_RECT' | 'UPDATE_RECT';
type ShapeType = 'rect' | 'circle' | 'line';

type RectShape = {
  id: string;
  shapeType: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
};

type CircleShape = {
  id: string;
  shapeType: 'circle';
  x: number;
  y: number;
  radius: number;
  color: string;
};

type LineShape = {
  id: string;
  shapeType: 'line';
  points: number[];
  color: string;
};

type CanvasShape = RectShape | CircleShape | LineShape;
type CanvasEvent = { id: string; timestamp: number; type: EventType; payload: CanvasShape | { id: string } };

type CursorPosition = { x: number; y: number; name?: string };
type CursorsState = { [socketId: string]: CursorPosition };

// Initialize socket connection outside component
const socket = io('http://localhost:5000');

const resolveShapeType = (payload: any): ShapeType => {
  if (Array.isArray(payload?.points)) return 'line';
  if (typeof payload?.radius === 'number') return 'circle';
  return 'rect';
};

const normalizeShapePayload = (payload: any): CanvasShape | null => {
  if (!payload || typeof payload !== 'object' || typeof payload.id !== 'string') return null;
  const shapeType = resolveShapeType(payload);
  const color = typeof payload.color === 'string' ? payload.color : '#3b82f6';

  if (shapeType === 'line') {
    return {
      id: payload.id,
      shapeType: 'line',
      points: Array.isArray(payload.points) ? payload.points : [],
      color,
    };
  }

  if (shapeType === 'circle') {
    return {
      id: payload.id,
      shapeType: 'circle',
      x: typeof payload.x === 'number' ? payload.x : 0,
      y: typeof payload.y === 'number' ? payload.y : 0,
      radius: typeof payload.radius === 'number' ? payload.radius : 0,
      color,
    };
  }

  return {
    id: payload.id,
    shapeType: 'rect',
    x: typeof payload.x === 'number' ? payload.x : 0,
    y: typeof payload.y === 'number' ? payload.y : 0,
    width: typeof payload.width === 'number' ? payload.width : 0,
    height: typeof payload.height === 'number' ? payload.height : 0,
    color,
  };
};

const normalizeEvent = (raw: any): CanvasEvent | null => {
  if (!raw || typeof raw !== 'object') return null;
  const type: EventType = raw.type === 'ADD_RECT'
    ? 'ADD_SHAPE'
    : raw.type === 'UPDATE_RECT'
      ? 'UPDATE_SHAPE'
      : raw.type;
  if (type === 'DELETE_SHAPE') {
    if (!raw.payload || typeof raw.payload.id !== 'string') return null;
    return {
      id: typeof raw.id === 'string' ? raw.id : uuidv4(),
      timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : Date.now(),
      type,
      payload: { id: raw.payload.id },
    };
  }
  if (type !== 'ADD_SHAPE' && type !== 'UPDATE_SHAPE') return null;
  const payload = normalizeShapePayload(raw.payload);
  if (!payload) return null;

  return {
    id: typeof raw.id === 'string' ? raw.id : uuidv4(),
    timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : Date.now(),
    type,
    payload,
  };
};

export default function App() {
  const [eventLog, setEventLog] = useState<CanvasEvent[]>([]);
  const [activeTool, setActiveTool] = useState<Tool>('rect');
  const [selectedColor, setSelectedColor] = useState('#00ffff');
  const [currentEventIndex, setCurrentEventIndex] = useState(0);
  const [isDrawing, setIsDrawing] = useState(false);
  const [cursors, setCursors] = useState<CursorsState>({});
  const latestEventIdRef = useRef<string | null>(null);
  const [stageSize, setStageSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const savedCount = useRef(0);
  const eventLogRef = useRef<CanvasEvent[]>([]);
  const didInitLocalSyncRef = useRef(false);
  const activeShapeIdRef = useRef<string | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const LOCAL_STORAGE_KEY = 'time-traveler-event-log';

  const canvasShapes = useMemo(() => {
    const replay = eventLog.slice(0, currentEventIndex);
    const shapeMap = new Map<string, CanvasShape>();

    replay.forEach((event) => {
      if (event.type === 'DELETE_SHAPE') {
        shapeMap.delete(event.payload.id);
        return;
      }
      if (event.type === 'ADD_SHAPE' || event.type === 'ADD_RECT') {
        shapeMap.set(event.payload.id, event.payload as CanvasShape);
        return;
      }

      const existing = shapeMap.get(event.payload.id);
      if (!existing) return;
      shapeMap.set(event.payload.id, { ...existing, ...(event.payload as CanvasShape) } as CanvasShape);
    });

    return Array.from(shapeMap.values());
  }, [eventLog, currentEventIndex]);

  const syncToServer = useCallback(
    debounce(async (currentLog: CanvasEvent[], lastSaved: number) => {
      const newEvents = currentLog.slice(lastSaved);
      if (newEvents.length === 0) return;

      try {
        const res = await fetch('http://localhost:5000/api/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newEvents),
        });
        if (res.ok) {
          savedCount.current = currentLog.length;
          console.log('Saved', newEvents.length, 'events to server');
        }
      } catch (err) {
        console.error('Failed to save events:', err);
      }
    }, 100), // Reduced from 300ms to 100ms for faster persistence
    []
  );

  useEffect(() => {
    const readLocalHistory = (): CanvasEvent[] => {
      try {
        const localRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (!localRaw) return [];
        const localData: unknown = JSON.parse(localRaw);
        if (!Array.isArray(localData)) return [];
        return localData
          .map((item) => normalizeEvent(item))
          .filter((item): item is CanvasEvent => item !== null);
      } catch (err) {
        console.error('Failed to parse local history:', err);
        return [];
      }
    };

    const applyHistory = (events: CanvasEvent[]) => {
      setEventLog(events);
      setCurrentEventIndex(events.length);
      savedCount.current = events.length;
      console.log('FETCH_SUCCESS', events.length);
    };

    const localEvents = readLocalHistory();
    if (localEvents.length > 0) {
      applyHistory(localEvents);
    }
    const fetchHistory = async () => {
      try {
        const res = await fetch('http://localhost:5000/api/events');
        if (res.ok) {
          const data: unknown = await res.json();
          if (Array.isArray(data)) {
            const normalizedServer = data
              .map((item) => normalizeEvent(item))
              .filter((item): item is CanvasEvent => item !== null);
            if (normalizedServer.length > 0) {
              applyHistory(normalizedServer);
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalizedServer));
              return;
            }
            if (localEvents.length > 0) {
              return;
            }
            applyHistory([]);
            return;
          }
        }
        if (localEvents.length > 0) {
          return;
        }
      } catch (err) {
        console.error('Failed to load history:', err);
        if (localEvents.length > 0) {
          return;
        }
      }
    };

    void fetchHistory();
  }, []);

  useEffect(() => {
    eventLogRef.current = eventLog;
    if (!didInitLocalSyncRef.current) {
      didInitLocalSyncRef.current = true;
      return;
    }
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(eventLog));
  }, [eventLog]);

  useEffect(() => {
    if (eventLog.length > savedCount.current) {
      syncToServer(eventLog, savedCount.current);
    }
  }, [eventLog, syncToServer]);

  const flushUnsavedEvents = useCallback(async () => {
    const currentLog = eventLogRef.current;
    const unsaved = currentLog.slice(savedCount.current);
    if (unsaved.length === 0) return;
    try {
      const payload = JSON.stringify(unsaved);
      console.log('Flushing', unsaved.length, 'unsaved events');
      
      // Try sendBeacon first (best for page unload)
      if (navigator.sendBeacon) {
        const blob = new Blob([payload], { type: 'application/json' });
        const sent = navigator.sendBeacon('http://localhost:5000/api/events', blob);
        if (sent) {
          savedCount.current = currentLog.length;
          console.log('Sent via sendBeacon');
          return;
        }
      }
      
      // Fallback to regular fetch
      const res = await fetch('http://localhost:5000/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      });
      if (res.ok) {
        savedCount.current = currentLog.length;
        console.log('Sent via fetch');
      }
    } catch (err) {
      console.error('Flush failed:', err);
    }
  }, []);

  useEffect(() => {
    return () => {
      syncToServer.cancel();
      void flushUnsavedEvents();
    };
  }, [syncToServer, flushUnsavedEvents]);

  useEffect(() => {
    const onBeforeUnload = () => {
      void flushUnsavedEvents();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushUnsavedEvents();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushUnsavedEvents]);

  useEffect(() => {
    const onResize = () => {
      setStageSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    setCurrentEventIndex(eventLog.length);
  }, [eventLog.length]);

  // Listen for real-time events from other users
  useEffect(() => {
    const handleNewEvent = (remoteEvent: CanvasEvent) => {
      // Prevent infinite loops: ignore events we just sent
      if (remoteEvent.id === latestEventIdRef.current) {
        latestEventIdRef.current = null;
        return;
      }

      // Prevent duplicate events
      const eventExists = eventLog.some(event => event.id === remoteEvent.id);
      if (eventExists) return;

      console.log('Received remote event:', remoteEvent.id);
      setEventLog(prev => [...prev, remoteEvent]);
    };

    const handleCursorUpdate = (cursorData: { socketId: string; x: number; y: number; name?: string }) => {
      const { socketId, ...position } = cursorData;
      setCursors(prev => ({
        ...prev,
        [socketId]: position
      }));
    };

    const handleCursorDisconnect = ({ socketId }: { socketId: string }) => {
      setCursors(prev => {
        const newCursors = { ...prev };
        delete newCursors[socketId];
        return newCursors;
      });
    };

    socket.on('new-event', handleNewEvent);
    socket.on('cursor-update', handleCursorUpdate);
    socket.on('cursor-disconnect', handleCursorDisconnect);

    return () => {
      socket.off('new-event', handleNewEvent);
      socket.off('cursor-update', handleCursorUpdate);
      socket.off('cursor-disconnect', handleCursorDisconnect);
    };
  }, [eventLog]);

  const handleMouseDown = (e: any) => {
    // Auto-advance to the end of timeline if not already there
    if (currentEventIndex !== eventLog.length) {
      setCurrentEventIndex(eventLog.length);
      // Don't return - allow drawing to proceed after advancing
    }
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    if (activeTool === 'eraser') {
      const findHitShapeId = (x: number, y: number): string | null => {
        for (let idx = canvasShapes.length - 1; idx >= 0; idx -= 1) {
          const shape = canvasShapes[idx];
          if (shape.shapeType === 'rect') {
            const left = Math.min(shape.x, shape.x + shape.width);
            const right = Math.max(shape.x, shape.x + shape.width);
            const top = Math.min(shape.y, shape.y + shape.height);
            const bottom = Math.max(shape.y, shape.y + shape.height);
            if (x >= left && x <= right && y >= top && y <= bottom) return shape.id;
          } else if (shape.shapeType === 'circle') {
            const dx = x - shape.x;
            const dy = y - shape.y;
            if (dx * dx + dy * dy <= shape.radius * shape.radius) return shape.id;
          } else {
            const points = shape.points;
            for (let i = 0; i < points.length - 2; i += 2) {
              const x1 = points[i];
              const y1 = points[i + 1];
              const x2 = points[i + 2];
              const y2 = points[i + 3];
              const dx = x2 - x1;
              const dy = y2 - y1;
              const len2 = dx * dx + dy * dy;
              const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
              const projX = x1 + t * dx;
              const projY = y1 + t * dy;
              const dist = Math.hypot(x - projX, y - projY);
              if (dist <= 8) return shape.id;
            }
          }
        }
        return null;
      };

      const hitId = findHitShapeId(pointer.x, pointer.y);
      if (!hitId) return;
      const deleteEvent: CanvasEvent = {
        id: uuidv4(),
        timestamp: Date.now(),
        type: 'DELETE_SHAPE',
        payload: { id: hitId },
      };
      setEventLog((prev) => {
        const baseLog = currentEventIndex < prev.length ? prev.slice(0, currentEventIndex) : prev;
        if (currentEventIndex < prev.length) {
          savedCount.current = Math.min(savedCount.current, currentEventIndex);
        }
        const newLog = [...baseLog, deleteEvent];
        
        // Broadcast delete event immediately
        latestEventIdRef.current = deleteEvent.id;
        console.log('Broadcasting delete event:', deleteEvent.id);
        socket.emit('new-event', deleteEvent);
        
        return newLog;
      });
      return;
    }

    const shapeId = uuidv4();
    activeShapeIdRef.current = shapeId;
    startPointRef.current = { x: pointer.x, y: pointer.y };
    setIsDrawing(true);

    let payload: CanvasShape;
    if (activeTool === 'circle') {
      payload = {
        id: shapeId,
        shapeType: 'circle',
        x: pointer.x,
        y: pointer.y,
        radius: 0,
        color: selectedColor,
      };
    } else if (activeTool === 'pencil') {
      payload = {
        id: shapeId,
        shapeType: 'line',
        points: [pointer.x, pointer.y],
        color: selectedColor,
      };
    } else {
      payload = {
        id: shapeId,
        shapeType: 'rect',
        x: pointer.x,
        y: pointer.y,
        width: 0,
        height: 0,
        color: selectedColor,
      };
    }

    const addEvent: CanvasEvent = {
      id: uuidv4(),
      timestamp: Date.now(),
      type: 'ADD_SHAPE',
      payload,
    };

    setEventLog((prev) => {
      const baseLog = currentEventIndex < prev.length ? prev.slice(0, currentEventIndex) : prev;
      if (currentEventIndex < prev.length) {
        savedCount.current = Math.min(savedCount.current, currentEventIndex);
      }
      const newLog = [...baseLog, addEvent];
      
      // Broadcast add event immediately
      latestEventIdRef.current = addEvent.id;
      console.log('Broadcasting add event:', addEvent.id);
      socket.emit('new-event', addEvent);
      
      return newLog;
    });
  };

  const handleMouseMove = (e: any) => {
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;

    // Emit cursor position to other users
    socket.emit('cursor-move', { x: pointer.x, y: pointer.y });

    if (!isDrawing || !activeShapeIdRef.current) return;

    const activeShape = canvasShapes.find((shape) => shape.id === activeShapeIdRef.current);
    if (!activeShape) return;

    let updatePayload: CanvasShape;
    if (activeShape.shapeType === 'rect') {
      updatePayload = {
        ...activeShape,
        width: pointer.x - activeShape.x,
        height: pointer.y - activeShape.y,
      };
    } else if (activeShape.shapeType === 'circle') {
      const start = startPointRef.current;
      if (!start) return;
      updatePayload = {
        ...activeShape,
        radius: Math.hypot(pointer.x - start.x, pointer.y - start.y),
      };
    } else {
      updatePayload = {
        ...activeShape,
        points: [...activeShape.points, pointer.x, pointer.y],
      };
    }

    const updateEvent: CanvasEvent = {
      id: uuidv4(),
      timestamp: Date.now(),
      type: 'UPDATE_SHAPE',
      payload: updatePayload,
    };

    setEventLog((prev) => {
      const newLog = [...prev, updateEvent];
      
      // Broadcast update event immediately (but throttle to avoid spam)
      if (updateEvent.id !== latestEventIdRef.current) {
        latestEventIdRef.current = updateEvent.id;
        console.log('Broadcasting update event:', updateEvent.id);
        socket.emit('new-event', updateEvent);
      }
      
      return newLog;
    });
  };

  const handleMouseUp = () => {
    setIsDrawing(false);
    activeShapeIdRef.current = null;
    startPointRef.current = null;
    
    // Events are now broadcast immediately when created, no need to emit here
    
    // Immediate sync on mouse up for better persistence
    void flushUnsavedEvents();
  };
  const currentFrame = currentEventIndex;
  const setFrame = setCurrentEventIndex;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#09090b]">
      {/* Base Layer: Full-Screen Canvas */}
      <div className="absolute inset-0 z-0">
        <DrawingCanvas
          events={eventLog}
          width={stageSize.width}
          height={stageSize.height}
          canvasShapes={canvasShapes}
          cursors={cursors}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
        />
      </div>

      {/* Top Layer: TimeTravelSlider */}
      <div style={{ position: 'fixed', top: '16px', left: '0', right: '0', zIndex: 100, display: 'flex', justifyContent: 'center' }}>
        <div style={{ backgroundColor: 'rgba(24, 24, 27, 0.9)', backdropFilter: 'blur(12px)', border: '1px solid rgba(39, 39, 42, 0.5)', borderRadius: '9999px', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.5)' }}>
          <span style={{ fontSize: '12px', color: '#a1a1aa' }}>{currentFrame} / {eventLog.length}</span>
          <input
            type="range"
            min={0}
            max={eventLog.length}
            value={currentFrame}
            onChange={(e) => setCurrentEventIndex(Number(e.target.value))}
            style={{ width: '200px', accentColor: '#3b82f6' }}
          />
        </div>
      </div>

      {/* Bottom Layer: FloatingDock */}
      <div style={{ position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)', zIndex: 100 }}>
        <div style={{ backgroundColor: 'rgba(24, 24, 27, 0.9)', backdropFilter: 'blur(12px)', border: '1px solid rgba(39, 39, 42, 0.5)', borderRadius: '16px', padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '4px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
          {/* Tools */}
          <div style={{ display: 'flex', gap: '4px', paddingRight: '12px', borderRight: '1px solid rgba(39, 39, 42, 0.5)' }}>
            {['pencil', 'rect', 'circle', 'eraser'].map((tool) => (
              <button
                key={tool}
                onClick={() => setActiveTool(tool as Tool)}
                style={{
                  padding: '10px',
                  borderRadius: '12px',
                  backgroundColor: activeTool === tool ? '#27272a' : 'transparent',
                  color: activeTool === tool ? '#ffffff' : '#a1a1aa',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '16px'
                }}
              >
                {tool === 'pencil' ? '✏️' : tool === 'rect' ? '⬜' : tool === 'circle' ? '⭕' : '🧹'}
              </button>
            ))}
          </div>
          
          {/* Colors */}
          <div style={{ display: 'flex', gap: '6px', paddingLeft: '12px' }}>
            {['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#ffffff'].map((color) => (
              <button
                key={color}
                onClick={() => setSelectedColor(color)}
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  backgroundColor: color,
                  border: selectedColor === color ? '2px solid white' : 'none',
                  cursor: 'pointer',
                  transform: selectedColor === color ? 'scale(1.1)' : 'scale(1)',
                  transition: 'transform 0.2s'
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
