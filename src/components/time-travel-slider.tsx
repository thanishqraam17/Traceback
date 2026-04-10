"use client"

import { History } from "lucide-react"

interface TimeTravelSliderProps {
  totalEvents: number
  currentFrame: number
  setFrame: (frame: number) => void
}

export function TimeTravelSlider({
  totalEvents,
  currentFrame,
  setFrame,
}: TimeTravelSliderProps) {
  const percentage = totalEvents > 0 ? (currentFrame / totalEvents) * 100 : 0

  return (
    <div>
      <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-zinc-900 border border-zinc-700 shadow-xl">
        <History className="w-4 h-4 text-zinc-400" />
        
        <div className="relative w-48 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
          {/* Progress fill */}
          <div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-zinc-500 to-zinc-400 rounded-full transition-all duration-75"
            style={{ width: `${percentage}%` }}
          />
          
          {/* Interactive slider */}
          <input
            type="range"
            min={0}
            max={Math.max(0, totalEvents)}
            value={currentFrame}
            onChange={(e) => setFrame(Number(e.target.value))}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            disabled={totalEvents === 0}
          />
        </div>

        <span className="text-xs font-mono text-zinc-500 min-w-[60px] text-right">
          {currentFrame} / {Math.max(0, totalEvents)}
        </span>
      </div>
    </div>
  )
}
