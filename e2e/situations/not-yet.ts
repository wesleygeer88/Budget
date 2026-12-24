/**
 * Situations the app can't handle yet: bugs still to fix and features still to build. The change that makes one work
 * takes it off this list, so from then on it's checked on every pull request.
 */
export const NOT_YET: string[] = [
  // Budget
  ...['B1', 'B7', 'B8', 'B13', 'B14', 'B15', 'B17', 'B21', 'B22', 'B23', 'B26', 'B27', 'B28', 'B30', 'B32', 'B33'],
  // Tasks
  ...['T4', 'T6', 'T8', 'T11', 'T16', 'T17', 'T19', 'T20', 'T21', 'T25', 'T26', 'T34', 'T35', 'T36'],
  // Routines
  ...['R7', 'R8', 'R11', 'R12', 'R15', 'R16', 'R19', 'R22'],
  // House
  ...['H3', 'H4', 'H5', 'H8', 'H12', 'H14', 'H15', 'H16', 'H20', 'H21', 'H22'],
  // The whole app
  ...['A5', 'A8', 'A12'],
]
