// Project-authored vocabulary. Candidate IDs are search/lookup review references, never release grants.
export const starterWords = [
  { id:'a6b94808-c38d-4658-be37-aca057f4a581', providerId:5584, kind:'CORE', labels:{ en:'Yes', ar:'نعم', he:'כן' } },
  { id:'434a530c-fecf-4882-a8bf-63703c5af28d', providerId:5526, kind:'CORE', labels:{ en:'No', ar:'لا', he:'לא' } },
  { id:'86851e39-7311-4b73-b770-4a8f1a240602', providerId:32648, kind:'CORE', labels:{ en:'Help', ar:'مساعدة', he:'עזרה' } },
  { id:'d9374de5-8621-48a6-bf91-b62f0ba82401', providerId:2349, kind:'CORE', labels:{ en:'Eat', ar:'يأكل', he:'לאכול' } },
  { id:'d9374de5-8621-48a6-bf91-b62f0ba82402', providerId:6061, kind:'CORE', labels:{ en:'Drink', ar:'يشرب', he:'לשתות' } },
  { id:'d9374de5-8621-48a6-bf91-b62f0ba82403', providerId:2248, kind:'FRINGE', labels:{ en:'Water', ar:'ماء', he:'מים' } },
  { id:'d9374de5-8621-48a6-bf91-b62f0ba82404', providerId:35533, kind:'CORE', labels:{ en:'Happy', ar:'سعيد', he:'שמח' } },
  { id:'d9374de5-8621-48a6-bf91-b62f0ba82405', providerId:2606, kind:'CORE', labels:{ en:'Sad', ar:'حزين', he:'עצוב' } },
  { id:'d9374de5-8621-48a6-bf91-b62f0ba82406', providerId:6964, kind:'FRINGE', labels:{ en:'Home', ar:'منزل', he:'בית' } },
  { id:'d9374de5-8621-48a6-bf91-b62f0ba82407', providerId:2392, kind:'FRINGE', labels:{ en:'Family', ar:'أسرة', he:'משפחה' } },
] as const

// Each future release must record the owner decision and reviewed bytes in version control.
export type Release = { entryId: string, providerId: number, sha256: string, decision: string }
export const approvedReleases: readonly Release[] = []
