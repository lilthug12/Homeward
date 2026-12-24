const test = require("node:test");
const assert = require("node:assert/strict");
const { getClientIp } = require("../src/client-ip");

function mockRequest(header, remoteAddress = "127.0.0.1") {
  return {
    headers: { "x-real-ip": header },
    socket: { remoteAddress },
  };
}

test("uses a valid IPv4 X-Real-IP in production", () => {
  assert.equal(
    getClientIp(mockRequest("203.0.113.10"), true),
    "203.0.113.10"
  );
});

test("uses a valid IPv6 X-Real-IP in production", () => {
  assert.equal(
    getClientIp(mockRequest("2001:db8::1"), true),
    "2001:db8::1"
  );
});

test("falls back to the socket address for an invalid header", () => {
  assert.equal(
    getClientIp(mockRequest("not-an-ip", "10.0.0.5"), true),
    "10.0.0.5"
  );
});

test("ignores X-Real-IP in development", () => {
  assert.equal(
    getClientIp(mockRequest("203.0.113.10", "127.0.0.1"), false),
    "127.0.0.1"
  );
});
