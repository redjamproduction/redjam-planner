// The planner, section by section, following REDJAM's "Client Wedding Planner".
// Everything here is template text: only what couples type is saved to Firestore.
// {A} and {B} are replaced with the couple's first names.

const L = (s) => s.split('|').map((x) => x.trim()).filter(Boolean);
const rows = (key, s) => L(s).map((v) => ({ [key]: v }));

const YN_SELECT = { type: 'select', options: ['', 'Yes', 'No', 'Maybe'] };
const vendorCols = (extra = []) => [
  { k: 'name', label: 'Name' },
  { k: 'location', label: 'Location' },
  ...extra,
  { k: 'website', label: 'Website / email', type: 'url' },
  { k: 'notes', label: 'Notes', type: 'textarea' },
];

export const SECTIONS = [
  // 1 ─────────────────────────────────────────────
  {
    id: 'about', title: 'About Us', kicker: 'I',
    intro: 'A look back on your relationship, who you are as a couple and as individuals, and how you can bring your personalities, partnership and memories into your day.',
    blocks: [
      { type: 'fields', title: 'Our memories', k: 'memories', fields: [
        { k: 'funny', label: 'Best funny moment', type: 'textarea' },
        { k: 'romantic', label: 'Best romantic moment', type: 'textarea' },
        { k: 'oneA', label: "The moment I knew they were 'the one' ({A})", type: 'textarea' },
        { k: 'oneB', label: "The moment I knew they were 'the one' ({B})", type: 'textarea' },
        { k: 'fondly', label: 'A time we both look back on fondly', type: 'textarea', wide: true },
      ] },
      { type: 'moodboard', title: 'Our memories in pictures', board: 'memories' },
      { type: 'list', title: 'Key milestones', k: 'milestones', cols: [
        { k: 'milestone', label: 'Milestone' }, { k: 'date', label: 'When', type: 'date' }, { k: 'memory', label: 'What we remember', type: 'textarea' },
      ], seed: rows('milestone', 'First date|First kiss|Becoming official|Meeting the friends|Meeting the parents|First holiday|Saying "I love you"|First anniversary|Our first home') },
      { type: 'fields', title: 'The proposal', k: 'proposal', fields: [
        { k: 'date', label: 'Date', type: 'date' }, { k: 'location', label: 'Location' },
        { k: 'story', label: 'How it happened', type: 'textarea', wide: true },
      ] },
      { type: 'notes', title: 'Our story, in words', k: 'story', placeholder: 'How you met, what makes you you…' },
      { type: 'list', title: 'Who would we like to honor and remember on our day?', k: 'honor', layout: 'cards',
        hint: 'Ideas: a special flower, a mention in your vows, wearing something of theirs, a memorial table, a signature drink, a pocket square.',
        cols: [
          { k: 'name', label: 'Name' }, { k: 'color', label: 'Favorite color' }, { k: 'food', label: 'Favorite food / drink' },
          { k: 'loved', label: 'What they loved', type: 'textarea' }, { k: 'how', label: 'How can we honor them?', type: 'textarea' },
        ], add: 'Add a loved one' },
    ],
  },
  // 2 ─────────────────────────────────────────────
  {
    id: 'inspiration', title: 'Inspiration', kicker: 'II',
    intro: 'Getting a feel for the ambience and decor of the day. There is so much to choose from, so this is all about narrowing down your likes and dislikes.',
    blocks: [
      { type: 'moodboard', title: 'Wedding mood board', board: 'inspiration', colors: true, tags: L('Table decor|Flowers|Venue|Dress|Suit|Cake|Stationery|Other') },
      { type: 'aesthetic' },
      { type: 'list', title: 'Saved links (Pinterest, Instagram, websites)', k: 'links', cols: [
        { k: 'title', label: 'What it is' }, { k: 'url', label: 'Link', type: 'url' },
        { k: 'tag', label: 'Category', type: 'select', options: ['', ...L('Table decor|Flowers|Venue|Dress|Suit|Cake|Stationery|Other')] },
      ], add: 'Add a link' },
      { type: 'palette', title: 'Color palette', k: 'palette' },
      { type: 'fields', title: 'Look & feel', k: 'look', fields: [
        { k: 'theme', label: "The theme / look / feel we're going for", type: 'textarea', wide: true },
        { k: 'font1', label: 'Wedding font, option one' }, { k: 'font2', label: 'Wedding font, option two' },
      ] },
      { type: 'fields', title: 'Wedding decor', k: 'decor', fields: [
        { k: 'ceremony', label: 'Ceremony', type: 'textarea' }, { k: 'reception', label: 'Reception', type: 'textarea' },
      ] },
    ],
  },
  // 3 ─────────────────────────────────────────────
  {
    id: 'overview', title: 'Wedding Overview', kicker: 'III',
    intro: 'Your planning checklist, appointments, key dates and vows, all in one place.',
    blocks: [
      { type: 'checklist', title: 'Planning checklist', k: 'checklist', timeline: true, groups: [
        ['12–18 months out', L('Set your budget|Set your wedding date|Set your location|Research venues|Research vendors|Book your venue|Throw engagement party|Hire a wedding planner|Book photographer|Book videographer|Book officiant|Book caterers|Book DJ / music|Book your florist|Book transportation|Appoint maid of honor|Appoint best man|Appoint bridesmaids|Appoint groomsmen|Try on wedding dresses|Start guest list|Create a wedding registry|Create a wedding website|Send save the dates|Research honeymoons')],
        ['6–9 months out', L('Book your honeymoon|Book suit hire|Order invitations|Appoint flower girl(s)|Appoint ring bearer(s)|Wedding dress fitting|Buy wedding dress|Buy wedding cake|Plan bachelor trip|Plan bachelorette trip|Choose wedding music|Book hair and makeup|Buy shoes and accessories|Buy wedding rings|Order venue decorations')],
        ['3–6 months out', L('Send wedding invitations|Buy bridesmaids dresses|Choose a seamstress|Start fitness regime|Order favors|Decide on menu|Evaluate budget')],
        ['1–3 months out', L('Final dress fitting|Final suit fitting|Plan rehearsal dinner|Confirm guest list / numbers|Hair and makeup trial|Apply for marriage licence|Order bridal party gifts|Order thank you cards|Write vows / speeches|Send playlist to DJ|Finalize bridesmaid dresses|Finalize groomsmen suits|Finalize honeymoon details')],
        ['1–2 weeks out', L('Hair cut and color|Reconfirm vendors|Send timeline to vendors|Finalize seating plan|Finalize vows|Pay vendors|Print wedding timeline|Pack for wedding weekend|Pack for honeymoon|Clean engagement ring|Get nails done|Get spray tan')],
      ] },
      { type: 'list', title: 'Key dates', k: 'keyDates', cols: [
        { k: 'event', label: 'Event' }, { k: 'date', label: 'Date', type: 'date' }, { k: 'time', label: 'Time', type: 'time' },
        { k: 'address', label: 'Address' }, { k: 'guests', label: 'No. of guests', type: 'number' },
      ], seed: rows('event', 'Engagement photos|Engagement party|Bachelorette party|Bachelor party|Rehearsal dinner|Wedding day') },
      { type: 'list', title: 'Appointments', k: 'appointments', cols: [
        { k: 'service', label: 'Service' }, { k: 'date', label: 'Date', type: 'date' }, { k: 'time', label: 'Time', type: 'time' },
        { k: 'company', label: 'Company' }, { k: 'address', label: 'Address' }, { k: 'contact', label: 'Contact' },
      ], seed: rows('service', 'Wedding planner|Venue viewing|Wedding dress shopping|Caterer tasting|Photographer / videographer|Florist|Officiant|Wedding cake tasting|Hair / makeup trial|Dress fitting') },
      { type: 'fields', title: 'Vows', k: 'vows', private: true, fields: [
        { k: 'aDraft', label: "{A}'s vows: draft", type: 'textarea' }, { k: 'bDraft', label: "{B}'s vows: draft", type: 'textarea' },
        { k: 'aFinal', label: "{A}'s vows: final", type: 'textarea' }, { k: 'bFinal', label: "{B}'s vows: final", type: 'textarea' },
      ] },
    ],
  },
  // 4 ─────────────────────────────────────────────
  {
    id: 'research', title: 'Research', kicker: 'IV',
    intro: 'Gathering information on vendors and venues so you can make the most informed decisions, with side-by-side comparisons and questions to ask.',
    blocks: [
      { type: 'compare', title: 'Wedding planner', k: 'planner',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'extra', label: 'Additional costs' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'dates', label: 'Available dates' }]),
        questions: L('What services do you offer?|How many weddings have you planned?|How many weddings do you have at any one time?|How do you deal with disasters?|What will the planning process look like?|How will we communicate, and how often?|How many staff members do you have? What if you are sick on the day?|Can you work within our budget, and help us build it?|Do you have business insurance?|Do you have references?|How would you make our vision come true?|Do you offer wedding packages?|Do you handle contracts with vendors?|How long do you stay on the day?') },
      { type: 'compare', title: 'Venue', k: 'venue',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'perHead', label: 'Price per head', type: 'money' }, { k: 'capacity', label: 'Capacity', type: 'number' }, { k: 'extra', label: 'Additional costs' }]),
        yn: L('Accommodation on site?|Can we hire the venue exclusively?|Enough parking for our guests?|Is catering provided?|Are food trucks allowed?|Are there kitchen facilities?|Is tableware provided?|Is it wheelchair accessible?|Licensed for alcohol?|Room for a band / DJ?|Do we have to use your suppliers only?|Can we get married outside?|Any decor restrictions?|Are fireworks and confetti allowed?|Is there a cake-cutting fee?|Somewhere to store gifts?|Public liability insurance?'),
        questions: L('What dates is the venue available?|What is your payment schedule?|Are there any extra charges?|What is your cancellation policy?|How many weddings do you hold per day?|What are the access times? What is the changeover plan?|How flexible are you with timings of the day?|What menu options are there?|How many restrooms are there?|What size tables do you have?|What evening food options do you offer?|Whose responsibility is the tear down / clean up?|What are taxis like in the area?|What time will the reception need to finish?') },
      { type: 'compare', title: 'Caterer', k: 'caterer',
        fields: vendorCols([{ k: 'cuisine', label: 'Cuisine' }, { k: 'perHead', label: 'Price per head', type: 'money' }]),
        questions: L('Do you have other obligations on the day?|Have you catered at our venue before?|Can you accomplish our vision at our venue?|What do you need to cater at our venue (space, set-up time)?|Do you offer a tasting menu?|What are your most popular dishes?|How do you charge?|Can you cater to all dietary requirements and kids?|How will you handle last-minute disasters?|What do you do with leftovers?|How many weddings have you done?|Do you have business insurance?|What is your payment schedule and cancellation policy?') },
      { type: 'compare', title: 'Photographer', k: 'photographer',
        fields: vendorCols([{ k: 'style', label: 'Style' }, { k: 'cost', label: 'Cost', type: 'money' }]),
        yn: L('Is our date available?|Is there a travel fee?|Will you have an assistant / second shooter?|Can we see a full gallery?|Have you shot at our venue before?|Have you worked with a videographer?|Can we customize the package?|Are engagement photos included?|Do you offer a photo booth?|Do you offer retouching / editing?|Will we have the rights to the images?|Will the images be accessible online?|Can we pay in installments?|Do you have a cancellation policy?|Do you have business insurance?|Do you carry backup equipment?'),
        questions: L('How long have you been shooting weddings?|What is your working style?|What is included in the package, and how many hours?|How many edited photos do we get?|What albums do you offer?|How long after the wedding will we receive images?|How do you make sure all the photos are taken?|How do you make people feel comfortable?|What is the backup plan?') },
      { type: 'compare', title: 'Videographer', k: 'videographer',
        fields: vendorCols([{ k: 'style', label: 'Style' }, { k: 'cost', label: 'Cost', type: 'money' }]),
        yn: L('Is our date available?|Is there a travel fee?|Have you worked with our photographer?|Can we see a full example of a wedding?|Can you do aerial filming?|Are there additional costs?|Can we make changes after the first edit?|Will we get a copy without a watermark?|Will we have the rights to the video?|Will you deliver the video online?|Do you have business insurance?|Do you carry backup equipment?') },
      { type: 'compare', title: 'Florist', k: 'florist',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'minimum', label: 'Minimum spend', type: 'money' }, { k: 'style', label: 'Style' }]),
        yn: L('Available on our date?|Is delivery included?|Do you set up?') },
      { type: 'list', title: 'Florals breakdown', k: 'florals', cols: [
        { k: 'item', label: 'Item' }, { k: 'flowers', label: 'Main / accent flowers' }, { k: 'qty', label: 'Qty', type: 'number' }, { k: 'price', label: 'Est. price', type: 'money' },
      ], seed: rows('item', "Bridal bouquet|Bridesmaid bouquets|Groom's boutonniere|Groomsmen boutonnieres|Flower girl florals|Mother / father florals|Ceremony decor|Reception decor") },
      { type: 'compare', title: 'Music (band, DJ, musicians)', k: 'music',
        fields: vendorCols([{ k: 'style', label: 'Style' }, { k: 'cost', label: 'Cost', type: 'money' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'hours', label: 'How many hours' }, { k: 'when', label: 'Ceremony / reception' }]),
        yn: L('Available on our date?|Can you learn new songs?|Can we make a set list?|Is there a backup plan?') },
      { type: 'compare', title: 'Officiant', k: 'officiant',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'sessions', label: 'Number of pre-sessions' }]),
        questions: L('How many weddings have you done?|Do you do rehearsals?|How do you create our service?') },
      { type: 'compare', title: 'Transportation', k: 'transport',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'capacity', label: 'How many people fit' }]),
        yn: L('Is a driver included?|Charged by the hour?|Are vehicles insured?|Is there a backup plan?') },
      { type: 'compare', title: 'Bakery', k: 'bakery',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'years', label: 'Years in business' }]),
        questions: L('What size are the portions, and how big should our cake be?|What flavors do you offer?|Do you offer cake tasting?|Can we have different flavors for each tier?|Do you design it for us? Will we get a sketch?|What icing do you use?|Can you cater for dietary requirements?|When do we need to order by?|Can we also order favors?|What is your payment schedule and cancellation policy?') },
      { type: 'compare', title: 'Hair stylist', k: 'hair',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'trials', label: 'No. of trials' }, { k: 'years', label: 'Years in business' }]),
        yn: L('Bridal party included?|Do you provide accessories?') },
      { type: 'compare', title: 'Makeup artist', k: 'makeup',
        fields: vendorCols([{ k: 'cost', label: 'Cost', type: 'money' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'trials', label: 'No. of trials' }, { k: 'brands', label: 'Brands used' }, { k: 'hours', label: 'Hours on the day' }]),
        yn: L('Bridal party included?') },
    ],
  },
  // 5 ─────────────────────────────────────────────
  {
    id: 'budget', title: 'Budget', kicker: 'V',
    intro: 'Work out your budget and stay within it. Every line tracks estimated and actual spend, deposits and due dates.',
    blocks: [{ type: 'budget' }],
  },
  // 6 ─────────────────────────────────────────────
  {
    id: 'party', title: 'The Party', kicker: 'VI',
    intro: 'Your wedding party should be the most special people in your life, but narrowing it down can be tough. Ask yourself the right questions.',
    blocks: [
      { type: 'fields', title: 'How many?', k: 'counts', fields: [
        { k: 'a', label: 'Attendants for {A}', type: 'number' }, { k: 'b', label: 'Attendants for {B}', type: 'number' },
      ] },
      { type: 'list', title: 'Options & shortlist', k: 'options', layout: 'cards', cols: [
        { k: 'name', label: 'Name' }, { k: 'role', label: 'Considering for', type: 'select', options: ['', 'Maid / Matron of honor', 'Best man', 'Bridesmaid', 'Groomsman', 'Attendant', 'Flower girl', 'Ring bearer'] },
        { k: 'relationship', label: 'Relationship' }, { k: 'status', label: 'Status', type: 'select', options: ['', 'Option', 'Shortlist', 'Asked', 'Said yes!'] },
        { k: 'strengths', label: 'Strengths', type: 'textarea' }, { k: 'weaknesses', label: 'Weaknesses', type: 'textarea' },
      ], add: 'Add a person',
        hint: 'Questions to ask yourself: Are they calm in a crisis? Organized? Reliable? Will they help manage stress? Do they understand our vision and our family? Are they low drama? Do they get on with the rest of the party? Do I feel obliged to ask them?' },
      { type: 'list', title: 'The wedding party', k: 'final', cols: [
        { k: 'role', label: 'Role' }, { k: 'name', label: 'Name' }, { k: 'phone', label: 'Phone', type: 'tel' }, { k: 'email', label: 'Email', type: 'email' },
      ], seed: rows('role', 'Maid / Matron of honor|Best man|Bridesmaid|Bridesmaid|Bridesmaid|Groomsman|Groomsman|Groomsman|Flower girl|Ring bearer|Father of the bride|Mother of the bride|Parents of the groom') },
    ],
  },
  // 7 ─────────────────────────────────────────────
  {
    id: 'details', title: 'Wedding Details', kicker: 'VII',
    intro: 'A complete overview of your wedding weekend, for when you are in a hurry or just need a reminder.',
    blocks: [
      { type: 'list', title: 'Wedding weekend', k: 'weekend', cols: [
        { k: 'event', label: 'Event' }, { k: 'date', label: 'Date', type: 'date' }, { k: 'time', label: 'Time', type: 'time' }, { k: 'location', label: 'Location' },
      ], seed: rows('event', 'Rehearsal & dinner|Ceremony & reception|Post-wedding breakfast') },
      { type: 'list', title: 'Detailed weekend schedule', k: 'schedule', sortBy: ['day', 'time'], cols: [
        { k: 'day', label: 'Day', type: 'date' }, { k: 'time', label: 'Time', type: 'time' }, { k: 'item', label: 'What’s happening' }, { k: 'who', label: 'Who' },
      ], add: 'Add to schedule' },
      { type: 'list', title: 'Vendor contacts', k: 'vendors', cols: [
        { k: 'role', label: 'Vendor' }, { k: 'company', label: 'Company' }, { k: 'contact', label: 'Contact name' }, { k: 'phone', label: 'Phone', type: 'tel' }, { k: 'email', label: 'Email', type: 'email' },
      ], seed: [{ role: 'Photographer & videographer', company: 'Rezia & Jamal' }, ...rows('role', 'Wedding planner|Venue|Caterer|Florist|Officiant|Hair stylist|Makeup artist|Wedding DJ|Live musicians|Bakery|Transportation')] },
      { type: 'list', title: 'Emergency contacts', k: 'emergency', cols: [
        { k: 'name', label: 'Name' }, { k: 'role', label: 'Relationship / role' }, { k: 'phone', label: 'Number', type: 'tel' },
      ] },
    ],
  },
  // 8 ─────────────────────────────────────────────
  {
    id: 'rehearsal', title: 'Rehearsal', kicker: 'VIII',
    intro: 'All the details of your rehearsal dinner, or the night before, when guests have started arriving and the festivities begin.',
    blocks: [
      { type: 'fields', title: 'Rehearsal day', k: 'day', fields: [
        { k: 'date', label: 'Date', type: 'date' }, { k: 'dressCode', label: 'Dress code' },
        { k: 'dressNotes', label: 'What to wear (for guests)', type: 'textarea', wide: true },
      ] },
      { type: 'list', title: 'Schedule', k: 'schedule', sortBy: ['time'], cols: [{ k: 'time', label: 'Time', type: 'time' }, { k: 'item', label: 'What’s happening' }],
        seed: [{ time: '17:00', item: 'Rehearsal' }, { time: '18:00', item: 'Rehearsal dinner starts' }, { time: '18:15', item: 'Welcome toasts' }, { time: '18:30', item: 'Speeches' }, { time: '19:00', item: 'Dinner' }, { time: '20:30', item: 'Drinks' }] },
      { type: 'fields', title: 'Addresses', k: 'addresses', fields: [
        { k: 'ceremony', label: 'Ceremony / church address' }, { k: 'restaurant', label: 'Restaurant address' }, { k: 'hotel', label: 'Hotel address' },
      ] },
      { type: 'list', title: 'Rehearsal guest list', k: 'guests', cols: [
        { k: 'name', label: 'Name' }, { k: 'type', label: 'Friend or family', type: 'select', options: ['', 'Friend', 'Family'] }, { k: 'dietary', label: 'Dietary needs' },
      ], add: 'Add a guest' },
    ],
  },
  // 9 ─────────────────────────────────────────────
  {
    id: 'bigday', title: 'The Big Day', kicker: 'IX',
    intro: 'Everything has been leading up to this. Write out the complete breakdown of the day so everyone important has eyes on it.',
    blocks: [
      { type: 'list', title: 'Morning schedule', k: 'morning', sortBy: ['time'], cols: [
        { k: 'time', label: 'Time', type: 'time' }, { k: 'item', label: 'What' }, { k: 'who', label: 'Who' }, { k: 'location', label: 'Location' },
      ], seed: rows('item', 'Hair|Makeup|Dressing|Photographer arrives|Videographer arrives|Getting ready photos|Flowers arrive|Officiant arrives|{B} heads to ceremony|{A} heads to ceremony|Guests arrive at ceremony|{B} takes their place|{A} arrives|Ceremony begins') },
      { type: 'fields', title: 'Ceremony', k: 'ceremony', fields: [
        { k: 'start', label: 'Start time', type: 'time' }, { k: 'end', label: 'Est. end time', type: 'time' },
        { k: 'officiant', label: 'Officiant' }, { k: 'guests', label: 'No. of guests', type: 'number' },
        { k: 'processional', label: 'Processional song' }, { k: 'entrance', label: "{A}'s entrance song" }, { k: 'departure', label: 'Recessional song' },
      ] },
      { type: 'list', title: 'Order of service', k: 'service', cols: [{ k: 'order', label: 'Moment' }, { k: 'who', label: 'Who' }, { k: 'notes', label: 'Notes' }],
        seed: rows('order', 'Welcome|Reading|Vows|Exchange of rings|Pronouncement|First kiss') },
      { type: 'list', title: 'Processional order', k: 'processional', cols: [{ k: 'role', label: 'Role' }, { k: 'names', label: 'Name(s)' }],
        seed: rows('role', "Grandparents|{B}'s parents|{A}'s mother|{B}|Groomsman + bridesmaid|Best man + maid of honor|Flower girl + ring bearer|{A} + escort") },
      { type: 'list', title: 'Recessional order', k: 'recessional', cols: [{ k: 'role', label: 'Role' }, { k: 'names', label: 'Name(s)' }],
        seed: rows('role', '{A} + {B}|Flower girl + ring bearer|Best man + maid of honor|Groomsman + bridesmaid|Parents of {A}|Parents of {B}|Guests') },
      { type: 'list', title: 'Reception schedule', k: 'reception', sortBy: ['time'], cols: [{ k: 'time', label: 'Time', type: 'time' }, { k: 'item', label: 'What' }, { k: 'song', label: 'Song / notes' }],
        seed: rows('item', 'Grand entrance|Dinner|Speeches|First dance|Parent dances|Cake cutting|Dancing|Live music|Last dance|Send off') },
      { type: 'list', title: 'Speeches', k: 'speeches', cols: [{ k: 'speaker', label: 'Speaker' }, { k: 'name', label: 'Name' }, { k: 'mins', label: 'Minutes', type: 'number' }],
        seed: rows('speaker', 'Father of the bride|Best man|Maid of honor|{A} + {B}') },
      { type: 'checklist', title: "{A}'s packing list", k: 'packA', groups: [
        ['Clothing', L('Ceremony outfit|Reception outfit|Rehearsal dinner outfit|Outfit for the day after|Wedding lingerie / undergarments|Pajamas|Robe|Slippers')],
        ['Accessories', L('Wedding shoes|Reception shoes / flats|Veil|Wedding jewelry|Rehearsal dinner jewelry|Rehearsal dinner shoes|Vows|Steamer|Phone charger')],
        ['Hair + beauty', L('Hair spray, ties, grips|Perfume|Skincare|Makeup touch-up kit')],
      ] },
      { type: 'checklist', title: "{B}'s packing list", k: 'packB', groups: [
        ['Clothing', L('Wedding suit|Rehearsal dinner suit|Extra shirts|Ties|Underwear|Loungewear|Outfit for the day after')],
        ['Accessories', L('Shoes for wedding|Rehearsal shoes|Watch|Cufflinks|Vows|Rings')],
        ['Hair + skin', L('Moisturizer|Hair product|Cologne|Razor')],
      ] },
    ],
  },
  // 10 ────────────────────────────────────────────
  {
    id: 'attire', title: 'Attire & Beauty', kicker: 'X',
    intro: 'Many wedding outfits are made to measure, and it can be hard to keep track. Here is what the wedding party will wear, accessories and shoes included.',
    blocks: [
      { type: 'moodboard', title: 'Attire mood board', board: 'attire', colors: true },
      { type: 'fields', title: 'Outfit one (e.g. the dress)', k: 'outfitA', fields: [
        { k: 'from', label: 'Bought from' }, { k: 'style', label: 'Style' }, { k: 'color', label: 'Color' }, { k: 'price', label: 'Price', type: 'money' },
        { k: 'tailor', label: 'Seamstress / tailor' }, { k: 'tailorContact', label: 'Their phone / email' }, { k: 'tailorAddress', label: 'Their address', wide: true },
        { k: 'measurements', label: 'Measurements (bust, waist, hips, arms, height, inner leg)', type: 'textarea', wide: true },
      ] },
      { type: 'fields', title: 'Outfit two (e.g. the suit)', k: 'outfitB', fields: [
        { k: 'from', label: 'Bought from' }, { k: 'style', label: 'Style' }, { k: 'color', label: 'Color' }, { k: 'price', label: 'Price', type: 'money' },
        { k: 'tailor', label: 'Seamstress / tailor' }, { k: 'tailorContact', label: 'Their phone / email' }, { k: 'tailorAddress', label: 'Their address', wide: true },
        { k: 'measurements', label: 'Measurements (chest, waist, hips, arms, height, inner leg)', type: 'textarea', wide: true },
      ] },
      { type: 'list', title: 'Accessories', k: 'accessories', cols: [
        { k: 'item', label: 'Item' }, { k: 'from', label: 'Bought from' }, { k: 'style', label: 'Style' }, { k: 'color', label: 'Color' }, { k: 'price', label: 'Price', type: 'money' },
      ], seed: rows('item', 'Shoes|Veil|Jewelry|Hair accessory|Shoes (suit)|Tie / bow tie|Cufflinks') },
      { type: 'fields', title: 'Bridesmaids & groomsmen', k: 'party', fields: [
        { k: 'theme', label: 'Color theme', wide: true },
        { k: 'dresses', label: 'Dresses: colors, styles, where from, price', type: 'textarea' }, { k: 'suits', label: 'Suits: color, style, where from, price', type: 'textarea' },
        { k: 'dressShoes', label: 'Shoes (bridesmaids)', type: 'textarea' }, { k: 'suitShoes', label: 'Shoes (groomsmen)', type: 'textarea' },
      ] },
    ],
  },
  // 11 ────────────────────────────────────────────
  {
    id: 'photo', title: 'Photo & Film', kicker: 'XI',
    intro: "Map out how you'd love your day to be captured. We read this before your wedding, so tell us everything.",
    blocks: [
      { type: 'notes', title: 'Our photography & film style', k: 'style', placeholder: 'The feel you love: candid, editorial, warm, moody… moments that matter most to you.' },
      { type: 'checklist', title: 'Shot list', k: 'shots', groups: [
        ['Before the ceremony', L('Bridal suite getting ready|Groom getting ready|First look at the dress|Details: rings, shoes, invitation|Gift giving with the wedding party|First look / letters|{A} arriving|{B} arriving')],
        ['Ceremony', L('Processional|First look down the aisle|Walking down the aisle|Vows|Exchanging of rings|First kiss|Recessional')],
        ['The two of you', L('Holding hands|Close up of hands and rings|Walking towards / away|Looking at each other|Wide shot in the landscape')],
        ['Wedding party', L('Bridesmaids|Groomsmen|Full wedding party|Wedding party outside the venue')],
        ['Family', L("{A}'s family|{B}'s family|Both families|Parents|Grandparents")],
        ['Friends', L('College friends|School friends|Work colleagues')],
        ['Reception', L('Grand entrance|Speeches|First dance|Cake cutting|Dancing|Send off')],
        ['Additional', L('Flower girls + ring bearer|Live music / DJ|Flowers and bouquets|Stationery|Food and tables|Venue details')],
      ] },
      { type: 'list', title: 'Family & group photos (formals)', k: 'formals', cols: [{ k: 'group', label: 'Grouping' }, { k: 'names', label: 'Names' }, { k: 'notes', label: 'Notes (mobility, sensitivities)' }],
        add: 'Add a grouping', hint: 'List every combination you want. We work through these in order right after the ceremony, so keep it to what truly matters.' },
      { type: 'notes', title: 'Notes for Rezia & Jamal', k: 'notes', placeholder: 'Family dynamics, surprises, people we should know, anything you want us to catch.' },
    ],
  },
  // 12 ────────────────────────────────────────────
  {
    id: 'venue', title: 'Venue', kicker: 'XII',
    intro: 'All the important information about your venues, from the rehearsal dinner to the ceremony and reception.',
    blocks: ['Ceremony venue', 'Reception venue', 'Rehearsal dinner venue'].map((t, i) => ({
      type: 'fields', title: t, k: ['ceremony', 'reception', 'rehearsal'][i], fields: [
        { k: 'name', label: 'Venue name' }, { k: 'address', label: 'Address' }, { k: 'parking', label: 'Where to park' },
        { k: 'town', label: 'Nearest town / city' }, { k: 'station', label: 'Nearest station' }, { k: 'contact', label: 'Contact information' },
        { k: 'taxis', label: 'Local taxi companies' }, { k: 'directions', label: 'Directions', type: 'textarea', wide: true },
        { k: 'instructions', label: 'Additional instructions', type: 'textarea', wide: true },
      ],
    })),
  },
  // 13 ────────────────────────────────────────────
  {
    id: 'food', title: 'Food & Drink', kicker: 'XIII',
    intro: 'When your menu has been decided, write it all out here, signature cocktails and wedding cake included.',
    blocks: [
      { type: 'list', title: 'Rehearsal menu', k: 'rehearsal', cols: [{ k: 'course', label: 'Course', type: 'select', options: ['', 'Appetizer', 'Main', 'Dessert', 'Other'] }, { k: 'dish', label: 'Dish' }], add: 'Add a dish' },
      { type: 'list', title: 'Reception menu', k: 'reception', cols: [{ k: 'course', label: 'Course', type: 'select', options: ['', 'Canapé', 'Appetizer', 'Main', 'Vegetarian', 'Dessert', 'Late night', 'Other'] }, { k: 'dish', label: 'Dish' }], add: 'Add a dish' },
      { type: 'list', title: 'Cocktail menu', k: 'cocktails', layout: 'cards', cols: [{ k: 'name', label: 'Cocktail name' }, { k: 'desc', label: 'What’s in it, and the story', type: 'textarea' }], add: 'Add a cocktail' },
      { type: 'fields', title: 'The bar', k: 'bar', fields: [{ k: 'included', label: 'Drinks included in the open bar', type: 'textarea' }, { k: 'tab', label: 'Amount on the tab', type: 'money' }] },
      { type: 'fields', title: 'Bakery information', k: 'bakery', fields: [
        { k: 'company', label: 'Company name' }, { k: 'contact', label: 'Contact name' }, { k: 'phone', label: 'Contact number', type: 'tel' },
        { k: 'email', label: 'Contact email', type: 'email' }, { k: 'arrival', label: 'Arriving at venue', type: 'time' }, { k: 'website', label: 'Website', type: 'url' },
      ] },
      { type: 'list', title: 'Cake tiers & flavors', k: 'tiers', cols: [{ k: 'tier', label: 'Tier' }, { k: 'flavor', label: 'Flavor & filling' }], seed: rows('tier', 'Top|Middle|Bottom') },
    ],
  },
  // 14 ────────────────────────────────────────────
  {
    id: 'stationery', title: 'Stationery', kicker: 'XIV',
    intro: 'From save the dates to thank you cards, plan what you need and track every RSVP.',
    blocks: [
      { type: 'notes', title: 'The invite: wording & design notes', k: 'invite' },
      { type: 'list', title: 'Stationery tracker', k: 'items', cols: [
        { k: 'item', label: 'Item' }, { k: 'qty', label: 'Qty', type: 'number' }, { k: 'cost', label: 'Cost', type: 'money' },
        { k: 'designed', label: 'Designed', type: 'check' }, { k: 'ordered', label: 'Ordered', type: 'check' }, { k: 'received', label: 'Received', type: 'check' },
      ], seed: rows('item', 'Save the dates|Invitations|RSVP cards|Ceremony programs|Menus|Table plan|Place cards|Favor tags|Signs|Guest book|Thank you cards') },
      { type: 'guests', title: 'RSVP tracker', view: 'rsvp' },
    ],
  },
  // 15 ────────────────────────────────────────────
  {
    id: 'guests', title: 'Guests', kicker: 'XV',
    intro: 'Count them up and write them out. This is the key step in getting your final numbers for vendors (and for us).',
    blocks: [{ type: 'guests', title: 'Guest list', view: 'full' }],
  },
  // 16 ────────────────────────────────────────────
  {
    id: 'lodging', title: 'Lodging', kicker: 'XVI',
    intro: 'Research, select and detail who is staying where, and when.',
    blocks: [
      { type: 'compare', title: 'Lodging options', k: 'options',
        fields: [{ k: 'name', label: 'Name' }, { k: 'address', label: 'Address' }, { k: 'price', label: 'Price per night', type: 'money' }, { k: 'rating', label: 'Rating' },
          { k: 'distance', label: 'Distance to venue' }, { k: 'checkin', label: 'Check-in / check-out' }, { k: 'website', label: 'Website', type: 'url' }, { k: 'notes', label: 'Notes', type: 'textarea' }] },
      { type: 'fields', title: 'Chosen lodging', k: 'chosen', fields: [
        { k: 'name', label: 'Lodging name' }, { k: 'address', label: 'Address' }, { k: 'contact', label: 'Contact name' }, { k: 'phone', label: 'Contact number', type: 'tel' },
        { k: 'email', label: 'Contact email', type: 'email' }, { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'block', label: 'Room block code / link' },
        { k: 'cancellation', label: 'Cancellation policy', type: 'textarea' }, { k: 'package', label: 'Complimentary package', type: 'textarea' },
      ] },
      { type: 'list', title: 'Room set-up: who is staying where', k: 'rooms', cols: [
        { k: 'nights', label: 'Night(s)' }, { k: 'lodging', label: 'Lodging' }, { k: 'room', label: 'Room / cottage' }, { k: 'who', label: 'Guests', type: 'textarea' },
      ], add: 'Add a room' },
    ],
  },
  // 17 ────────────────────────────────────────────
  {
    id: 'seating', title: 'Seating', kicker: 'XVII',
    intro: 'Plan the room and make sure everyone is sat next to the people they will have the best time with.',
    blocks: [{ type: 'seating' }, { type: 'notes', title: 'Seating logistics', k: 'logistics', placeholder: 'Who must not sit together, accessibility, kids table, high chairs…' }],
  },
  // 18 ────────────────────────────────────────────
  {
    id: 'gifts', title: 'Gifts', kicker: 'XVIII',
    intro: 'Lovely things you might like to receive, and a record of what arrived so you know who to thank.',
    blocks: [
      { type: 'list', title: 'Registry', k: 'registry', cols: [{ k: 'store', label: 'Store' }, { k: 'url', label: 'Link', type: 'url' }], add: 'Add a registry' },
      { type: 'list', title: 'Gift ideas', k: 'ideas', cols: [
        { k: 'gift', label: 'Gift' }, { k: 'brand', label: 'Brand' }, { k: 'room', label: 'Use / room' }, { k: 'price', label: 'Price', type: 'money' }, { k: 'url', label: 'Link', type: 'url' },
      ], add: 'Add an idea' },
      { type: 'list', title: 'Gift tracker', k: 'received', cols: [
        { k: 'from', label: 'From' }, { k: 'gift', label: 'Gift' }, { k: 'amount', label: 'Amount', type: 'money' }, { k: 'thanked', label: 'Thank you sent', type: 'check' },
      ], add: 'Add a gift' },
    ],
  },
  // 19 ────────────────────────────────────────────
  {
    id: 'shower', title: 'Bridal Shower', kicker: 'XIX',
    intro: 'Stay organized and inspired while preparing a memorable celebration for the bride-to-be.',
    blocks: [
      { type: 'fields', title: 'At a glance', k: 'glance', fields: [
        { k: 'name', label: "Bride's name" }, { k: 'date', label: 'Shower date', type: 'date' }, { k: 'time', label: 'Time', type: 'time' },
        { k: 'venue', label: 'Venue location' }, { k: 'guests', label: 'Expected no. of guests', type: 'number' }, { k: 'hosts', label: 'Host(s)' }, { k: 'theme', label: 'Theme / colors' },
      ] },
      { type: 'checklist', title: 'Timeline & checklist', k: 'checklist', groups: [
        ['8+ weeks before', L('Set the date & time|Determine the budget|Choose a venue|Pick a theme / style|Create the guest list|Decide who is hosting|Start mood boarding')],
        ['4–6 weeks before', L('Send invitations|Plan menu|Order the cake / desserts|Choose & plan games / activities|Shop for decorations|Confirm rentals / book vendors')],
        ['2 weeks before', L('Follow up on RSVPs|Finalize prizes & party favors|Confirm food orders & vendors|Create a playlist|Create or print game materials|Plan setup logistics')],
        ['1 week before', L('Confirm final headcount|Organize all decor & supplies|Wrap prizes and favors|Prep any DIY items|Review timeline for the day')],
        ['Day before', L('Pick up food, cake & supplies|Decorate the venue (if allowed)|Set up game materials|Charge all devices|Prep serving dishes, utensils & coolers|Run through the plan')],
        ['Day of', L('Arrive early|Final setup touches|Set out guest list or welcome sign|Stick to the timeline (loosely)|Gift opening|Thank guests')],
      ] },
      { type: 'list', title: 'Budget planner', k: 'budget', cols: [{ k: 'item', label: 'Item' }, { k: 'est', label: 'Estimated', type: 'money' }, { k: 'actual', label: 'Actual', type: 'money' }],
        seed: rows('item', 'Venue|Food & catering|Cake / desserts|Decorations|Games / prizes|Favors|Invitations'), totals: ['est', 'actual'] },
      { type: 'fields', title: 'Venue & decor', k: 'venue', fields: [
        { k: 'name', label: 'Venue name and address' }, { k: 'contact', label: 'Contact info' }, { k: 'setup', label: 'Setup time allowed' },
        { k: 'theme', label: 'Theme / style notes', type: 'textarea' }, { k: 'decor', label: 'Decor elements needed', type: 'textarea' },
        { k: 'shopping', label: 'Shopping list', type: 'textarea' }, { k: 'thoughts', label: 'My thoughts', type: 'textarea' },
      ] },
      { type: 'checklist', title: 'Questions for the venue', k: 'venueQs', groups: [['Ask before booking', L('Is our preferred date available?|How far in advance do we need to book?|What is your cancellation or refund policy?|Is a deposit required? How much and when?|When is the final payment due?|Maximum capacity seated and standing?|Outdoor space? Indoor backup for weather?|Can we bring our own decorations?|Are candles, confetti or balloons allowed?|Can we play our own music?|Is there on-site parking? Free or paid?|Who do we contact on the day?')]] },
      { type: 'list', title: 'Menu planner', k: 'menu', cols: [{ k: 'course', label: 'Course', type: 'select', options: ['', 'Appetizers / snacks', 'Mains / light bites', 'Desserts', 'Drinks'] }, { k: 'dish', label: 'Dish' }, { k: 'dietary', label: 'Dietary notes' }], add: 'Add a dish' },
      { type: 'list', title: 'Games & activities', k: 'games', layout: 'cards', cols: [
        { k: 'name', label: 'Game name' }, { k: 'supplies', label: 'Supplies needed' }, { k: 'instructions', label: 'Instructions', type: 'textarea' }, { k: 'prizes', label: 'Prizes' },
      ], add: 'Add a game', hint: 'Ideas: advice for the bride cards, who knows the bride best, bridal bingo, toilet paper dress.' },
      { type: 'notes', title: 'Notes and reminders', k: 'notes' },
    ],
  },
];

// Budget template (Section Five).
export const BUDGET_SEED = [
  ['Venue + catering', L('Reception facility|Catering|Bar service|Desserts|Wedding cake')],
  ['Attire: {A} + attendants', L('Wedding dress|Shoes|Jewelry + accessories|Alterations|Hair + makeup|Hair & makeup trials|Nails|Bridesmaids dresses|Gifts for wedding party|Gift for {B}')],
  ['Attire: {B} + attendants', L('Wedding suit|Shoes|Cufflinks + accessories|Tie|Groomsmen gifts|Gift for {A}')],
  ['Stationery', L('Save the dates|Invitations|Postage|Thank you cards|Menu cards|Seating cards|Guest book|Calligraphy|Ceremony program|Signs')],
  ['Photo, film + transport', L('Photography + film (Rezia & Jamal)|Albums|Car rental|Shuttle / coaches|Taxis')],
  ['Flowers + decor', L('Bridal bouquet|Bridesmaids bouquets|Boutonnieres + corsages|Ceremony flowers|Reception centerpieces|Decor')],
  ['Rings', L('Wedding band ({A})|Wedding band ({B})|Resizing fee|Ring insurance')],
  ['Entertainment', L('Live band|DJ|Photo booth')],
  ['Miscellaneous', L('Officiant|Marriage licence|Favors|Tips|Honeymoon')],
];

export const GUEST_FIELDS = [
  { k: 'name', label: 'Name' },
  { k: 'household', label: 'Household' },
  { k: 'side', label: 'Side', type: 'select', options: ['', '{A}', '{B}', 'Both'] },
  { k: 'type', label: 'Friend / family', type: 'select', options: ['', 'Family', 'Friend', 'Work', 'Plus one'] },
  { k: 'email', label: 'Email', type: 'email' },
  { k: 'phone', label: 'Phone', type: 'tel' },
  { k: 'address', label: 'Address' },
  { k: 'invited', label: 'Invite sent', type: 'check' },
  { k: 'rsvp', label: 'RSVP', type: 'select', options: ['Pending', 'Attending', 'Declined'] },
  { k: 'meal', label: 'Meal' },
  { k: 'dietary', label: 'Dietary needs' },
  { k: 'gift', label: 'Gift received', type: 'check' },
  { k: 'thanked', label: 'Thank you sent', type: 'check' },
];

// ── Hiding (nothing is deleted: only these flags change) ──────
// data.prefs.hidden = { sections: { [sectionId]: true }, blocks: { ['sectionId:blockId']: true } }
// Where each block's data lives: data[section][key].
export const storeOf = (section, block) => {
  if (block.custom) return [section.id, block.k];
  if (block.type === 'guests') return ['guests', 'list'];
  if (block.type === 'budget') return ['budget', 'plan'];
  if (block.type === 'seating') return ['seating', 'tables'];
  // Mood boards keep their photos elsewhere; their words live under the board's name.
  return [section.id, block.k || (block.type === 'moodboard' ? `mood_${block.board}` : block.type)];
};
export const blockId = (b) => b.k || b.type;
export const blockTitle = (b) => b.title || ({ aesthetic: 'Your aesthetic', seating: 'Seating chart', budget: 'Budget', guests: 'Guest list' }[b.type] || b.type);
export const hiddenOf = (data) => ({ sections: data?.prefs?.hidden?.sections || {}, blocks: data?.prefs?.hidden?.blocks || {} });
export const isSectionHidden = (data, id) => !!hiddenOf(data).sections[id];
export const isBlockHidden = (data, secId, b) => !!hiddenOf(data).blocks[`${secId}:${blockId(b)}`];

// ── Each couple's own order and additions (stored in data.prefs) ─────────
// prefs.order: [sectionId…]   prefs.blockOrder: { sectionId: [blockId…] }
// prefs.custom: [{ id, title, intro }]   prefs.extra: { sectionId: [block…] }
const ROMAN = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export const roman = (n) => { let out = ''; for (const [v, r] of ROMAN) while (n >= v) { out += r; n -= v; } return out; };
const byOrder = (list, order, key) => {
  if (!order?.length) return list;
  const pos = new Map(order.map((id, i) => [id, i]));
  return list.map((x, i) => ({ x, i })).sort((a, b) => {
    const pa = pos.has(key(a.x)) ? pos.get(key(a.x)) : 1e6 + a.i;
    const pb = pos.has(key(b.x)) ? pos.get(key(b.x)) : 1e6 + b.i;
    return pa - pb;
  }).map((o) => o.x);
};

// Everything a couple can add to any section, their own sections included.
// Stored defs stay tiny ({ type, k, title, custom }); the full shape is rebuilt
// here, which keeps Firestore happy (no nested arrays) and lets us improve them later.
export const CUSTOM_PART_TYPES = [
  { type: 'checklist', label: 'Checklist', hint: 'Tasks to tick off. They show on the planning board too.' },
  { type: 'details', label: 'Key details', hint: 'Date, time, place, dress code and contact for an event.' },
  { type: 'schedule', label: 'Schedule', hint: 'A run of show: times, what happens, where and who.' },
  { type: 'budget', label: 'Budget', hint: 'Its own budget with categories, payments and charts.' },
  { type: 'guests', label: 'Guest list', hint: 'A separate guest list with RSVPs, meals and export.' },
  { type: 'seating', label: 'Seating chart', hint: 'Tables, using the guest list in this section (or your main one).' },
  { type: 'moodboard', label: 'Mood board', hint: 'Photos and links, with colors picked out for you.' },
  { type: 'palette', label: 'Color palette', hint: 'Your colors for this part of the day.' },
  { type: 'compare', label: 'Compare vendors', hint: 'Line up options side by side and pick a favourite.' },
  { type: 'contacts', label: 'Contacts', hint: 'Names, roles, phone numbers and emails.' },
  { type: 'list', label: 'List', hint: 'Rows with details, dates, costs and a done box.' },
  { type: 'notes', label: 'Notes', hint: 'Free writing space.' },
];
const partLabel = (type) => CUSTOM_PART_TYPES.find((x) => x.type === type)?.label || 'Notes';
export function makeCustomPart(type, title) {
  const k = `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return { type, k, title: title || partLabel(type), custom: true };
}
export function hydratePart(b) {
  if (!b?.custom) return b;
  const base = { ...b, title: b.title || partLabel(b.type) };
  switch (b.type) {
    case 'checklist': return { ...base, groups: [['Tasks', []]] };
    case 'details': return { ...base, type: 'fields', fields: [
      { k: 'date', label: 'Date', type: 'date' }, { k: 'time', label: 'Time', type: 'time' },
      { k: 'place', label: 'Venue / place' }, { k: 'address', label: 'Address' },
      { k: 'dress', label: 'Dress code / attire' }, { k: 'guests', label: 'Number of guests', type: 'number' },
      { k: 'contact', label: 'Main contact' }, { k: 'phone', label: 'Contact phone', type: 'tel' },
      { k: 'notes', label: 'Notes', type: 'textarea' },
    ] };
    case 'schedule': return { ...base, type: 'list', add: 'Add a moment', sortBy: ['time'], cols: [
      { k: 'time', label: 'Time', type: 'time' }, { k: 'what', label: 'What happens' }, { k: 'where', label: 'Where' }, { k: 'who', label: 'Who' },
    ] };
    case 'contacts': return { ...base, type: 'list', add: 'Add a contact', cols: [
      { k: 'name', label: 'Name' }, { k: 'role', label: 'Role' }, { k: 'phone', label: 'Phone', type: 'tel' }, { k: 'email', label: 'Email', type: 'email' }, { k: 'notes', label: 'Notes' },
    ] };
    case 'list': return { ...base, add: 'Add a row', cols: [
      { k: 'item', label: 'Item' }, { k: 'details', label: 'Details' }, { k: 'date', label: 'Date', type: 'date' }, { k: 'cost', label: 'Cost', type: 'money' }, { k: 'done', label: 'Done', type: 'check' },
    ] };
    case 'compare': return { ...base, fields: [
      { k: 'name', label: 'Name' }, { k: 'location', label: 'Location' }, { k: 'cost', label: 'Cost', type: 'money' },
      { k: 'deposit', label: 'Deposit', type: 'money' }, { k: 'dates', label: 'Available dates' }, { k: 'contact', label: 'Contact' },
    ], questions: [] };
    case 'moodboard': return { ...base, board: b.k, colors: true };
    case 'notes': return { ...base, placeholder: 'Write anything here…' };
    default: return base; // budget, guests, seating, palette
  }
}

// Starting points for a new section, so a second ceremony or event is two taps away.
export const SECTION_PRESETS = [
  { id: 'blank', label: 'Blank', hint: 'Start empty and add parts as you go.', parts: [] },
  { id: 'event', label: 'Another event or ceremony', hint: 'Details, schedule, checklist, budget, guests, seating, mood board and notes.',
    parts: [['details', 'Key details'], ['schedule', 'Schedule'], ['checklist', 'To do'], ['budget', 'Budget'], ['guests', 'Guest list'], ['seating', 'Seating chart'], ['moodboard', 'Mood board'], ['notes', 'Notes']] },
  { id: 'project', label: 'Small project', hint: 'Checklist, budget, contacts and notes.', parts: [['checklist', 'To do'], ['budget', 'Budget'], ['contacts', 'Contacts'], ['notes', 'Notes']] },
];

export const newSectionId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Every section for this couple, in their order, with their own parts added and ordered. */
export function sectionsOf(data) {
  const p = data?.prefs || {};
  const custom = (p.custom || []).map((c) => ({ id: c.id, title: c.title || 'Untitled section', intro: c.intro || '', custom: true, blocks: [] }));
  const all = [...SECTIONS, ...custom].map((s) => {
    const blocks = [...s.blocks, ...(p.extra?.[s.id] || []).map(hydratePart)];
    return { ...s, blocks: byOrder(blocks, p.blockOrder?.[s.id], blockId) };
  });
  return byOrder(all, p.order, (s) => s.id).map((s, i) => ({ ...s, kicker: roman(i + 1) }));
}
export const findSection = (data, id) => sectionsOf(data).find((s) => s.id === id);
export const visibleSections = (data) => sectionsOf(data).filter((s) => !isSectionHidden(data, s.id)).map((s, i) => ({ ...s, kicker: roman(i + 1) }));
