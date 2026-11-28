export function PageTransition({ children, className = "", ...props }) {
  return (
    <div {...props} className={className}>
      {children}
    </div>
  );
}
