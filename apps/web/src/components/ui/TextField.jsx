import { useId } from "react";

export function TextField({
  id,
  label,
  hint,
  error,
  leading,
  trailing,
  className = "",
  inputClassName = "",
  ...inputProps
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [inputProps["aria-describedby"], error ? errorId : hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={["se-field", className].filter(Boolean).join(" ")}>
      {label && <label className="se-field__label" htmlFor={inputId}>{label}{inputProps.required && <span aria-hidden="true"> *</span>}</label>}
      <div className={["se-field__control", error ? "se-field__control--error" : ""].filter(Boolean).join(" ")}>
        {leading && <span className="se-field__adornment se-field__adornment--leading">{leading}</span>}
        <input
          {...inputProps}
          id={inputId}
          className={["se-field__input", inputClassName].filter(Boolean).join(" ")}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
        />
        {trailing && <span className="se-field__adornment se-field__adornment--trailing">{trailing}</span>}
      </div>
      {error ? <p className="se-field__message se-field__message--error" id={errorId}>{error}</p> : hint ? <p className="se-field__message" id={hintId}>{hint}</p> : null}
    </div>
  );
}
