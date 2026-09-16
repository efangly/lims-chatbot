// Dummy env vars for e2e tests, so the app's fail-fast config validation
// doesn't block the smoke test with real secrets. Loaded via Jest's
// `setupFiles` (see test/jest-e2e.json) before any module is imported.
process.env.JWT_ACCESS_SECRET ??= 'e2e-test-secret';
process.env.MCP_SERVER_URL ??= 'http://localhost:8090';
process.env.MCP_SERVICE_API_KEY ??= 'e2e-test-service-key';
process.env.ANTHROPIC_API_KEY ??= 'e2e-test-anthropic-key';
