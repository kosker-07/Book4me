export default {
 "id": "M122",
 "what": "Approval gate bypassed: a medium/high-risk agent action runs instead of becoming a proposal",
 "expect": [
  "S1-206b"
 ],
 "tests": [
  "tests/server/ma1-approval-guard.integration.test.ts"
 ],
 "edits": [
  [
   "server/ai/runtime.ts",
   "        if (tool.risk !== \"low\") {",
   "        if (false && tool.risk !== \"low\") {"
  ]
 ]
}
