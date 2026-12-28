# Sidebar browser

English | [中文](sidebar-browser.zh.md)

## Workspace selector and lists

Projects, Agents, and Team manager belong to the selected Workspace. Inbox and Task board are cross-Workspace global destinations placed above a hairline scope divider above the selector. If there is no Workspace or the old selection is no longer available, show a message where the selector would be instead of an inactive field.

The trigger is the bordered single-choice field shape the creation forms already use (`.workspaceTrigger`, 12px radius, 34px line, `aria-haspopup="menu"` plus `aria-expanded`), so the line that says where the reader is does not read as the first entry of the Projects list. It carries the selected folder tint permanently because it is always showing a selection, states the selection as its own text with the full path on `title`, and opens the public `Menu` with the current Workspace checked.

The control's accessible name states both what the field is and which Workspace it shows (`工作区，Alpha`), because that value is invisible to a reader who cannot see the field.

That menu is the only way to switch Workspaces, so it takes focus on open. A portaled list is placed a frame after it mounts, so the selector focuses the first enabled option after mount if the menu has not already taken focus. It keeps `autoFocus` on the primitive for what the primitive owns — arrow-key movement between rows, which indexes from the focused row, and Escape's return to the trigger.

The trigger takes `aria-current="page"` while the Workspace overview is the page on screen, exactly as the old selected row did, and takes the shared hover fill for it. The field's own layer is its resting background, so the fill is what marks the page.

Team manager is a per-Workspace destination under the Workspace selector, not a shared global conversation. The expanded sidebar and narrow drawer place its card directly below the Workspace selector and above Projects and Agents; the collapsed desktop rail places a hairline divider between Task board and the 16px sliders glyph. The rail's order is top-down 对话 → 收件箱 → 任务看板 → [divider] → 团队管理 → 项目 → Agents.

The three top destinations keep their shortcut digits — `⌥⌘1` Inbox, `⌥⌘2` Task board, `⌥⌘3` Team manager (for the selected Workspace) — registered through the shell's own shortcut service, so each is one rebindable command in its reference rather than a private key handler.

Persistent Projects/Agents sections use native button headers with `aria-expanded`, default expanded. Collapse state is a per-browser preference, not a Team fact: both panels are keyed per workspace, and `sidebar-sections.ts` persists them to one localStorage key (`dsh.agent-team.sidebar-sections`) with a read-through cache and an in-memory fallback when storage is unavailable. The Workspace selector is a field rather than a section, so it keeps no preference of its own. Rows remain quiet: Projects keep `#`; Agent rows use avatars and presence.

Dragging updates the browser's order immediately. The Host stores one order per Workspace and list (Projects or Agents). The first read migrates an older local order only if no new drag has replaced it. Newcomers append and removed rows drop out.

Only the active leaf row has `aria-current="page"`, and exactly one row carries it at a time: the open Project, the Workspace overview while it stands, or the one global face (Inbox, Task board, Team manager) the reader is on. A global face never leaves the marker on the Workspace selector, because no Workspace overview stands underneath it. The manager row keeps the marker while its gate is resolving and after the shipped Conversation takes the main seat.

An embedded Member Session or the manager destination can stand over a Team face the reader is still on — an Inbox or Task board page, or a Project or Thread. The Member view takes the marker for its Agent card; the manager takes it for its own row. The face underneath keeps its place without the marker, and takes it back when the overlay closes (the Inbox and Task board entries included, either of which is otherwise the marked row while its page stands).

Project and Agent rows use the public `Menu`. Touch devices always show the action button. With a mouse it appears on hover, keyboard focus or while open. The button stays reachable by Tab even if the Session is disabled. The row stays highlighted while its menu is open.

Agent and Project creation and editing share `TeamEditorDialog`. The public `Modal` keeps the title, saved identity, close button and form actions visible while the body scrolls. Descriptions accept multiple lines. If the sidebar collapses during editing, the panel stays mounted until the dialog closes. Focus then returns to its rail button when the rail is visible.

The editors use public Remote mutations and wait for Host projections. Agent creation requires a specific model from `session.modelCatalog`. Until selection, the button reads “Choose a model” and creation is disabled. The public `Menu` triggers match the 32px Input frame. When the model offers reasoning effort choices, the two fields sit side by side and stack in a narrow dialog.

An edit replaces the route without clearing it back to the Host default. Changing an active model preserves Member and Session identity. Selecting an Agent opens its embedded Session without leaving Team mode; explicit Team navigation closes that overlay.

The Project editor's Owners section renders the Human first as a fixed owner with no remove control, then Agent owners with a remove button each, then the Workspace's enabled or suspended Agents not yet owners, each with an add button. Writes go through `addProjectOwner` / `removeProjectOwner`, non-optimistically; a Host error stays in the section's alert.

Each Agent owner also carries its responsibility as a block indented to the row's copy column: the recorded text at 12px/18px secondary, or `未说明` / `Unspecified` at tertiary when the grant records none. A text longer than 120 characters folds to a three-line preview behind the same alpha-mask fade the reminder note uses.

The row has a separate line with the expansion control at the start and “Edit responsibility” at the end. Editing opens a multiline field with the recorded value and its own Cancel and Save responsibility actions. An empty submission clears the value. A refused write keeps the draft open with the Host error. The field matches Input typography, fill, border and focus.

The optional multiline field above the available Agents applies to the next grant. It clears on success. If nobody is eligible, a single line explains why there is no list. Responsibility text is shown only after the Host projection refreshes.

A question mark beside the sidebar's Projects label, and another beside this section's Owners label, each shows its explanation on hover, to the right of the mark. Covering the row beside it is accepted. A Project is a standing scope, mentioning someone outside it adds them, and who receives a message depends on following and on being mentioned. Each mark is its own button, so reading it does not fold the section or submit the editor.

When a Member's generation is swapped, the Agents panel observes the old→new Session binding and follows exactly once — only when the embedded page equals the observed old live Session id — and never redirects an archive view. The Agent editor offers a separate, confirmed request to recycle a generation through `recycleMember`. The Host may decline the request. Memory and Task state survive a generation change.

The narrow rail's content icons read top-down Inbox (`IconQueueOutlineRegular`) → Task board (`IconChecklistOutlineRegular`) → divider → Team manager (`IconSlidersTwoOutlineRegular`) → Projects (`IconListPenOutlineRegular`) → Agents (`IconAgentPresetOutlineRegular`), all at 16px; the member icon stays unused by the rail.

The Inbox and Task board icons are destinations: clicking one opens its page and expands the sidebar; the Projects/Agents icons expand the sidebar and focus their section header. Agent creation carries no Project page and the Agent editor carries no membership section.

The Agent editor lists reminders that can still fire, below the form. A row shows the expandable note, schedule, state, occurrence information and withdrawal action. Fired or cancelled reminders stay in the ledger. When reminders or Worker runs are empty, the group heading carries the empty status.

Each Worker run shows the engine and a one-line task preview. If the line is clipped, the text becomes a button that expands the Host preview (up to 240 characters) by touch, click, Enter or Space. The second line combines a status indicator and text, target (Project, Thread or Task Thread) and start time. Today's times omit the date and dates in the current year omit the year.

The heading shows the number of displayed runs. Live and unconfirmed runs take priority. The latest endings fill any remaining places up to five. All live runs remain visible even when there are more than five.

Live runs offer Stop. Ended runs offer View diagnostic. An unconfirmed run explains why neither action is available.

The visible word, the accessible name, `aria-expanded` and the click are one flag — a row reading `收起诊断` is also named `收起诊断：{task}`, and a second press while the read is in flight folds it rather than reading again. A receipt's ending wins over the snapshot, so a stopped or failed run stays listed in the state it really reached, and an answer that lands after the reader moved on does not replace the report they opened.

There is no second door outside the window: a `worker:` number is never shown on this surface, so the Human has no source to type one, and the by-number field is gone — the row's own door is the Human's only entry, while reading by number stays the entry of the Member tool `team_worker`. That report states the summary, the failure stage, the recorded native identities or one line saying none were, and the engine's own bounded fragments — withheld ones counted, never printed — or the one reason it could not answer.

The block reads through the `memberReminders` Remote and withdraws through `cancelMemberReminder`, never optimistically — the row keeps its withdraw affordance until the Host answers with the cancelled state, and then leaves the list. Project participation follows Thread activity. Creating a Project starts with its Human owner. A Member outside any Project stays reachable by DM.

The Add Agent dialog uses the public `SegmentedControl` to switch between creating an Agent and bringing one from another Workspace. Arrow keys change tabs, and the new Agent draft survives switching. The Use existing list shows enabled or suspended Members not yet in this Workspace, with each row naming its participating Workspaces (marking its home Workspace). Handle conflicts against the current Workspace disable Bring in upfront with a warning.

Each candidate also offers Copy setup, switching to Create new with its description, model, and capabilities prefilled (blanking the handle on conflict) so unrelated Workspaces can create an independent Agent with a fresh Session and memory. Bring in calls `joinWorkspace` and retries the same request; Agent editor dialogs display each Member's participating Workspaces (marking its home Workspace) and let the Human directly join eligible Workspaces or withdraw non-home ones non-optimistically. Withdrawal asks for inline confirmation first.

A Member joining another Workspace keeps their Session and memory and can read and participate in all its Projects. Grant Project ownership separately.

Confirming an archive previews affected Projects, returning Task numbers and subscriptions across Workspaces. Leaving covers the selected Workspace only. A failed preview offers a retry. The preview never reassigns a recipient.

The row's destructive action splits by context — on a non-creation Workspace it withdraws that participation only (with its own confirm copy stating what stays), while on the creation Workspace it archives the whole Member, naming the other Workspaces it will disappear from. Single-Workspace Agent rows carry no Workspace badge; only Members shared across >1 Workspace show a compact count chip (`{count} WS`) with participating Workspaces in `title`. Members appear through the Host's participation projection alone.

Roster rows keep a 2px gap. Captions and loading or empty states use 12px type with 18px line height. On very narrow rows, the action moves below the identity.

The embedded Member Session input surface is the shipped composer itself, unmodified: the Team registers no member-session composer surface at all — no shadow, no trigger sources, no dock strip. The keyboard contract, command and reference menus, and attachments are exactly the ordinary session's.

Team is one of the shell's global panels rather than a seat beside them. Its row is the rail's own (`sidebar.panellist`, order 20, one row under the Plugins entry, at that row's height, carrying the Team's own 16px monochrome mark), and selecting it is what enters the mode. The selected row wears the shell's own `aria-current="page"` and fill — the panel-level marker above the leaf markers described above.

Team mode stands the rail down with the shipped New Session button. Both address the profile rather than the Team, and the Team row is not needed once the reader stands on the page it names, so the whole rail hides while `html[data-agent-team-mode='team']` stands and returns the moment the mode is left. The rule keys off the mode attribute and the shipped `panelList` class substring, because SlotCore cannot withdraw another plugin's list row and the entry's label is localized; the browser test pins the transition from both sides.

The mode's way back to the conversation leads the browsing seat: first in `sidebar.workspaces`, directly under the shell's brand row and above the Inbox card, and on the narrow rail the rail's first icon.

That is the closest a Team control can legally stand to the brand row. The row is the shipped New Session button on non-macOS and a window-drag surface on macOS, and its mark is `aria-hidden`, so it can carry neither a second control nor an accessible name.

The exit row is the one row in this column that leaves rather than navigates, so it never carries `aria-current`. It takes over the shipped New Session bar instead of restating a row of its own: the mode hides that bar, so one bar stands in that place in either mode and only its label changes — the same 38px elevated slab and the same l3 hairline, with the label reading 对话 and the glyph pointing back.

It is the browsing column's first row, and the certified line starts that column one shell gap below the brand row, so the slab sits inside the bar's band rather than on its exact top edge.

Taking over the slot means taking over the box, not only the role. The row measures what the shipped bar measures: the same 38px height and the same 12px-to-268px span in the 280px sidebar.

The 4px horizontal inset is the shipped bar's own — the certified line sets it to its paint inset plus the hairline, where the 0.1.x line used a flat 2px — since shipped declares no width and lets that margin pull a stretched flex item in.
The browser test measures the slab against the bar in one render — height, x and width equal, and the top inside the bar's band — so the two modes put one bar on one box and a change to either is caught rather than eyeballed.

The browsing column below stands on the shell's content box: the shipped browsing region states no inset on either side, and neither does the seat, so the cards and the rows above the lists end on the column's own edges. The lists' scrollbar gutter and air are the one band that sits outside that edge, and only as far as the shell's scroll region reaches — 6px past it — so 4px of the band stays inside and the rows end 4px in rather than making the sidebar scroll sideways.

What centres is the label, not the group it would lay out with the chevron. Centring the group depends on the air inside each glyph's box, and that air differs between CJK and Latin glyphs and across font stacks — a compensation measured on one stack walks the ink off the middle on another. So the row centres the label alone (CJK ink sits symmetric inside its advance, so a centred box is centred ink), and the chevron hangs 6px off its leading edge, out of flow, where the air in its own box can no longer move the text.

The footer's settings seat (`sidebar.settings`) is deliberately left to the shipped Settings row, which keeps it in both modes. The Team's own settings page registers on `settings.section`, so it stays reachable from the sidebar it belongs to. The former 「成员 / Members」 entry and its read-only roster dialog are retired: the Agent panel already lists every Member with its actions, and the roster only restated that list.

Inbox and Task board share one 2px-stepped global stack (Inbox opens 4px off the exit slab), followed by a 1px hairline scope divider. Below it, the Workspace selector and the active Workspace's Team manager row share the same 2px step, keeping the selector's field chrome inside the column's rhythm.

The browsing seat paints no bottom fade of its own. DSH moved the fade out of the browsing tree into the shell's sidebar scroll region, which paints one 24px overlay over the slot content at the region's foot; a copy inside the seat would be a second gradient over the same seam, doubling the alpha mid-fade and stopping at a different inline edge. The journey asserts the seat paints no overlay of that shape, and the shell's own fade is the host's to test.

The list keeps the shipped list's 16px bottom inset so the last row sits above the gradient at scroll end — the shipped list states the same clearance under the shell's fade. The seat states no trailing inset, as the shipped browsing region states none either.

macOS desktop needs nothing from Team here: the shell hides its fade there, because the sidebar is translucent over window vibrancy and an opaque fill gradient would paint a solid smear instead of a fade.

## Inbox (收件箱)
The Inbox sits above the Workspace selector in the expanded sidebar and narrow drawer. Its total spans all visible Workspaces. In the collapsed desktop rail it comes immediately after Conversation.

Both mark unread the same way — a dot on the icon's top-left corner, standing for the sum of each visible Workspace's whole-unread Inbox total with mentions counted inside it rather than alone. It renders nothing at zero: no unread is the absence of the mark, not an empty dot.

The dot is 8px of `--dsw-alias-state-business-primary` — the solid ink the queue gives a Thread that named this reader, so one colour still means "this needs you" wherever it appears. It is ringed by 2px of whatever surface carries it (`--team-mark-ring`), which every surface that fills hands the fill it is actually on: the card on hover and as the current page, the rail button on hover, focus, and as the current page.

That fill is translucent, so the ring paints two layers — the fill over that surface's own opaque fill — because the wash alone would darken an already-darkened surface a second time and read as a halo instead of a ring.

The rule stays with the dot: the avatar stack stands its faces 4px apart instead of ringing them (see [thread-and-composer.md](thread-and-composer.md)), because a face has no fill to name. Each surface that carries the dot names its own fill: the sidebar dot cuts out of `--dsw-specific-sidebar-fill`, the fill the Agent badge cuts itself out of. Handing over no fill leaves both layers the same colour, so the mark reads as laid over the icon's strokes rather than blended into them.

It hangs off the icon's own wrapper (`.inboxMark`: `position: relative`, `flex: 0 0 16px`) at `-2px` on both axes, which is what puts the same dot on the same corner of the same glyph whether that icon sits in the 34px card or in the 36px rail button. On the narrow rail the mark thus stays inside the control box that the rail region clips its overflow to.

The number lives in the control's accessible name on both rails (`收件箱，6 条未读`) and the rail's hover hint — one hover away, never printed in the sidebar.

While the Inbox page stands, the card/icon carries `aria-current="page"` — and the rail icon wears the card's own current-page fill, because the icon-only rail has no label and the fill is the only thing that can say where the reader is.

`TeamConversation` renders the manager gate before Thread | Project | Inbox | Task board | `TeamWorkspaceOverview` (or welcome when no Workspace exists). The overview shows the current Workspace’s next actions, Projects and teammates. Picking the current Workspace again from a Project or Thread returns to it. Selecting Inbox or Task board closes the manager gate and clears Project/Thread faces. From an Inbox row, Back lands on that row's Project.

An empty Workspace offers five templates. Once a Project or teammate exists, open them with Team templates. Only open Tasks with a Host-provided `nextAction` appear as pending. Open a row to go to its Thread. A failed board read offers retry and hides stale work.

Choose an existing active teammate or create one, then review the owner grants for each new Project. Each Project suggests one owner alongside the Human. Adjust the selection and responsibility before saving. Reusing a Member preserves their identity, model and Session. Retrying in the same dialog skips confirmed writes and reuses the request ID for unchanged steps.

### Page frame and header

The page rides the shared conversation seat — the same header band, 880px centered reading column, `clamp(18px, 3vw, 36px)` gutters, and stable scrollbar gutter Project and Thread use. Its header carries the page h1 plus one count line built as segments rather than a sentence: the Thread count, the whole-unread total the page is about in primary 600 ink while its neighbours stay secondary, and the mention total only while the queue actually holds one.

Spacing alone separates the segments, so a squeezed seat can wrap this line without dragging punctuation to the front of a line — and each segment names its own unit.

### The two slices and the merge order

`TeamInboxPage` reads one Inbox slice per visible Workspace. `mergeInboxRows` in `inbox-rows.ts` merges the slices, ordering by direct notification count, then newest sequence, then Thread or Project ref. A row kept by the Host for a direct notification must not sink below a merely newer row.

The page renders the Host's two slices: 「需要我」, the unread queue the header totals above describe, and 「最近活跃」, the Threads this reader has written a Message in — newest activity first, at most five across every Workspace, never one the queue already holds. The tail is drawn by the same row component with its count capsule absent: zero is the absence of a badge rather than a badge reading zero, and such a row keeps the leading cluster every counted row opens on.

It never acknowledges anything: opening the page is not a read; only a durable Thread read clears its marker and the badge (see [Thread Attention and Inbox](../team-collaboration/)).

### Row anatomy

Each row is one full-width queue row with `var(--dsw-radius-lg, 8px)` in the shipped two-line result-row shape — 8px inset, shared `--dsw-alias-interactive-bg-hover` fill, inset focus ring. It is laid out as a grid whose first track belongs to whoever is on the Thread and is exactly as wide as the cluster it draws, plus the line's 8px gap.

A leading cluster hangs there on every row — counted or not, which is the point, because a track reserved for a count is empty on every Thread with nothing waiting.

It centres on the identity line it leads rather than sharing that line's baseline, because the chip that is the Human's picture has none to share. A browser reads a replaced box as resting on its bottom edge, so baseline alignment dropped the identity line 4px and made that row 4px taller while an initial-led row stayed put (the shipped two-line row centres its own marker on its heading line the same way, `.searchResultHeading`).

Everything the row says opens on the column after it, so the identity line, the gist under it, and the section heading above it share one left edge (34px from the row's edge) on every row that draws a single face — which is what the section heading is inset to. A stack widens its own row by 14px per extra face (an 18px circle overlapping the one before by 4px), not the widest stack's width. The row thus has three left edges where it had two: the count and the gist at 8px, the provenance at 34px, and the section heading a third.

### Information order

The row carries the Human-fixed information order.

(0) Every row opens with who is on it. Where the Task has live Claim owners, that is them, drawn as the shared 18px Member stack in the Project feed's own words (`claimers`) and by its own rule. The Thread entry row above states it: unreleased Claims of a Task still in progress or review, in Claim order, deduped. Where no Claim is live it is the actor behind the row's own instant (`newestActor`), because that is all anybody knows about such a Thread.

The Host resolves both, so the row needs no Member roster of its own, and the same Thread draws the same cluster in either section.

(1) The identity line — the Project in 13px/20 primary 600, preceded by `workspace / ` only while the rows on screen span more than one Workspace, and followed by `Task #N` as the same hairline chip when taskful, then by where that Task stands.

A row states the standing where the number already is, and it is the Task's own status rather than the Thread's: the 8px state dot and the 11px status word four pixels apart, which is the pairing the shipped pill uses for the Thread header's own status. It rides the same clamped run, so a squeezed seat shortens the standing with the Project name and the number instead of the standing cutting its own hole in the line, and a Thread that is only a discussion draws neither chip nor standing.

The line stays one run with its separator as a text node of its own, because splitting it into styled runs costs the spaces in the control's accessible name. It clamps to one line with an ellipsis: a squeezed seat shortens the provenance instead of folding one row into three lines, while `overflow: hidden` stops a Project name wider than the whole seat from pushing a scrollbar into the shared timeline.

The identity is what a queue reader scans for, so it carries the row's ink; while the gist held the heaviest ink and the identity the lightest, ten rows read as ten paragraphs rather than ten entries.

(2) The count closes that identity line, one line-gap left of the instant — the shared count capsule (see Count capsule). It is filled when the Thread named this reader and drawn as a hairline in `--dsw-alias-border-l2` when it merely moved, so one grammar carries both kinds of unread the queue now mixes and only the ink separates them. A Thread never shifts its row when it is named again.

The count reads `99+` past ninety-nine, and the mention split inside it reaches assistive tech and hover through the capsule's own label — the row's visible text stays the Thread rather than a second count.

(3) The gist under it — the Host's `previewText` opening line, its Markdown projected to plain text and then capped at 120 characters, 13px/20 secondary on the identity's own column, one line.

(4) The newest instant closing the identity line behind the count — the Inbox row time of the Typography table — with the precise local `YYYY-MM-DD HH:mm` on the element's `title`.

That line is its own size container: the count capsule's 18px floor, its 8px gap, and this instant's 28px together need 62px — 70px once the count reaches two digits. Below that width the instant is not drawn at all, because a queue row that cannot hold both keeps the count and its own edge instead of hanging the instant past it; the row keeps its two-line shape, and the Thread states the exact instant.

### Section counts and row activation

Each section heading carries its own slice's count — the queue's, and the tail's as the five it was capped to — inset to that same 34px column. Clicking a row selects the row's Workspace and opens its Thread.

### States and subscriptions

The empty state speaks the shared empty-state language — the same 13px `strong` title and 12px hint pair Project and Thread use — reading 「收件箱是空的」 with the hint 「你参与的 Thread 有新活动、或有人提到你时，会出现在这里」. Loading, error, and retry reuse the shared conversation classes, and a failed background refresh keeps the rows and reports through `role="alert"` in `--dsw-alias-state-error-primary`.

While the page is open it subscribes once without a change scope and refetches the list on every wake; closed, the fetches stop.

A capped queue says so where the list ends: when the Host reports unread Threads beyond the page it returned, the section closes with 「未读 Thread 多于本页显示的上限；读完上面的之后，其余的会继续出现在这里」, so a full page never reads as the whole queue. A failed read keeps the last verdict alongside the rows it kept.

The badge subscribes the same way for its totals and re-pulls only totals (`limit: 1`), never lists.

The badge additionally refreshes from every completed durable read: the Host's changes stream deliberately never wakes on reads (a read changes no shared projection), but the read consumes this reader's unread facts, markers included. Both read paths count — a Thread's page and a Project's Main stream move the same private watermark, and the Host derives both Inbox slices from it, so a badge that listened to only one of them left a Project's unread standing after the read that consumed it.

## Task board (任务看板)

The global board offers all open Tasks, pending actions and Tasks I own or execute within the selected Workspace scope. The counts follow that scope. Action labels tell the reader when to organize work, execute a Claim or review a delivery. A different default reviewer is named even when the reader also has permission to accept. Once all remaining Claims are done, cards credit the people who delivered the work while the Task awaits acceptance. A contributor who also owns the Task keeps a single avatar.

The Task board entry is the Inbox entry's sibling: one card on the wide rail above the Workspace selector, its own checklist glyph at the same tertiary ink, and the rail icon immediately after Inbox. It opens the one cross-Workspace board (`TeamTaskBoardPage`), which groups every visible Workspace's open Tasks into the three open-status columns and carries the Project board's card language — dot, number, subject, accountable owner, and the 待验收 badge — without the Project board's unread badges, which stay per-Thread facts on the Project face.

The page answers to the same empty rule as the Project board: when no Task is open, the empty message stands alone and no column head renders beside it. Its cards open the Task's Thread level, and while the page stands its sidebar row carries `aria-current="page"` — never the Workspace selector under it.
