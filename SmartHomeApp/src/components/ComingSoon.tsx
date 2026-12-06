import { Card, Label, T } from './ui';

/** Placeholder body for tabs that later build steps fill in. */
export function ComingSoon({ step, children }: { step: string; children: React.ReactNode }) {
  return (
    <Card>
      <Label tone="accent">{step}</Label>
      <T tone="secondary" size={14}>{children}</T>
    </Card>
  );
}
