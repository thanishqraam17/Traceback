"use client"

import { Pencil, Square, Circle, Eraser } from "lucide-react"
import { cn } from "../lib/utils"

type Tool = "pencil" | "rect" | "circle" | "eraser"

interface FloatingDockProps {
  currentTool: Tool
  onToolChange: (tool: Tool) => void
  currentColor: string
  onColorChange: (color: string) => void
}

const tools: { id: Tool; icon: React.ComponentType<{ className?: string }>; label: string }[] = [
  { id: "pencil", icon: Pencil, label: "Pencil" },
  { id: "rect", icon: Square, label: "Rectangle" },
  { id: "circle", icon: Circle, label: "Circle" },
  { id: "eraser", icon: Eraser, label: "Eraser" },
]

const colors = [
  "#ef4444", // Red
  "#f97316", // Orange
  "#eab308", // Yellow
  "#22c55e", // Green
  "#06b6d4", // Cyan
  "#3b82f6", // Blue
  "#8b5cf6", // Purple
  "#ec4899", // Pink
  "#ffffff", // White
]

export function FloatingDock({
  currentTool,
  onToolChange,
  currentColor,
  onColorChange,
}: FloatingDockProps) {
  return (
    <div className="flex items-center gap-1 px-3 py-2 rounded-2xl bg-zinc-900/80 backdrop-blur-xl border border-zinc-800/50 shadow-2xl shadow-black/50">
        {/* Tools Section */}
        <div className="flex items-center gap-1 pr-3 border-r border-zinc-700/50">
          {tools.map((tool) => {
            const Icon = tool.icon
            return (
              <button
                key={tool.id}
                onClick={() => onToolChange(tool.id)}
                className={cn(
                  "p-2.5 rounded-xl transition-all duration-200",
                  "hover:bg-zinc-700/50",
                  currentTool === tool.id
                    ? "bg-zinc-700 text-white shadow-lg shadow-black/30"
                    : "text-zinc-400 hover:text-zinc-200"
                )}
                title={tool.label}
              >
                <Icon className="w-5 h-5" />
              </button>
            )
          })}
        </div>

        {/* Color Palette Section */}
        <div className="flex items-center gap-1.5 pl-3">
          {colors.map((color) => (
            <button
              key={color}
              onClick={() => onColorChange(color)}
              className={cn(
                "w-6 h-6 rounded-full transition-all duration-200",
                "hover:scale-110 hover:ring-2 hover:ring-white/30",
                currentColor === color && "ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-110"
              )}
              style={{ backgroundColor: color }}
              title={color}
            />
          ))}
        </div>
      </div>
  )
}
