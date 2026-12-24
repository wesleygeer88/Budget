/**
 * Situations the app can't handle yet: bugs still to fix and features still to build. The change that makes one work
 * takes it off this list, so from then on it's checked on every pull request.
 */
export const NOT_YET: string[] = [
  'B51', // take a whole import back
  'B53', // the other person already added this purchase
  'B54', // suggestions while typing what it was
  'B55', // what's left right after adding
  'B58', // the same category for all lines of one store
  'B63', // a second category with the same name
  'T68', // suggestions for # @ + in the add line
  'T69', // making a project from the add line
  'T70', // sub-tasks without dragging
  'T73', // a date typed in an open task's name
  'T82', // what each of us did, on Completed
  'R33', // done without the app
  'R38', // the other person already did it
  'R41', // links and long notes in the player
]
