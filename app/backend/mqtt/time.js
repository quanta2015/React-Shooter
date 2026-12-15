const { DateTime } = require("luxon");
function parseShotTime(value, timezone = "Asia/Shanghai") {
  if (typeof value !== "string") return null;
  let t;
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{3})?$/.test(value)) {
    const format = value.includes(".") ? "yyyy-MM-dd HH:mm:ss.SSS" : "yyyy-MM-dd HH:mm:ss";
    t = DateTime.fromFormat(value, format, { zone: timezone, setZone: true });
    if (!t.isValid || t.toFormat(format) !== value) return null;
  } else if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value))
    t = DateTime.fromISO(value, { setZone: true });
  else return null;
  return t.isValid ? t.toMillis() : null;
}
module.exports = { parseShotTime };
