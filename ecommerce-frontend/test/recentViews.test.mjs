import assert from "node:assert/strict";
import test from "node:test";
import { addRecent,parseRecent } from "../src/recommendations/recentViews.js";

test("las vistas locales ignoran datos inválidos, deduplican y conservan solo las 12 recientes",()=>{
  assert.deepEqual(parseRecent("[2,1,2,-1,\"8\",2147483648]"),[2,1]);
  assert.deepEqual(parseRecent("inválido"),[]);
  const ids=parseRecent(JSON.stringify(Array.from({length:20},(_,i)=>i+1)));
  assert.equal(ids.length,12);
  assert.deepEqual(addRecent(ids,4).slice(0,4),[4,1,2,3]);
  assert.deepEqual(addRecent(ids,0),ids);
});
