/** Illustrative sample complaints. Timestamps are generated relative to `now`. */
import { SLA_HOURS, HOUR, DAY } from "./config.js";

// [category, ward, location, description, status, ageHours, votes]
const SEED_ROWS = [
  ["Pothole", "12", "100 Feet Road near Metro", "Large pothole near the bus stop; difficult for cyclists.", "In Progress", 26, 12],
  ["Garbage", "08", "5th Block market entrance", "Waste has not been collected for two days.", "Reported", 7, 8],
  ["Streetlight", "21", "Hope Farm Junction", "Streetlight is not working near the pedestrian crossing.", "Reported", 55, 5],
  ["Drainage", "04", "4th Main, near community park", "Water is collecting near the roadside drain.", "In Progress", 19, 14],
  ["Pothole", "16", "Sampige Road, near bus shelter", "Uneven road surface needs attention.", "Resolved", 95, 20],
  ["Garbage", "12", "CMH Road, opposite library", "Overflowing public bin needs collection.", "Reported", 4, 6],
  ["Streetlight", "08", "12th Main, Koramangala", "Two lights are out along the footpath.", "In Progress", 42, 11],
  ["Drainage", "21", "ITPL Main Road service lane", "Drain cover appears damaged and water is pooling.", "Reported", 32, 9],
  ["Pothole", "04", "Jayanagar 3rd Block, 9th Main", "Road surface damaged near the corner.", "Reported", 11, 13],
  ["Garbage", "16", "Margosa Road, near park gate", "Litter around the public collection point.", "Resolved", 110, 17],
  ["Streetlight", "12", "Indiranagar 2nd Stage, 6th Cross", "Streetlight flickers after sunset.", "Reported", 68, 4],
  ["Drainage", "08", "Sony World signal service road", "Drain is slow to clear after rainfall.", "In Progress", 22, 7],
  ["Pothole", "21", "Whitefield Main Road, near bus stop", "Pothole reported on the left side of the road.", "Reported", 13, 16],
  ["Garbage", "04", "9th Block shopping street", "Collection point needs cleaning.", "In Progress", 17, 10],
  ["Streetlight", "16", "8th Cross, near school entrance", "Streetlight near the crossing is not working.", "Resolved", 88, 8],
  ["Drainage", "12", "100 Feet Road, near temple lane", "Water stagnates around the drain opening.", "Reported", 9, 5],
  ["Pothole", "08", "Jyoti Nivas College Road", "Road damage close to the footpath.", "Resolved", 80, 21],
  ["Garbage", "21", "Kadugodi bus stand", "Overflowing waste bin near the bus stand.", "Reported", 2, 12],
  ["Streetlight", "04", "R.V. Road, near market", "Dark patch near the pedestrian path.", "In Progress", 31, 6],
  ["Drainage", "16", "Malleshwaram 15th Cross", "Drainage needs inspection near the junction.", "Reported", 14, 9],
  ["Pothole", "12", "Old Airport Road junction", "Uneven patch close to the junction.", "Resolved", 120, 18],
  ["Garbage", "08", "Forum side street", "Litter reported beside the collection area.", "Reported", 6, 15],
  ["Streetlight", "21", "Brookefield, AECS Layout", "Streetlight not functioning near the park.", "In Progress", 38, 7],
  ["Drainage", "04", "Jayanagar 5th Block, 2nd Main", "Drain water is overflowing onto the footpath.", "Reported", 5, 19],
  ["Pothole", "16", "Malleswaram Circle approach", "Small road depression needs repair.", "In Progress", 27, 10],
];

export const SEED_COUNT = SEED_ROWS.length;

/** @param {number} now epoch ms */
export function makeSeed(now) {
  const year = String(new Date(now).getFullYear()).slice(2);
  return SEED_ROWS.map(([category, ward, location, description, status, ageH, votes], i) => {
    const createdAt = now - ageH * HOUR;
    const resolvedAt = status === "Resolved" ? now - 2 * DAY : null;
    const history = [{ at: createdAt, status: "Reported", by: "Resident" }];
    if (status !== "Reported") history.push({ at: createdAt + 2 * HOUR, status: "In Progress", by: "Ward Engineer" });
    if (resolvedAt) history.push({ at: resolvedAt, status: "Resolved", by: "Ward Engineer" });
    return {
      id: `FW-${year}-${String(1001 + i)}`,
      category, ward, location, description, status,
      createdAt,
      deadline: createdAt + SLA_HOURS[category] * HOUR,
      votes, voted: false,
      beforePhoto: "", afterPhoto: "",
      resolvedAt, satisfaction: null, history,
    };
  });
}
