"use client";

import { useEffect, useState } from "react";

/**
 * A number whose digits roll to their new value, like an odometer, instead of jumping.
 * Each digit is a column 0–9 moved into place; separators and signs stay put. Digits are matched
 * from the right, so "999.99" turning into "1,000.00" rolls every place it should.
 * The visual is hidden from screen readers, which get the text once.
 */
export function Roll({ text, className = "" }: { text: string; className?: string }) {
  // first paint shows the digits at 0, then they roll in
  const [shown, setShown] = useState(() => text.replace(/\d/g, "0"));
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(text));
    return () => cancelAnimationFrame(id);
  }, [text]);
  const chars = [...shown];
  return (
    <span className={`roll ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="roll-row">
        {chars.map((c, i) => {
          const key = chars.length - i; // place from the right
          return /\d/.test(c) ? (
            <span key={`d${key}`} className="roll-d" style={{ ["--d" as string]: Number(c), ["--i" as string]: key }}>
              <span className="roll-col">0123456789</span>
            </span>
          ) : (
            <span key={`c${key}${c}`} className="roll-c">
              {c}
            </span>
          );
        })}
      </span>
    </span>
  );
}
