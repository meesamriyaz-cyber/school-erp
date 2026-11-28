const variants = ["primary", "secondary", "outline", "ghost", "danger"];
const sizes = ["sm", "md", "lg"];

export function Button({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  className = "",
  type = "button",
  ...props
}) {
  const safeVariant = variants.includes(variant) ? variant : "primary";
  const safeSize = sizes.includes(size) ? size : "md";

  return (
    <button
      {...props}
      type={type}
      className={["se-button", `se-button--${safeVariant}`, `se-button--${safeSize}`, className].filter(Boolean).join(" ")}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading && <span className="se-button__spinner" aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}
