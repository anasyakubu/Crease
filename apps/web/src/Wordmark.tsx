const letters = [
  ["01110", "11011", "11000", "11000", "11000", "11011", "01110"],
  ["11110", "11011", "11011", "11110", "11100", "11010", "11011"],
  ["11111", "11000", "11000", "11110", "11000", "11000", "11111"],
  ["01110", "11011", "11011", "11111", "11011", "11011", "11011"],
  ["01111", "11000", "11000", "01110", "00011", "00011", "11110"],
  ["11111", "11000", "11000", "11110", "11000", "11000", "11111"],
];
export default function Wordmark() {
  const path = letters
    .flatMap((letter, i) =>
      letter.flatMap((row, y) =>
        Array.from(row, (cell, x) =>
          cell === "1" ? `M${i * 6 + x} ${y}h1v1h-1z` : "",
        ),
      ),
    )
    .join("");
  return (
    <svg
      aria-label="Crease"
      role="img"
      viewBox="0 0 35 7"
      preserveAspectRatio="none"
      className="wordmark"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
