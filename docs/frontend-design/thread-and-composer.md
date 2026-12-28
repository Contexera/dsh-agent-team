# Timeline, composer, and entry rows

English | [中文](thread-and-composer.zh.md)

## Timeline scrolling
When the reader is within 48px of the bottom, follow new content; away from the bottom, do not disturb. Every arrival while a Thread is open is acknowledged durably right away, whether or not the reader is pinned. A scrolled-away reader gets only the pure “↓ N new update(s)” jump hint, which scrolls to the tail without any read semantics and clears when the reader returns to the bottom.

Opening a Thread scrolls to the latest fact, and a bounded read with a remaining unread count continues automatically: a serial drain loop issues fresh-requestId reads until the remainder is zero (50-round cap surfaces an error). Away from the bottom, preserve a visible Message's offset when older history, new messages, or image loading change the timeline. If the browser already preserved the offset, no adjustment is needed. A deliberate jump takes priority.

Older facts are paged by the timeline's own 「加载更早消息」 action, so the first paint's history read is what decides whether it is offered. A read that was refused or rejected leaves the action standing, paging back from the oldest fact on screen under its own error surface, rather than stranding older facts behind a control that never appears.

Away from the bottom, the Project discussion panel also keeps the visible Message in place when content above it expands or collapses.

## The Message row's identity line

A Message leads with its author: the avatar seat and, beside it, the author name and the time. The seat is `--team-identity-seat` (34px) and is the single place the face's size is stated — the initial avatar and the uploaded-image avatar both take their width and height from it, the continuation row's time centres inside it, and the two hairlines that hug the text column are inset past it, so changing the face needs no second edit. It is declared on the shared conversation surface rather than the Thread page, because the Project feed renders the same Message rows.

The face is levelled with the author line by a 5px drop from the name row's top edge, not by the author line growing to the face's height. An inline box carries font half-leading above its glyphs, so at the default 13px/20px the author line's capitals begin 5.5px below its box top, and 5px puts the face level with them. Raft levels its avatar with its own author line too, but its `mt-0.5` measures 2px only because that line is `leading-none` at 14px/14px, whose capitals already start 2px down. Copying that constant floats our face above its name.

The name and its time share one baseline, as in Raft's `items-baseline` row. The e2e journey asserts the face's rendered size and its drop at each end of the published content axis: the face is chrome, so the axis moves the words beside it and never the face.

A continuation row has no identity line; its time rides in the avatar seat as described under [Timeline scrolling](#timeline-scrolling).

## The chat-style bubble

The opt-in chat style (Settings → Team) wraps each Message in its own bubble and moves the reader's rows to the right seat. The bubble is a quiet tinted surface, not a card: it takes no elevation stroke and no shadow, because it is not a panel holding content above the page — it *is* the content, one grade above the background through fill alone. The surface recipe:

- **Radius** is the md tier of the shipped scale (`--dsw-radius-md`, 12px), the same tier a list row takes, with the platform's superellipse curvature applying like everywhere else. A smaller radius would read as a different species of object.
- **The other members' fill** is the interactive hover wash itself (`--dsw-alias-interactive-bg-hover`) — the same ground a chip or a hovered row carries, so a bubble reads as material the reader already knows, and a theme retune reaches it without a second literal.
- **The reader's own fill** is a translucent wash of the business primary (`color-mix` at 15% light / 32% dark of `--dsw-alias-state-business-primary`), never the solid brand block: in the shipped language the count badge is the only surface allowed to carry that colour at full strength, and a saturated block with inverted ink would import an alert-badge reading into every sentence the reader sends. Alpha fills also keep the body ink on the normal label ramp in both themes, so no inverted-ink exception exists.
- **Links, mentions and quote chrome inside the own bubble inherit the bubble ink** rather than the page's interactive colours: those colours are mixed against the page's primary label and fall under the contrast floor on a tinted seat. The mention chip keeps a 12% wash of the ink so it still reads as a chip, and drops its drop shadow — on a flat fill the shadow reads as dirt, not elevation.
- **The hover card does not paint the chat row.** A bubble already carries its shape on every paint, so the flat interactive layer would only dim it; the seat that needs the answer is the shared reading column. Reply-target and reply-flash fills still paint — they are functional states, not pointer feedback.
- **The action card stays on the row's outer top corner**, the reading column's own rule, and the own row mirrors it to the left edge. Inset at the bubble's side an 88px card landed on a 32–45px author name, so every hover hid the name line this style exists to keep; the corner a wide feed leaves empty is the price of never covering the words.

## Composer and mentions

Start with `TeamMainStream.tsx` and `TeamThreadStartControls.tsx` for send modes. See the [send retry tests](../../packages/client-agent-team/tests/team-send-retry.client.spec.tsx) for request reuse and recovery.

The textarea grows to 336px, autofocuses without moving the timeline, sends on Enter, and inserts a newline on Shift+Enter. IME composition suppresses send. During submit it stays focused and read-only; buttons do not steal focus. Replies do not require a second confirmation; the Host resolves and delivers mentions from the submitted body.

The mention popup is an upward `role="listbox"` associated through `aria-controls`, `aria-activedescendant`, and `aria-expanded`; arrows cycle, Tab/Enter accept, Escape closes, and outside dismissal/max height use public hooks. The highlighted row is kept inside the scrollable popup (`scrollIntoView` with `block: 'nearest'`), so long rosters never hide the keyboard selection.

The popup opens exactly where delivery reads a call (`startsMentionAt`): `@` may follow CJK prose and punctuation directly, since those spaces no words, but never sits inside an ASCII word, where the body is an address and stays prose — so a pick always lands as text the Host calls.

The popup paints the shared translucent menu surface, so it takes the shipped frosted recipe instead of an opaque fill: the menu token under `--dsw-menu-backdrop-filter`, with the elevation stroke and prominent shadow. DSH 0.1.7 made that token translucent without renaming it, so an opaque popup over the conversation stopped reading while every existence check stayed green. The composer card follows the same 0.1.7 surface language: no layout border, an l2 elevation hairline, and the soft elevation tier.

The popup offers every Workspace participant a mention can address: lifecycle ends eligibility, never presence, so an offline Member still reads a durable mention on return. Rows group by relation on `data-mention-group` — Project owners, this Thread's followers, the Members the Workspace roster names (rules version 9 makes a Project's catalog roster the Workspace, not per-Project membership), then whatever sits outside it. A mention enrolls nobody: it delivers one direct marker to any enabled Workspace participant, so the last group names no joining.

On a Thread the follower set comes from the Human-only `threadObservations` read (first paint plus every thread-scope wake); a Project send has no follow set, so it groups owners and the rest of the Workspace.

Every candidate stays pickable, and within a group the order is online first, then handle, so the order no longer drifts with arrival. Neither composer offers `@all`; typing it sends plain text without expanding recipients. Accepted text places the caret precisely; deleting mention text shrinks the notified set.

The `other` group carries the weight: its name drops to the secondary label alias through `data-mention-inside`. The group headings carry the structural difference colour cannot — owner, follow, the rest — so a Member outside this Thread is named by its heading rather than dimmed. Below 600px the description is dropped and the grouping stays.

A quiet recipient notice shows who will be notified: the `@Handle` names typed into the body (`mentionedMemberIds`, matched on the Host's own case-insensitive ASCII word boundaries), plus the quoted Message's author on a reply. The body is the sole delivery authority — no explicit recipient list travels with the request — so the notice and the send read the same set.

Drafts are stored per Project/Thread in the bounded `TeamDraftStore`; a legacy `recipientIds` field in an old entry is ignored on load. A confirmed send clears the draft it submitted if it has not changed; failure preserves it.

An unchanged Project send or Thread reply can resume after reopening in the same Client. While its send is in flight, another submit waits for that result. If delivery is uncertain, retry sends the same request with its original mode, revision, quote, and attachments where applicable. Edits to the text or selection start a new submission. A definite unread or stale revision refusal follows the usual read and resend flow. Only the text draft survives a browser reload.

Switching between discussions in the open panel leaves a write pending only on its original Thread; its response cannot change the other discussion. A Task start opens the Board only if the opening that submitted it is still active.

A new draft starts in Main-message mode. The thread-start chip keeps its label at every width; the toolbar narrows its gaps below 560px instead. A successful send resets the mode, and mode is not stored in localStorage.

A Message that names the reader says so once, on the row, not on the chip: every mention chip renders alike and the card carries the 「Mentioned you」 notice. A body that wrote the reader's older handle still sets both — the scan follows the identity, not the spelling.

The Project composer posts to the Main stream and its tool slot holds `讨论/任务`. The toggle is a pressed button; once on, it reveals a native `作为任务` checkbox.

Off sends `postMainMessage`, with `replyToMessageRef` when a Main message is quoted. On sends `startThread` as a discussion, or as a Task when the box is checked; a committed Task switches to `看板` and focuses the new card, or the tab if the card is unavailable. Quoting turns the toggle off and turning it on drops the quote, since a new Thread has no quote target.

When the Host answers `main_unread_required` the draft stays, the stream is refreshed and read, and a status line asks the Human to look and send again; the retry is a new operation.

A file reaches the draft three ways and lands on one list: the picker, a paste that carries files, or a drop on the composer. A drag that carries files states itself in the composer's own status line before it lands, and the drop cancels the browser's default so a file released beside the composer cannot navigate the page to it.

Choose **Link task** on a Main stream Message or published event to start a Task with one source. The composer keeps the draft and shows a removable source above it. It never inserts event text or adds a mention. Switching away from Task mode clears the link.

The source lists linked Tasks with their owners and outcomes, including the distinction between accepted and closed without acceptance. Immediately adjacent cards from the same burst appear once. A later card, a card in a different page or one with unread attention keeps its own timeline entry.

The Thread header, Inbox, source and Project board distinguish **Accepted** from **Closed without acceptance**. While a Task awaits review, the Host names the reviewer. The Thread highlights **Accept** only when it is your next action. The Human can still intervene earlier.

**View sources** opens the source discussion or shows the original Main entry and its other Tasks in a dialog. Multiple sources get a picker. Looking up an old Main entry uses a single history window and leaves the Main read cursor untouched.

## Quoting a Message
A Thread Message can be answered by picking the Message it answers. The affordance is unconditional: the reply action, the stored quote lines, and the composer banner are one feature the Host serves in full, so no surface asks whether quoting is available.

Choosing a Message states the target where the reader is already looking. The row holds the flat interactive layer the pointer gave it, so the choice survives the pointer leaving. The composer carries a banner naming the parent and its first line, with a cancel beside it, and cancelling clears both. The banner sits inside the composer card above the input, so target and draft read as one act. It does not restate the delivery: the quoted author joins the same “will notify” row as any other recipient, because a quote delivers like a mention and one delivery reads once.

One author never joins that row. The Host delivers to neither the Human — who reads the Thread directly and holds no session to deliver to — nor a Message's own author. A quoted Human, and with them the reader quoting themselves, therefore leaves the recipient set before delivery ever happens. That row states what will happen rather than what was picked, so it stays silent instead of naming the reader back at themselves as the one who hears about it.

The send carries the parent's ref, so the Host records the link and delivers to the parent's author; a successful send clears the target, and so does switching Threads, so a stale quote can never ride along with the next Enter.

In the timeline the link leads the Message it belongs to, in the Markdown reference form the reader already knows: one muted line behind a 2px rule, naming the author and the parent's first line, the whole of it a jump to the original. It is a handle on the original rather than a copy — a long parent is never pasted twice, and the quote cannot disagree with the Message it points at. The composer's banner is the same object in the same language, which is what lets the two read as one statement.

Taskless Thread promotion is Human-only, durable, and non-optimistic. While the discussion that requested it is still open, success opens the new Task from the side panel or refreshes the full Thread page. If the reader has switched away, the Task remains in the Project without taking over navigation. Unread or stale revision refusals reread the original discussion only while that opening is active.

The follow control takes its state from the current Thread's Host observation or confirmed write. A previous opening's error or observation cannot change the active control.

## Thread/Task entry rows
Every Thread has one entry in the Project feed, drawn as a single quiet row under its anchor Message's body that both states and opens the Thread. It never treats Task as a navigation level, and no state of an entry ever lives on the identity line. A continuation row in a run has no identity of its own, so a cluster parked there would float alone at a line's far end. Any placement that far right costs the reader a trip across the column for the value they came for.

The state instead leads the entry row, at the same left edge as the body above it and on one x for every entry in the feed. That is the same leading position shipped DSH rows give their state (a `SkillRow`'s collapsed leading slot, the `JobListAction` trigger's dot before its count).

Where the row opens depends on what is behind it. A Taskful entry walks into the Thread page, which carries acceptance and the whole history; a taskless discussion opens in the Project page's own side panel, so the reader keeps the feed beside them and reads its head on the band's identity row (see [the Project page](components.md#project-page-and-discussion-panel)).

An unfinished taskful entry leads with, in order, the avatar stack of the Task's live Claim owners, the 8px `TeamStateDot` for `taskStatusDot(status)`, and the localized status word. The word maps `in_progress`→ongoing, `in_review`→warning, and `done`→done on the shared `StateDot`, while `todo` renders its hollow ring and `closed` a quiet tertiary dot, so all five statuses keep one shape language.

Claims are Host facts rather than decoration: only an `in_progress` or `in_review` Task has owners, a `released` Claim is no longer work, and owners are deduped in Claim order. A done or closed Task keeps no stack because the state word already tells that history. A taskless entry invents no status dot.

A resolved Task drops the whole cluster and leads with the unread capsule alone — the board owns scanning resolved work, and an owner stack on finished work answers a question nobody is asking.

`TeamAvatarStack` draws 18px circles in the shared Member hue, each overlapping the one before by 4px, capped at three plus a `+N` chip. The overlap is the separator — the circles themselves cross — because a ring would have to take the colour of whatever surface the row sits on, and hover, focus and current fills each repainted it into a white halo; 4px is shallow enough that a neighbour's initial stays whole. The circles are presentational, so the stack is one `role="img"` whose label names the whole roster (`claimers`).

What the entry is follows the state on the same line: 12px/18px tertiary and `fit-content`, with no box of its own. Hover and `:focus-visible` only brighten it to primary and nudge the chevron 2px (120ms, off under reduced motion), under a 2px business-colored focus ring. That text is `Task #N` for a taskful entry, and for a taskless one the localized Thread label once the Thread has follow-up activity, or `replyAction` while the entry Message is still the newest fact.

An unfinished entry appends `· 最近活动 <HH:mm>`, the same recency label an Inbox row wears — today is a bare clock time and only the first day that is not today is named (「昨天 HH:mm」). The Host's `lastActivityAt` differing from the entry Message's own `occurredAt` is exactly "the work moved after this Message", and the control's `title` carries the precise local instant.

A `done` or `closed` Task replaces that recency with a footnote: `Task #N · <status word> · <MM-DD>`, the day it landed in the same date-only form the Inbox's older rows use, and the full date across years.

The recency clause there would only repeat the moment it resolved on every finished row; the precise instant stays on the control's `title`, one hover away. A taskless Thread never resolves, so a discussion keeps printing the recency that is the whole of its state line, and wears no status word, dot, or owner stack. The Message count is retired — the quantity a reader acts on here is unread, not how much text exists.

A 390 column wraps the door text under the state rather than pushing the row past the reading column.

The unread capsule counts what needs *this* reader and is the only cluster member a taskless discussion can carry. It comes from the Workspace Inbox slice the Project's own refresh already needs, read as the Host's whole unread slice, because that three-class judgement — activity on Threads I follow, mentions of me, and changes to my Tasks and Claims — is the authority. The Client joins it to the feed by `threadRef` and never re-derives unread from `item.mentions`.

It is the shared count capsule (see Count capsule), so it cannot drift from the sidebar entry or an Inbox row: zero unread is the absence of a badge rather than a zero, and past 99 it reads `99+`. A failed unread read drops the badges instead of showing counts the reader can no longer trust, and reports through the same inline failure line as the other reads.

The row follows card type and count in its label: `openTask`/`openThread` when the entry is read, `openTaskUnread`/`openThreadUnread` when it carries a count. The capsule itself is `aria-hidden`, so the count reaches assistive tech through that door control's label — which is also what pairs the number with the Thread it belongs to. The state cluster stays outside the control, because a labeled button prunes its descendants from the accessibility tree and would silence the owner stack's own name.

### Status pills and overlays
Thread status rides the public `Pill` on the same row as the `Task #N` chip. Every overlay goes through the public `Modal`: focus moves into the content on open and returns to the trigger on close (the `queueMicrotask` deferred-focus pattern).
