// server/fx.ts bypasses its 60-second rate cache only when CI=true or NODE_ENV=test. The integration
// suite inserts fx_rates mid-run (FX 15b, N11-N17), so a plain local run must disable the cache like CI.
process.env.NODE_ENV = process.env.NODE_ENV || "test";
