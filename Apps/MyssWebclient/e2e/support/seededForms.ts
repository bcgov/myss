import { seededForms } from "../../../MyssContent/src/lib/form-spec-seed-data";

/** A form's newest seeded version, shaped as GET /v1/forms/{id}/spec serves it. */
export function latestSeededSpec(formSpecId: string) {
  const form = seededForms.find((f) => f.formSpecId === formSpecId);
  if (!form) {
    throw new Error(`No seeded form ${formSpecId}`);
  }
  const latest = [...form.versions].sort((a, b) => b.version - a.version)[0];
  return {
    formSpecId: form.formSpecId,
    version: latest.version,
    title: form.title,
    spec: latest.spec,
  };
}
