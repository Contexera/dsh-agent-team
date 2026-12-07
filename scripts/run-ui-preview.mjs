import { runPreviewLane } from './preview-lane.mjs'

await runPreviewLane({ label: 'UI preview', template: 'team-ui.ui-preview.ts', testName: '__external-agent-team-ui-preview.e2e.ts', snapshot: 'replay' })
