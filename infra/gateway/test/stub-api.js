// A stand-in for one backend copy, used only by check-gateway.sh: answers every
// request with its own name (NAME) and what arrived (path, size, forwarded-for,
// request ID), and accepts a WebSocket upgrade, so the gateway can be tested
// without the real stack.
const http = require('http');

const server = http.createServer((req, res) => {
  let bytes = 0;
  req.on('data', (chunk) => (bytes += chunk.length));
  req.on('end', () => {
    res.setHeader('X-Powered-By', 'Express');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      node: process.env.NAME || 'api',
      path: req.url,
      bytes,
      xff: req.headers['x-forwarded-for'] || null,
      requestId: req.headers['x-request-id'] || null,
    }));
  });
});

server.on('upgrade', (req, socket) => {
  socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
});

server.listen(4000);
