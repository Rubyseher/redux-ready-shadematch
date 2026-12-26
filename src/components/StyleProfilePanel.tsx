import type { StyleProfile } from "@/lib/outfit";

interface Props {
  profile: StyleProfile;
  onChange: (profile: StyleProfile) => void;
}

const FIELDS: { key: keyof StyleProfile; label: string; options: [string, string][] }[] = [
  { key: "skin", label: "Skin tone", options: [["", "Not set"], ["light", "Light"], ["medium", "Medium"], ["deep", "Deep"]] },
  { key: "undertone", label: "Undertone", options: [["", "Not sure"], ["warm", "Warm"], ["cool", "Cool"]] },
  {
    key: "shape",
    label: "Body shape",
    options: [["", "Not set"], ["straight", "Straight"], ["pear", "Pear"], ["apple", "Apple"], ["hourglass", "Hourglass"], ["broad-shoulders", "Broad shoulders"]],
  },
];

export default function StyleProfilePanel({ profile, onChange }: Props) {
  return (
    <details className="rounded-2xl border border-border bg-card p-4">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">
        Make it personal <span className="font-normal text-muted-foreground">(optional)</span>
      </summary>
      <div className="mt-3 flex flex-wrap gap-4">
        {FIELDS.map((field) => (
          <label key={field.key} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            {field.label}
            <select
              className="cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-sm text-foreground"
              value={profile[field.key]}
              onChange={(e) => onChange({ ...profile, [field.key]: e.target.value } as StyleProfile)}
            >
              {field.options.map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        These are styling rules of thumb, not rules you have to follow. Your choices stay on this device.
      </p>
    </details>
  );
}
