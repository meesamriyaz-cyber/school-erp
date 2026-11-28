const variants = ["neutral", "primary", "success", "warning", "danger", "info", "violet"];

export function Badge({ children, variant = "neutral", dot = false, className = "" }) {
  const safeVariant = variants.includes(variant) ? variant : "neutral";

  return (
    <span className={["se-badge", `se-badge--${safeVariant}`, className].filter(Boolean).join(" ")}>
      {dot && <span className="se-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
