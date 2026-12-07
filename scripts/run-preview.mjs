// `npm run preview` checks the credential before its build; importing the
// check again keeps a direct `node scripts/run-preview.mjs` from recording
// without a live model.
import './check-preview-credentials.mjs'
import { runPreviewLane } from './preview-lane.mjs'

await runPreviewLane({ label: 'preview', template: 'team-ui.preview.ts', testName: '__external-agent-team-preview.e2e.ts', snapshot: 'record' })
