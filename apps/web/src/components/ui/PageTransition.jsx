import { motion, useReducedMotion } from "motion/react";

export function PageTransition({ children, className = "", ...props }) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      {...props}
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: [0.2, 0, 0, 1] }}
    >
      {children}
    </motion.div>
  );
}
