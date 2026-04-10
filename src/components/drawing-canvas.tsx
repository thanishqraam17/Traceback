"use client"

import { Fragment } from "react"
import { Stage, Layer, Rect, Circle, Line, Text } from "react-konva"

type RectShape = {
  id: string
  shapeType: "rect"
  x: number
  y: number
  width: number
  height: number
  color: string
}

type CircleShape = {
  id: string
  shapeType: "circle"
  x: number
  y: number
  radius: number
  color: string
}

type LineShape = {
  id: string
  shapeType: "line"
  points: number[]
  color: string
}

type CanvasShape = RectShape | CircleShape | LineShape
type CursorPosition = { x: number; y: number; name?: string }

interface DrawingCanvasProps {
  events: unknown[]
  width: number
  height: number
  canvasShapes: CanvasShape[]
  cursors: Record<string, CursorPosition>
  onMouseDown: (e: any) => void
  onMouseMove: (e: any) => void
  onMouseUp: () => void
}

export function DrawingCanvas({
  width,
  height,
  canvasShapes,
  cursors,
  onMouseDown,
  onMouseMove,
  onMouseUp,
}: DrawingCanvasProps) {
  return (
    <div className="relative bg-[#09090b] w-full h-full overflow-hidden">
      <Stage width={width} height={height} onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp}>
        <Layer>
          {Object.entries(cursors).map(([socketId, cursor]) => (
            <Fragment key={socketId}>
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
                text={cursor.name || `User ${socketId.slice(-4)}`}
                fontSize={12}
                fill="#ef4444"
                opacity={0.8}
              />
            </Fragment>
          ))}

          {canvasShapes.map((shape) => {
            if (shape.shapeType === "rect") {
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
              )
            }

            if (shape.shapeType === "circle") {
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
              )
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
            )
          })}
        </Layer>
      </Stage>
    </div>
  )
}
