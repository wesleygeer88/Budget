/**
 * Situations the app can't handle yet: bugs still to fix and features still to build. The change that makes one work
 * takes it off this list, so from then on it's checked on every pull request.
 */
export const NOT_YET: string[] = [
  // Budget
  ...['B22', 'B26', 'B27', 'B28'],
  // Tasks
  ...['T25', 'T34', 'T35', 'T36'],
  // House
  ...['H3', 'H4', 'H5', 'H8', 'H12', 'H14', 'H15', 'H16', 'H20', 'H21', 'H22'],
  // The whole app
  'A8',
]
