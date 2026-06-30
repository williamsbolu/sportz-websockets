import { WebSocketServer, WebSocket } from "ws";
import { wsArcjet } from "../arcjet.js";

// Helper function to safely send JSON payloads
function sendJson(socket, payload) {
    if (socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify(payload));
}

// Helper function to broadcast JSON payloads to all connected clients
function broadcastToAll(wss, payload) {
    for (const client of wss.clients) {
        if (client.readyState !== WebSocket.OPEN) continue;

        client.send(JSON.stringify(payload));
    }
}

// Attach the websocket logic to our node server, This function would receive the http server instance created by express
export function attachWebsocketServer(server) {
    const wss = new WebSocketServer({
        // Pass the express server instance into the websocket so it can attach itself to the same underlying server, The HTTP server will then listen on the port and handle normal REST request while the websocket uses the same server for upgrade request. This avoids running a seperate port just for websockets
        server,
        // Path is a string representing a websocket endpoint, only request made to ths exact path are eligible for websocket upgrade. request to other path continue to be handled by express normally.
        path: '/ws',
        maxPayload: 1024 * 1024, // (1MB) max size allowed for a single message payload in bytes
    })

    wss.on("connection", async (socket, request) => {
        if (wsArcjet) {
          try {
            const decision = await wsArcjet.protect(request);

            if (decision.isDenied()) {
              const code = decision.reason.isRateLimit() ? 1013 : 1008;
              const reason = decision.reason.isRateLimit()
                ? "Rate limit exceeded"
                : "Access denied";

              socket.close(code, reason);
              return;
            }
          } catch (e) {
            console.log("WS connecton error");
            socket.close(1011, "Server security error");
            return;
          }
        }

        socket.isAlive = true;
        socket.on('pong', () => { socket.isAlive = true; });

        // Send an initial message to confirm the connection is established
        sendJson(socket, { type: "Welcome" })

        // Handle the errors to prevent the server from crashing on bad disconnects
        socket.on("error", console.error)
    })

    const interval = setInterval(() => {
        wss.clients.forEach((ws) => {
            if (ws.isAlive === false) return ws.terminate();

            ws.isAlive = false;
            ws.ping();
        })
    }, 30000);

    wss.on('close', () => clearInterval(interval));

    function broadcastMatchCreated(match) {
        broadcastToAll(wss, { type: "match_created", data: match })
    }

    return { broadcastMatchCreated }
}

