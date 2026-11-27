export default {
 "id": "M310",
 "what": "Başvuru durum değiştirme uç noktası system_admin rol denetimini kaybeder (S1.25)",
 "expect": [
  "SITE-APPLY-T4 operator list and status change need system_admin and the change is audited"
 ],
 "tests": [
  "tests/server/site-apply.integration.test.ts"
 ],
 "edits": [
  [
   "server/public-application-routes.ts",
   "publicApplicationRouter.patch(\"/api/operator/applications/:id\", authenticate, roles(\"system_admin\"), h(",
   "publicApplicationRouter.patch(\"/api/operator/applications/:id\", authenticate, h("
  ]
 ]
};
