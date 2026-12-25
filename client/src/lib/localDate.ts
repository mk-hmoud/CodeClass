/** Today's date where the user is, as YYYY-MM-DD. toISOString() gives the UTC
 *  date, which is yesterday during the first hours after midnight. */
export const localDateIso = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
