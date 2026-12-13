// Return null to refuse an input. Throw for an unexpected provider failure.
export async function convert_time({ utc, zone }) {
  const instant = new Date(utc);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== utc.replace('Z', '.000Z')) return null;

  let format;
  try {
    format = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
  const { year, month, day, hour, minute, second } = parts;
  return { date: [year, month, day].join('-'), time: [hour, minute, second].join(':'), zone };
}
