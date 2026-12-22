// Do not enable until staging schema, RLS, storage, and auth isolation tests pass.
// Configure a publishable key (sb_publishable_...) only. Never place a service key here.
window.GAMA_PORTAL_CONFIG = Object.freeze({
  enabled: false,
  googleEnabled: false, // Activate only after OAuth provider and exact redirect URL are configured.
  url: "https://hwproixwxkmdqlvdllpe.supabase.co",
  publishableKey: "",
  environment: "staging",
});
