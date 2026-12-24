/** Reads and writes spreadsheets. It's big, so it's only fetched when someone opens a file. */
export async function spreadsheets() {
  try {
    return await import('xlsx')
  } catch {
    // No connection, or the app was updated since this page was opened.
    throw new Error("a part of the app didn't load. Reload the page and try again")
  }
}
