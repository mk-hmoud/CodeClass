/** Today's date where the user is, as YYYY-MM-DD. toISOString() gives the UTC
 *  date, which is yesterday during the first hours after midnight. */
export const localDateIso = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** A moment as a date and time field takes it, where the user is: YYYY-MM-DDTHH:MM. */
export const localDateTimeIso = (d: Date): string =>
  `${localDateIso(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
