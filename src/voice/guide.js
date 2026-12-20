// How the planner itself works, for voice mode. One source for both voices:
// the Gemini voice gets GUIDE_TEXT in its instructions and a show_on_screen tool;
// the simpler voice answers "how do I…" questions with findHelp().
// Keep this in step with the screens: use the exact button names couples see.

// Places voice mode can open (section ids also work).
export const PLACES = {
  home: 'the overview page, with the progress ring, countdown and section cards',
  board: 'the Planning board',
  customize: 'Reorder & customize',
  settings: 'Settings & sharing',
};

// Things on screen voice mode can point at. sel: CSS selectors to try in turn (split by |).
// open: kinds of part to open first so it's visible; openFirst: open the first part if nothing is open.
export const SPOTS = {
  'hide-section': { sel: '.section-head .row-btns', about: 'the Hide section button at the top of a section' },
  'hide-part': { sel: '.block-head .hide-btn', openFirst: true, about: 'the Hide button on an open part' },
  'hidden-here': { sel: '.hidden-parts', about: 'the hidden parts listed at the bottom of a section' },
  'move-part': { sel: '.block-head .move-btns', openFirst: true, about: 'the up and down arrows on an open part' },
  'add-part': { sel: '.add-part-btn|.add-part', about: '“+ Add your own part to this section”' },
  reorder: { sel: '.customize', about: 'the list of sections on Reorder & customize' },
  'add-section': { sel: '#add-section', about: 'the add your own section form' },
  import: { sel: '.sheet-tools', open: ['guests', 'budget'], about: 'the Import and Download buttons for guests or budget' },
  'budget-charts': { sel: '.budget-charts|.chart-empty', open: ['budget'], about: 'the budget charts' },
  'add-guests': { sel: '.quick-add.row', open: ['guests'], about: 'the box for typing guest names' },
  'guest-list': { sel: '.grid.guests|.mrows|.stats', open: ['guests'], about: 'the guest list' },
  seating: { sel: '.table-add|.seating', open: ['seating'], about: 'the seating chart and add table buttons' },
  photos: { sel: '.mood-add', open: ['moodboard'], about: 'the + Add photos button' },
  checklist: { sel: '.check-group.is-now|.check-group', open: ['checklist'], about: 'the checklist stages' },
  progress: { sel: '.progress-hero', about: 'the progress ring' },
  'board-columns': { sel: '.board-tools', about: 'the board controls' },
  invite: { sel: '.invite-code', about: 'the invite code' },
  'wedding-details': { sel: '.form-grid', about: 'names, wedding date and place' },
  backup: { sel: '.section .block:last-of-type .row-btns', about: 'Download a backup' },
  menu: { sel: '.sidebar nav|.menu-btn', about: 'the menu of sections' },
  'voice-button': { sel: '.voice-btn', about: 'the Talk it through button' },
  sound: { sel: '.sound-btn', about: 'the Sound on / off button' },
  print: { sel: '.print-btn', about: 'the Print button' },
  'save-status': { sel: '.save-status', about: 'the saving note at the top' },
};

// Each topic: a short spoken answer (calm, one or two steps), where to show it, and words that point to it.
// Order matters for the simpler voice: more specific topics first.
export const TOPICS = [
  { id: 'restore', place: 'customize', spot: 'reorder', words: /\b(unhide|un hide|restore|bring (it |them |.+ )?back|get (it |them |.+ )?back|show (it |them )?again|hidden|missing|disappeared|where did .+ go)\b/,
    say: 'Nothing you hide is ever deleted. On Reorder and customize, switch a section back on, or tap Show everything again. Hidden parts are also listed at the bottom of their section, where you can tap Show.' },
  { id: 'hide-part', spot: 'hide-part', words: /\bhide\b.*\b(part|block|list|bit|box|checklist|notes)\b|\b(part|block)\b.*\bhide\b/,
    say: 'Open the part by tapping its title, then tap Hide in its top corner. Nothing is deleted, and you can bring it back any time.' },
  { id: 'hide-section', spot: 'hide-section', words: /\bhide\b|\b(remove|get rid of|turn off|switch off|don'?t need)\b.*\bsections?\b/,
    say: 'Open the section and tap Hide section at the top right. Nothing is deleted. You can also switch sections on and off on Reorder and customize.' },
  { id: 'add-section', place: 'customize', spot: 'add-section', words: /\b(add|new|create|make|own)\b.*\bsection\b|\bsection\b.*\b(add|new|create|own)\b|\b(another|second|other) (event|ceremony)\b|\bwelcome party\b|\bhoneymoon\b/,
    say: 'At the bottom of Reorder and customize, choose Blank, Another event or ceremony, or Small project, give it a name, and tap Add a section.' },
  { id: 'add-part', spot: 'add-part', words: /\b(add|new|create|own)\b.*\b(part|checklist|list|schedule|notes|contacts|mood board|palette)\b/,
    say: 'At the bottom of any section, tap Add your own part to this section, pick the kind you want, like a checklist, schedule or budget, name it and tap Add.' },
  { id: 'reorder', place: 'customize', spot: 'reorder', words: /\b(reorder|re order|rearrange|(change|switch) the order)\b|\b(move|put)\b.*\b(up|down|higher|lower|first|earlier|later|top|bottom)\b/,
    say: 'On Reorder and customize, drag a section to a new place, or use its up and down arrows. To move a part inside a section, open it and use the arrows in its top corner.' },
  { id: 'zola', place: 'guests', spot: 'import', words: /\bzola\b/,
    say: 'In Guests, tap Import from Excel or CSV and choose your Zola file. It’s recognised automatically, and guests already on your list are updated, not doubled. To send your list to Zola, tap Export for Zola, then upload it in Zola under Add Guests, Upload Spreadsheet.' },
  { id: 'import-budget', place: 'budget', spot: 'import', words: /\b(import|upload|excel|spreadsheet|csv|google sheets?|export|download)\b.*\bbudget\b|\bbudget\b.*\b(import|upload|excel|spreadsheet|csv|sheets?|export|download)\b/,
    say: 'In Budget, tap Import from Excel or CSV and pick your file. You’ll see a preview first, then choose Add to my budget or Replace my budget. Download Excel saves a copy.' },
  { id: 'import-guests', place: 'guests', spot: 'import', words: /\b(import|upload|excel|spreadsheet|csv|google sheets?|export|download|paste)\b/,
    say: 'In Guests, tap Import from Excel or CSV and choose your file. You’ll see a preview before anything is added. Download Excel or Download CSV saves your list, and Paste a list works too.' },
  { id: 'charts', place: 'budget', spot: 'budget-charts', words: /\b(charts?|graphs?|where .*money|how much .*(left|spent|paid)|over budget)\b/,
    say: 'In Budget, set your total, then add estimates and costs on each line. The charts show what’s paid, what’s still to pay, and where the money goes.' },
  { id: 'budget', place: 'budget', spot: 'budget-charts', words: /\b(budget|cost|deposit|payment|spend|money)\b/,
    say: 'In Budget, set your total at the top, then fill in each line with the estimate, the actual cost and what you’ve paid so far. Payments with due dates show up in the payment tracker. I can also add costs for you if you tell me.' },
  { id: 'seating', place: 'seating', spot: 'seating', words: /\b(seat|seating|table|tables|sit)\b/,
    say: 'In Seating, add round, long or head tables, then tap a guest and tap a seat, or drag them. Names come from your guest list. I can seat people for you too.' },
  { id: 'rsvp', place: 'stationery', spot: 'guest-list', words: /\b(rsvp|rsvps|thank you|thank yous|invites? sent|meal|dietary)\b/,
    say: 'Your guest list keeps RSVPs, meals and thank yous. The RSVP tracker in Stationery is the same list, so you only update it once. Just tell me and I can mark RSVPs for you.' },
  { id: 'guests', place: 'guests', spot: 'add-guests', words: /\b(guest|guests|invite list|people coming)\b/,
    say: 'In Guests, type a name and press Enter, or tap Paste a list to add lots at once. You can also just tell me the names and I’ll add them.' },
  { id: 'photos', place: 'inspiration', spot: 'photos', words: /\b(photo|photos|picture|pictures|image|images|mood ?board|pinterest|aesthetic|inspiration|look and feel|palette|colou?rs?)\b/,
    say: 'In Inspiration, tap Add photos to build your mood board. The planner reads their colors on your device and suggests palettes and words for your look. Tap Use this palette to keep one.' },
  { id: 'board', place: 'board', spot: 'board-columns', words: /\b(board|kanban|columns?|drag .*cards?|cards?)\b/,
    say: 'The Planning board shows your tasks or sections by stage. Drag a card to another column, or tap Move. It’s the same list as your checklists, so changes show everywhere.' },
  { id: 'checklist', place: 'overview', spot: 'checklist', words: /\b(checklist|tasks?|to ?do|stages?|timeline|tick|in progress)\b/,
    say: 'Your checklist in Wedding Overview is grouped into stages fitted to your wedding date, and the stage marked Now is where to focus. Tick tasks as you go, or tell me and I’ll tick them for you.' },
  { id: 'progress', place: 'home', spot: 'progress', words: /\b(progress|ring|percent|how far|celebrat|confetti|petals?|milestone|dots?)\b/,
    say: 'The ring on your overview shows how much of your planner is done, and the dot beside each section fills in as you go. Finishing sections and milestones brings a little celebration.' },
  { id: 'sound', spot: 'sound', words: /\b(sound|chime|noise|mute the (sound|chime))\b/,
    say: 'Tap Sound on at the top of the page to turn the celebration chimes off, and tap it again to turn them back on.' },
  { id: 'weddingplanner', place: 'settings', words: /\b(wedding planner|coordinator|planner'?s? access|remove (my|our|the) planner|share with (my|our) planner)\b/,
    say: 'If your wedding planner uses this app, they send you a link, and you tap Share to let them see and help with your planner. To take their access away, go to Settings and sharing and tap Remove next to their name.' },
  { id: 'invite', place: 'settings', spot: 'invite', words: /\b(invite|share|partner|fianc[eé]+|husband|wife|join|code|together|access)\b/,
    say: 'In Settings and sharing, tap Copy invite link and send it to your partner, or give them the code. Once they make an account, you both see and edit everything together, live.' },
  { id: 'date', place: 'settings', spot: 'wedding-details', words: /\b(date|names?|location|venue name|where it is)\b.*\b(change|set|edit|update|fix)\b|\b(change|set|edit|update|fix)\b.*\b(date|names?|location)\b/,
    say: 'In Settings and sharing, update your names, wedding date or place under Your wedding and tap Save. Your checklist stages adjust to the new date.' },
  { id: 'backup', place: 'settings', spot: 'backup', words: /\b(backup|back up|copy of everything|print|pdf)\b/,
    say: 'Tap Print at the top of any page to print it or save it as a PDF. In Settings and sharing, Download a backup saves a copy of your whole planner.' },
  { id: 'saving', spot: 'save-status', words: /\b(save|saved|saving|lose|lost|offline|sync)\b/,
    say: 'Everything saves by itself as you go. The note at the top says All changes saved, and if you’re offline it saves as soon as you reconnect.' },
  { id: 'voice', spot: 'voice-button', words: /\b(voice|talk|speak|microphone|mic|interrupt|undo)\b/,
    say: 'Tap Talk it through at the top and just speak naturally. Tap the circle to pause the microphone or to interrupt me, or type instead. Every save has an Undo.' },
  { id: 'sections', place: 'home', spot: 'menu', words: /\b(sections?|menu|navigate|get around|find (things|stuff|my way))\b/,
    say: 'Your sections are in the menu on the left, or tap All at the bottom on a phone. Tap a part’s title to open or close it.' },
];

const QUESTION = /\b(how (do|can|could|would|should|does|did)|how to|where (do|can|could|would|did)|where('s| is| are) (the|my|our|that)|can (i|we)|could (i|we)|is there a way|show me|what does|teach me|explain)\b/;

/** For the simpler voice: a how-to answer for a question about the app, or null. */
export function findHelp(raw) {
  const s = String(raw || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!QUESTION.test(s)) return null;
  // "How much…", "where is the ceremony" are planning questions, not app questions.
  if (/\b(how much|how many)\b/.test(s) && !/\b(chart|graph|left|spent)\b/.test(s)) return null;
  if (/\bwhere('s| is| are) (the|our) (ceremony|reception|venue|wedding|party|rehearsal|hotel)\b/.test(s)) return null;
  return TOPICS.find((x) => x.words.test(s)) || null;
}

/** The guide given to the Gemini voice. */
export function guideText(sectionIds = []) {
  return `How the planner app works (use these exact button names when you explain):
- Saving is automatic. The note at the top says "All changes saved"; offline changes save on reconnect. A partner sees changes live.
- Wedding planners: a couple's own wedding planner can be linked to their planner (the couple taps "Share" on the planner's invite link, starts their planner free from that link, or the planner set it up for them). A linked planner sees and can edit everything. The couple removes a planner they shared with in "Settings & sharing" under "Your wedding planner" with "Remove". A planner who set the planner up for the couple, or whose invite link the couple used to start free, can't be removed by the couple (that planner paid for it); the couple can ask the studio if something is wrong.
- Getting around: sections are in the menu on the left (on a phone, tap "All" in the bottom bar; the bottom bar also has Home, Board, Checklist and Guests). Each section has parts; tap a part's title to open or close it. "Open all" and "Close all" are under the section title.
- Overview page (home): countdown, a progress ring with milestones, "Coming up" dates and payments, "Next on your list", and a card for every section. The dot beside each section in the menu fills in as it's done. Finishing sections or milestones brings petals and a chime; "Sound on" at the top turns the chime off.
- Hiding: "Hide section" at the top right of a section, or "Hide" on an open part. Nothing is ever deleted. Bring things back on "Reorder & customize" (switch it on, or "Show everything again"); hidden parts are also listed at the bottom of their section under "Hidden here" with a "Show" button.
- Reordering: on "Reorder & customize" drag sections or use the up and down arrows; tap "Parts" there to reorder, hide or add parts. Inside a section, open a part and use the arrows in its top corner. Rows and tasks can be moved too.
- Their own sections and parts: at the bottom of "Reorder & customize", pick Blank, Another event or ceremony (details, schedule, checklist, budget, guests, seating, mood board, notes) or Small project, name it, tap "Add a section". At the bottom of any section, "+ Add your own part to this section" offers: checklist, key details, schedule, budget, guest list, seating chart, mood board, color palette, compare vendors, contacts, list, notes. Custom budgets and guest lists are separate from the main ones.
- Checklist: in Wedding Overview, grouped into stages fitted to their wedding date (set the date in Settings); the current stage is marked "Now". Tasks can be ticked, marked in progress, or moved to another stage.
- Planning board ("Planning board" in the menu, "Board" on a phone): switch between Tasks and Sections, pick a list and a timeframe, drag cards between columns or tap "Move". It's the same data as the checklists.
- Budget: set the total under "At a glance", then each line has estimated, actual, paid so far and a due date. Charts show paid vs still to pay and where the money goes; the payment tracker lists what's due.
- Spreadsheets: Budget and Guests each have "Import from Excel or CSV" (shows a preview first; budget offers "Add to my budget" or "Replace my budget") and "Download Excel" (guests also "Download CSV"). Files are read on their device.
- Guests: type a name and press Enter, or "Paste a list". Filters: All, Attending, Pending, Declined. Each guest has household, RSVP, meal, dietary needs, side, contact details, invite sent, gift and thank you. The RSVP tracker in Stationery is the same list.
- Zola: in Guests, "Import from Excel or CSV" recognises a Zola export automatically ("This is a Zola guest list"), adds new guests and updates existing ones in place (seats are kept). "Export for Zola" downloads a file to upload in Zola under Add Guests, then Upload Spreadsheet.
- Seating: "+ Round table", "+ Long table" or "+ Head table", then tap a guest and tap a seat (or drag). Names come from the guest list.
- Inspiration: "+ Add photos" to the mood board (resized on their device, up to 60), and the aesthetic part suggests colors, palettes and words from those photos ("Use this palette").
- Settings & sharing: names, wedding date and place ("Save"); the invite code and "Copy invite link" for their partner, who makes an account and joins with "I have an invite code"; "Download a backup". "Print" at the top prints any page or saves a PDF.
- Voice mode: "Talk it through" at the top. They can just talk, tap the circle to pause the mic or interrupt, type instead, and tap "Undo" after a save. "Settings" in the voice panel changes the voice or switches to the simpler voice.

Places for show_on_screen: home, board, customize, settings, or a section id (${sectionIds.join(', ')}).
Spots it can point at: ${Object.keys(SPOTS).join(', ')}.`;
}
