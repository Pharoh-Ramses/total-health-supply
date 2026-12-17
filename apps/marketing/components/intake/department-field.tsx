import {
  INTAKE_DEPARTMENTS,
  type IntakeDepartment,
} from "@ths/backend/intake";

const audienceLabels: Record<IntakeDepartment, string> = {
  b2b: "For a practice",
  b2c: "For myself or someone I care for",
};

export function DepartmentField({
  idPrefix,
  legend,
  selected,
  disabled,
  onToggle,
}: {
  idPrefix: string;
  legend: string;
  selected: readonly IntakeDepartment[];
  disabled?: boolean;
  onToggle: (department: IntakeDepartment) => void;
}) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="font-display text-sm font-medium text-ink">
        {legend}{" "}
        <span className="font-normal text-muted">(optional)</span>
      </legend>
      <div className="flex flex-wrap gap-3">
        {INTAKE_DEPARTMENTS.map((department) => {
          const checked = selected.includes(department);
          const inputId = `${idPrefix}-dept-${department}`;
          return (
            <label
              key={department}
              htmlFor={inputId}
              className={[
                "inline-flex cursor-pointer items-center gap-2.5 rounded-md border px-3.5 py-2.5 font-display text-sm transition-colors",
                "has-[:focus-visible]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/20",
                checked
                  ? "border-primary bg-primary-subtle text-ink"
                  : "border-border bg-bg text-ink-secondary hover:border-border-strong",
                disabled ? "cursor-not-allowed opacity-50" : "",
              ].join(" ")}
            >
              <input
                id={inputId}
                type="checkbox"
                name="departments"
                value={department}
                checked={checked}
                disabled={disabled}
                onChange={() => onToggle(department)}
                className="size-4 rounded border-border-strong accent-primary focus:ring-2 focus:ring-primary/20"
              />
              <span>{audienceLabels[department]}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
