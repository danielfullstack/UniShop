export const recentKey = "unishop.guest.recent.v1";
const max = 12;
const valid = (id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647;

export function parseRecent(raw) {
  try {
    const values=JSON.parse(raw);
    return Array.isArray(values) ? [...new Set(values.filter(valid))].slice(0,max) : [];
  } catch { return []; }
}
export function addRecent(ids,id) {
  return valid(id) ? [id,...ids.filter((value)=>value!==id)].slice(0,max) : ids;
}
