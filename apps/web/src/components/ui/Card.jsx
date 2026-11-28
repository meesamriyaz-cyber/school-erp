export function Card({
  children,
  className = "",
  padding = "md",
  interactive = false,
  as: Element = "section",
  ...props
}) {
  return (
    <Element
      {...props}
      className={[
        "se-card",
        `se-card--padding-${padding}`,
        interactive ? "se-card--interactive" : "",
        className,
      ].filter(Boolean).join(" ")}
    >
      {children}
    </Element>
  );
}

export function CardHeader({ title, description, action, className = "" }) {
  return (
    <header className={["se-card__header", className].filter(Boolean).join(" ")}>
      <div className="se-card__heading">
        {title && <h2 className="se-card__title">{title}</h2>}
        {description && <p className="se-card__description">{description}</p>}
      </div>
      {action && <div className="se-card__action">{action}</div>}
    </header>
  );
}

export function CardContent({ children, className = "" }) {
  return <div className={["se-card__content", className].filter(Boolean).join(" ")}>{children}</div>;
}
