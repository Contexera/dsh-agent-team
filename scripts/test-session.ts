import { Context } from '@deepseek-ai/cordis'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { buildSessionHeader, checkSessionLog, type SessionId, type SessionMessageProjection, type Session as SessionLog } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import SessionStore, { Session } from '@deepseek-ai/dsh-session-store'

/** Synchronous, detached logs for tests that append and inspect events without a live Agent. */
export function testSession(id: SessionId, projections: readonly SessionMessageProjection[] = [], source?: SessionLog): Session {
  const ctx = new Context()
  const data = new MemorySessionDataService(ctx)
  new SessionStore(ctx)
  const log = checkSessionLog(id, source?.header ?? buildSessionHeader(id), source?.snapshotEvents(), source?.inheritedEventCount, 'snapshot')
  return Session.fromData(new ArraySessionData(log, data), { mode: source ? 'restore' : 'create', projections })
}
