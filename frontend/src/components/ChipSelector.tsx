import React, { useState } from "react";
import { Check, Plus } from "lucide-react";

interface ChipSelectorProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (updated: string[]) => void;
  multi?: boolean;
  allowCustom?: boolean;
  customPlaceholder?: string;
}

export const ChipSelector: React.FC<ChipSelectorProps> = ({
  label,
  options,
  selected,
  onChange,
  multi = true,
  allowCustom = true,
  customPlaceholder = "Add custom item..."
}) => {
  const [customVal, setCustomVal] = useState("");
  const [showInput, setShowInput] = useState(false);

  const toggleItem = (item: string) => {
    if (multi) {
      if (selected.includes(item)) {
        onChange(selected.filter(s => s !== item));
      } else {
        onChange([...selected, item]);
      }
    } else {
      onChange(selected[0] === item ? [] : [item]);
    }
  };

  const handleAddCustom = () => {
    const trimmed = customVal.trim();
    if (!trimmed) return;
    if (multi) {
      if (!selected.includes(trimmed)) onChange([...selected, trimmed]);
    } else {
      onChange([trimmed]);
    }
    setCustomVal("");
    setShowInput(false);
  };

  // Include any previously selected custom values so they remain visible as chips
  const allOptions = Array.from(new Set([...options, ...selected]));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-slate-700">{label}</label>
        {multi && selected.length > 0 && (
          <span className="text-[11px] text-blue-600 font-medium">{selected.length} selected</span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {allOptions.map(opt => {
          const isSelected = selected.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              onClick={() => toggleItem(opt)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border transition flex items-center gap-1 ${
                isSelected
                  ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                  : "bg-white text-slate-700 border-slate-300 hover:border-blue-400 hover:bg-blue-50/50"
              }`}
            >
              {isSelected && <Check size={12} />}
              {opt}
            </button>
          );
        })}

        {allowCustom && !showInput && (
          <button
            type="button"
            onClick={() => setShowInput(true)}
            className="px-2.5 py-1 rounded-full text-xs font-medium border border-dashed border-slate-400 text-slate-600 hover:bg-slate-100 flex items-center gap-1"
          >
            <Plus size={12} /> Other
          </button>
        )}
      </div>

      {allowCustom && showInput && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            placeholder={customPlaceholder}
            className="border border-slate-300 rounded px-2.5 py-1 text-xs flex-1 focus:outline-none focus:border-blue-500"
            value={customVal}
            onChange={e => setCustomVal(e.target.value)}
            onKeyDown={e => e.key === "Enter" && (e.preventDefault(), handleAddCustom())}
          />
          <button
            type="button"
            onClick={handleAddCustom}
            className="px-2.5 py-1 bg-slate-800 text-white rounded text-xs"
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => setShowInput(false)}
            className="px-2 py-1 text-slate-500 text-xs"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
};