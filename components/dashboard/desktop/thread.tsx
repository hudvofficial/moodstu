export function Thread() {
  return (
    <svg className="da-thread" viewBox="0 0 360 165" preserveAspectRatio="none" aria-hidden>
      {Array.from({ length: 33 }, (_, i) => (
        <path key={i} d={`M${105 + i * .8} ${155 + i * 2.1} C${238 + i * 3} ${80 + i * 3.7}, ${295 + i * .1} ${235 - i * 5.9}, ${376 + i * .7} ${10 - i * .8}`} />
      ))}
    </svg>
  );
}
