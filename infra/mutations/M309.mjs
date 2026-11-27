export default {
 "id": "M309",
 "what": "Herkese açık başvuru uç noktası IP başına pencere sınırını uygulamaz (S1.25 başvuru paneli)",
 "expect": [
  "SITE-APPLY-T3 more applications from one IP than the window allows answer 429"
 ],
 "tests": [
  "tests/server/site-apply.integration.test.ts"
 ],
 "edits": [
  [
   "server/public-application-routes.ts",
   "  if (recent >= APPLICATION_MAX_PER_WINDOW)\n    return res.status(429).json({ error: \"TOO_MANY_APPLICATIONS\" });\n",
   "  void recent;\n"
  ]
 ]
};
