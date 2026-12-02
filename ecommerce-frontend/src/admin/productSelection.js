export function toggleSelection(value, id, limit) {
  const current=value.map(String);
  if (current.includes(id)) return current.filter((key)=>key!==id);
  return current.length<limit ? [...current,id] : current;
}
