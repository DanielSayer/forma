// A standalone number, so 3 matches "Total: 3" but not "+3", "13" or "3.5".
export const num = (n: number) => `(?<![\\d.+\\-−])${n}(?![\\d.])`;

// The number and a word appear on the same line, in either order.
export const near = (word: string, n: number) =>
  `(${word})[^\\n\\d]*${num(n)}|${num(n)}[^\\n\\d]*(${word})`;

export const checked = (label: string) => `${label}[^\\n]*\\[x\\]`;
export const unchecked = (label: string) => `${label}[^\\n]*\\[ \\]`;

export const add = "^\\s*(\\+|add|plus|more|log|record)";
export const minus = "^\\s*(-|−|–|minus|remove|less|undo)";
export const reset = "reset|clear|start over|new day|zero";
export const remove = "remove|delete|×|✕|x$|^-$";
