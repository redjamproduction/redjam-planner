// Words and prices shown on the sales page. Edit freely: the real price is
// whatever is set in Stripe, so keep these two in step.
// Couples pay once ($79, in line with paid couple apps at $49 to $189 one time).
// Planners pay yearly ($249, about half what pro planning software costs a year).
export const SALES = {
  couple: {
    name: 'For couples',
    price: '$79',
    per: 'one time',
    blurb: 'Everything for the two of you, from first ideas to the last dance. Share with your partner and your wedding planner.',
    points: ['All 19 planning sections', 'Budget, guests, seating and RSVPs', 'Plan together in real time', 'Talk it through by voice'],
  },
  planner: {
    name: 'For wedding planners',
    price: '$249',
    per: 'per year',
    blurb: 'See and help with every couple you work with, set up their planner for them, and hand it over when they are ready.',
    points: ['Your own “My couples” dashboard', 'Set up planners for couples', 'Your invite link for couples', 'Couples you invite join free', 'Renews once a year'],
  },
};

// Shown on the policy pages (#/terms, #/privacy, #/refunds).
export const BUSINESS = {
  name: 'REDJAM Production LLC',
  email: 'hello@redjamproduction.com',
  updated: 'December 17, 2026',
  refundDays: 14,
};
