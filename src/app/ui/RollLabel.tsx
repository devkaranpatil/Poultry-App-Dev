import './roll.css';

/** A button's words that roll up to a second copy when the button (a `group`) is pointed at or focused. Read once. */
export function RollLabel({ children }: { children: string }) {
  return (
    <span className="roll">
      <span>{children}</span>
      <span aria-hidden="true">{children}</span>
    </span>
  );
}
