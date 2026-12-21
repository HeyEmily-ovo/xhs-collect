import React, { useEffect, useMemo, useRef, useState } from "react";

interface MasonryGridProps<T> {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  minColumnWidth?: number;
  maxColumns?: number;
  gapClassName?: string;
}

/**
 * True Xiaohongshu-style vertical column masonry grid.
 * Distributes items left-to-right into responsive vertical flex columns that
 * smoothly reflow whenever the application window is resized.
 */
export function MasonryGrid<T>({
  items,
  getKey,
  renderItem,
  minColumnWidth = 230,
  maxColumns = 6,
  gapClassName = "gap-4",
}: MasonryGridProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [columnCount, setColumnCount] = useState(4);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const compute = (width: number) => {
      if (width <= 0) return;
      const cols = Math.max(2, Math.min(maxColumns, Math.floor((width + 16) / (minColumnWidth + 16))));
      setColumnCount(cols);
    };

    compute(el.clientWidth);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        compute(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [minColumnWidth, maxColumns]);

  const columns = useMemo(() => {
    const cols: T[][] = Array.from({ length: columnCount }, () => []);
    items.forEach((item, idx) => {
      cols[idx % columnCount].push(item);
    });
    return cols;
  }, [items, columnCount]);

  return (
    <div ref={containerRef} className={`w-full flex items-start ${gapClassName}`}>
      {columns.map((col, colIdx) => (
        <div key={colIdx} className={`flex-1 min-w-0 flex flex-col ${gapClassName}`}>
          {col.map((item) => (
            <div key={getKey(item)} className="w-full">
              {renderItem(item)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
