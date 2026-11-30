export default {
 "id": "M148",
 "what": "Loss-making assistant proposal is not owner-only: a DMC admin can approve a price change only the owner may decide",
 "expect": [
  "S1-174d"
 ],
 "tests": [
  "tests/server/ai-assistant-approval.test.ts"
 ],
 "edits": [
  [
   "server/ai/assistant-actions.ts",
   "summary.slice(0, 500), Boolean(input.lossMaking)",
   "summary.slice(0, 500), false"
  ]
 ]
}
