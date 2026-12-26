import { ClosingCta } from './blocks.jsx';
import { HowItWorks, RoleCards, StepScenes } from './HowSections.jsx';
import { usePageMeta } from './site.js';

// /how-it-works (docs/02 §4.0 H3): the pinned four-stage walk-through with the live order ticket, then the five roles.
export default function HowPage() {
  usePageMeta('how');
  return (
    <>
      <HowItWorks />
      <StepScenes />
      <RoleCards />
      <ClosingCta />
    </>
  );
}
