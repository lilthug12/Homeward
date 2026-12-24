function isDemoAuthEnabled(env = process.env) {
  const production = env.NODE_ENV === "production";

  return (
    env.DEMO_AUTH_ENABLED === "true" ||
    (!production && env.DEMO_AUTH_ENABLED !== "false")
  );
}

module.exports = { isDemoAuthEnabled };
