const net = require("net");

function getClientIp(req, production) {
  const forwardedIp = production ? req.headers["x-real-ip"] : "";

  if (typeof forwardedIp === "string" && net.isIP(forwardedIp.trim())) {
    return forwardedIp.trim();
  }

  return req.socket.remoteAddress || "unknown";
}

module.exports = { getClientIp };
