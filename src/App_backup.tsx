import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Stage, Layer, Rect, Circle, Line, Text } from 'react-konva';
import { Pencil, Square, Circle as CircleIcon, Eraser, Play } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { debounce } from 'lodash';
import { io } from 'socket.io-client';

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
  const [isPlaying, setIsPlaying] = useState(false);
  const [cursors, setCursors] = useState<CursorsState>({});
  const latestEventIdRef = useRef<string | null>(null);
  const [stageSize, setStageSize] = useState({
    width: Math.max(window.innerWidth - 64, 0),
    height: Math.max(window.innerHeight - 80, 0),
  });
  const savedCount = useRef(0);
  const eventLogRef = useRef<CanvasEvent[]>([]);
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
    const fetchHistory = async () => {
      try {
        const res = await fetch('http://localhost:5000/api/events');
        if (res.ok) {
          const data: unknown = await res.json();
          if (Array.isArray(data)) {
            const normalized = data
              .map((item) => normalizeEvent(item))
              .filter((item): item is CanvasEvent => item !== null);
            setEventLog(normalized);
            setCurrentEventIndex(normalized.length);
            savedCount.current = normalized.length;
            console.log('FETCH_SUCCESS', normalized.length);
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
            return;
          }
        }
        const localRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (localRaw) {
          const localData: unknown = JSON.parse(localRaw);
          if (Array.isArray(localData)) {
            const normalizedLocal = localData
              .map((item) => normalizeEvent(item))
              .filter((item): item is CanvasEvent => item !== null);
            setEventLog(normalizedLocal);
            setCurrentEventIndex(normalizedLocal.length);
            savedCount.current = normalizedLocal.length;
            console.log('FETCH_SUCCESS', normalizedLocal.length);
          }
        }
      } catch (err) {
        console.error('Failed to load history:', err);
        const localRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (localRaw) {
          const localData: unknown = JSON.parse(localRaw);
          if (Array.isArray(localData)) {
            const normalizedLocal = localData
              .map((item) => normalizeEvent(item))
              .filter((item): item is CanvasEvent => item !== null);
            setEventLog(normalizedLocal);
            setCurrentEventIndex(normalizedLocal.length);
            savedCount.current = normalizedLocal.length;
            console.log('FETCH_SUCCESS', normalizedLocal.length);
          }
        }
      }
    };

    fetchHistory();
  }, []);

  useEffect(() => {
    eventLogRef.current = eventLog;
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
        width: Math.max(window.innerWidth - 64, 0),
        height: Math.max(window.innerHeight - 80, 0),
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
    // Allow drawing only when at the end of the timeline
    if (currentEventIndex !== eventLog.length) {
      // Auto-advance to the end when trying to draw
      setCurrentEventIndex(eventLog.length);
      return;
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

  const isActive = (tool: Tool) => activeTool === tool;

  return (
    <div className="flex h-screen w-screen bg-zinc-950 overflow-hidden">
      <div className="w-16 bg-zinc-900/50 flex flex-col items-center py-4 gap-6">
        <button
          onClick={() => setActiveTool('pencil')}
          className={`p-3 rounded-xl transition ${isActive('pencil') ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'}`}
        >
          <Pencil size={20} />
        </button>
        <button
          onClick={() => setActiveTool('rect')}
          className={`p-3 rounded-xl transition ${isActive('rect') ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'}`}
        >
          <Square size={20} />
        </button>
        <button
          onClick={() => setActiveTool('circle')}
          className={`p-3 rounded-xl transition ${isActive('circle') ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'}`}
        >
          <CircleIcon size={20} />
        </button>
        <button
          onClick={() => setActiveTool('eraser')}
          className={`p-3 rounded-xl transition mt-auto ${isActive('eraser') ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'}`}
        >
          <Eraser size={20} />
        </button>

        {/* Neon Color Palette */}
        <div className="flex flex-col gap-2 mt-4">
          {['#00ffff', '#ff00ff', '#ffff00', '#00ff00', '#ff0000', '#ffffff'].map((color) => (
            <button
              key={color}
              onClick={() => setSelectedColor(color)}
              className={`w-8 h-8 rounded-full transition-all duration-200 ${
                selectedColor === color 
                  ? 'ring-2 ring-white scale-110' 
                  : 'hover:scale-105'
              }`}
              style={{ 
                backgroundColor: color,
                boxShadow: selectedColor === color 
                  ? `0 0 20px ${color}, 0 0 40px ${color}` 
                  : `0 0 10px ${color}`
              }}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 relative bg-zinc-900 w-full h-full overflow-hidden">
        <Stage
          width={stageSize.width}
          height={stageSize.height}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
        >
          <Layer>
            {/* Render ghost cursors for other users */}
            {Object.entries(cursors).map(([socketId, cursor]) => (
              <React.Fragment key={socketId}>
                <Circle
                  x={cursor.x}
                  y={cursor.y}
                  radius={8}
                  fill="#ef4444"
                  opacity={0.7}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                <Text
                  x={cursor.x + 12}
                  y={cursor.y - 8}
                  text={`User ${socketId.slice(-4)}`}
                  fontSize={12}
                  fill="#ef4444"
                  opacity={0.8}
                />
              </React.Fragment>
            ))}
            
            {canvasShapes.map((shape) => {
              if (shape.shapeType === 'rect') {
                return (
                  <Rect
                    key={shape.id}
                    x={shape.x}
                    y={shape.y}
                    width={shape.width}
                    height={shape.height}
                    fill={shape.color}
                    opacity={0.85}
                    cornerRadius={4}
                    shadowEnabled={true}
                    shadowColor={shape.color}
                    shadowBlur={20}
                    shadowOffsetX={0}
                    shadowOffsetY={0}
                  />
                );
              }

              if (shape.shapeType === 'circle') {
                return (
                  <Circle
                    key={shape.id}
                    x={shape.x}
                    y={shape.y}
                    radius={shape.radius}
                    fill={shape.color}
                    opacity={0.85}
                    shadowEnabled={true}
                    shadowColor={shape.color}
                    shadowBlur={20}
                    shadowOffsetX={0}
                    shadowOffsetY={0}
                  />
                );
              }

              return (
                <Line
                  key={shape.id}
                  points={shape.points}
                  stroke={shape.color}
                  strokeWidth={4}
                  lineCap="round"
                  lineJoin="round"
                  tension={0.2}
                  shadowEnabled={true}
                  shadowColor={shape.color}
                  shadowBlur={15}
                  shadowOffsetX={0}
                  shadowOffsetY={0}
                />
              );
            })}
          </Layer>
        </Stage>

        <div className="absolute z-20 bottom-0 left-0 right-0 h-20 border-t border-zinc-800 bg-zinc-900/80 backdrop-blur-md flex items-center px-6 gap-6 pointer-events-auto">
          <button 
            onClick={() => {
              setCurrentEventIndex(eventLog.length);
              setIsPlaying(false);
            }}
            className={`p-3 rounded-full transition ${
              currentEventIndex === eventLog.length 
                ? 'bg-green-600 hover:bg-green-500 text-white' 
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            <Play size={20} fill="currentColor" />
          </button>

          <input
            type="range"
            min="0"
            max={eventLog.length}
            value={currentEventIndex}
            onChange={(e) => setCurrentEventIndex(Number(e.target.value))}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="flex-1 h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
          />

          <div className="font-mono text-sm text-zinc-400 min-w-[120px] text-right">
            Event: {currentEventIndex} / {eventLog.length}
          </div>
        </div>
      </div>
    </div>
  );
}
